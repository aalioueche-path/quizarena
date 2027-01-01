from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError

from app import core
from app.api.deps import current_user
from app.models import EmailVerificationToken, PasswordResetToken, User
from app.schemas import (
    EmailChangeRequest,
    ForgotPasswordIn,
    Login,
    Me,
    PasswordChange,
    PreferencesUpdate,
    ProfileUpdate,
    Register,
    ResendVerificationIn,
    ResetPasswordIn,
    VerifyEmailIn,
)
from app.services import notifications as notify_service
from app.services import settings as settings_service
from app.services import stats
from app.services.quiz import utc

router = APIRouter(prefix="/api")


def token(user: User) -> dict:
    return {"access_token": core.create_token(user.id, user.token_version)}


def _issue_verification_token(
    db, user: User, email: str, purpose: str, now: datetime
) -> str:
    db.execute(
        update(EmailVerificationToken)
        .where(
            EmailVerificationToken.user_id == user.id,
            EmailVerificationToken.purpose == purpose,
            EmailVerificationToken.used_at.is_(None),
        )
        .values(used_at=now)
    )
    raw, hashed = core.new_token()
    db.add(
        EmailVerificationToken(
            user_id=user.id,
            email=email,
            purpose=purpose,
            token_hash=hashed,
            expires_at=now + timedelta(hours=core.VERIFICATION_TOKEN_HOURS),
        )
    )
    return raw


@router.get("/config")
def public_config(db=Depends(core.get_db)):
    cfg = settings_service.get_settings(db)
    return {
        "platform_name": cfg.platform_name,
        "allow_registration": cfg.allow_registration,
    }


@router.post("/auth/register", status_code=201)
def register(body: Register, db=Depends(core.get_db)):
    cfg = settings_service.get_settings(db)
    if not cfg.allow_registration:
        raise HTTPException(403, "Public registration is currently closed")
    email = body.email.lower()
    user = User(
        full_name=body.full_name.strip(),
        email=email,
        password_hash=core.hash_password(body.password),
        role="STUDENT",
        email_verified=False,
    )
    db.add(user)
    try:
        db.flush()
        raw = _issue_verification_token(db, user, email, "SIGNUP", datetime.now(UTC))
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "This email is already registered") from None
    email_sent = False
    try:
        email_sent = core.send_verification_email(user.email, raw)
    except Exception:
        core.logger.exception("Failed to send verification email")
    notify_service.create_notification(
        db,
        user,
        "EMAIL_VERIFICATION",
        "Verify your email address",
        "Please verify your email address using the link sent to your inbox.",
        dedupe_key=f"signup-welcome:{user.id}",
    )
    db.commit()
    if email_sent:
        msg = (
            "Account created! We sent a verification email to your address. "
            "Please verify your email before signing in."
        )
    else:
        msg = (
            "Account created, but we could not send the verification email yet. "
            "Please check the server email configuration or try resending later."
        )
    return {
        "message": msg,
        "email": user.email,
        "verification_required": True,
        "email_sent": email_sent,
    }


@router.post("/auth/verify-email")
def verify_email(body: VerifyEmailIn, db=Depends(core.get_db)):
    hashed = core.hash_token(body.token)
    record = db.scalar(
        select(EmailVerificationToken).where(
            EmailVerificationToken.token_hash == hashed
        )
    )
    now = datetime.now(UTC)
    if not record:
        raise HTTPException(400, "This verification link is invalid.")
    if record.used_at is not None:
        raise HTTPException(400, "This verification link has already been used.")
    if utc(record.expires_at) < now:
        raise HTTPException(
            400, "This verification link has expired. Please request a new one."
        )
    user = db.get(User, record.user_id)
    if not user or not user.is_active:
        raise HTTPException(400, "This verification link is invalid.")

    if record.purpose == "SIGNUP":
        user.email_verified = True
        record.used_at = now
        db.execute(
            update(EmailVerificationToken)
            .where(
                EmailVerificationToken.user_id == user.id,
                EmailVerificationToken.purpose == "SIGNUP",
                EmailVerificationToken.used_at.is_(None),
                EmailVerificationToken.id != record.id,
            )
            .values(used_at=now)
        )
        notify_service.create_notification(
            db,
            user,
            "EMAIL_VERIFICATION",
            "Email verified",
            "Your email address has been verified. Your account is now active.",
            link="/settings",
            dedupe_key=f"email-verified:{user.id}",
        )
        db.commit()
        return {
            "message": "Your email has been verified. You can now sign in.",
            "purpose": "SIGNUP",
            "email": user.email,
        }

    # EMAIL_CHANGE flow
    if not user.pending_email or user.pending_email.lower() != record.email.lower():
        raise HTTPException(400, "This email change request is no longer active.")
    existing = db.scalar(
        select(User.id).where(
            User.email == record.email.lower(),
            User.id != user.id,
        )
    )
    if existing:
        raise HTTPException(409, "This email address is already in use.")
    user.email = record.email.lower()
    user.pending_email = None
    user.email_verified = True
    record.used_at = now
    db.execute(
        update(EmailVerificationToken)
        .where(
            EmailVerificationToken.user_id == user.id,
            EmailVerificationToken.purpose == "EMAIL_CHANGE",
            EmailVerificationToken.used_at.is_(None),
            EmailVerificationToken.id != record.id,
        )
        .values(used_at=now)
    )
    try:
        notify_service.create_notification(
            db,
            user,
            "ACCOUNT_SECURITY",
            "Email address updated",
            f"Your QuizArena email address was changed to {user.email}.",
            link="/settings",
            dedupe_key=f"email-changed:{record.id}",
        )
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "This email address is already in use.") from None
    return {
        "message": "Your email address has been updated and verified.",
        "purpose": "EMAIL_CHANGE",
        "email": user.email,
    }


@router.post("/auth/resend-verification")
def resend_verification(body: ResendVerificationIn, db=Depends(core.get_db)):
    generic = {
        "message": (
            "If an unverified account exists for that email, "
            "a new verification link has been sent."
        )
    }
    user = db.scalar(select(User).where(User.email == body.email.lower()))
    if not user or not user.is_active or user.email_verified:
        return generic

    now = datetime.now(UTC)
    cooldown = int(core.RESEND_COOLDOWN_SECONDS)
    max_per_hour = int(core.RESEND_MAX_PER_HOUR)

    latest = db.scalar(
        select(EmailVerificationToken.created_at)
        .where(
            EmailVerificationToken.user_id == user.id,
            EmailVerificationToken.purpose == "SIGNUP",
        )
        .order_by(EmailVerificationToken.created_at.desc())
    )
    if latest and cooldown > 0:
        elapsed = (now - utc(latest)).total_seconds()
        if elapsed < cooldown:
            wait = max(1, int(cooldown - elapsed))
            raise HTTPException(
                429,
                f"Please wait {wait} second(s) before requesting "
                "another verification email.",
            )

    recent_count = (
        db.scalar(
            select(func.count())
            .select_from(EmailVerificationToken)
            .where(
                EmailVerificationToken.user_id == user.id,
                EmailVerificationToken.purpose == "SIGNUP",
                EmailVerificationToken.created_at >= now - timedelta(hours=1),
            )
        )
        or 0
    )
    if max_per_hour > 0 and recent_count >= max_per_hour:
        raise HTTPException(
            429,
            "Too many verification email requests. Please try again in an hour.",
        )

    raw = _issue_verification_token(db, user, user.email, "SIGNUP", now)
    db.commit()
    sent = False
    try:
        sent = core.send_verification_email(user.email, raw)
    except Exception:
        core.logger.exception("Failed to send verification email")
    if not sent:
        raise HTTPException(
            503,
            "Could not send the verification email right now. "
            "Please check the server SMTP configuration or try again later.",
        )
    return generic


@router.post("/auth/login")
def login(body: Login, db=Depends(core.get_db)):
    user = db.scalar(select(User).where(User.email == body.email.lower()))
    if (
        not user
        or not user.is_active
        or not core.verify_password(body.password, user.password_hash)
    ):
        raise HTTPException(401, "Wrong email or password")
    if not user.email_verified:
        raise HTTPException(
            403,
            "Please verify your email address before signing in. "
            "Check your inbox or resend the verification email.",
        )
    if body.role and body.role != user.role:
        raise HTTPException(
            403,
            "This account is registered as "
            f"{user.role.lower()}, not {body.role.lower()}",
        )
    return token(user)


@router.post("/auth/forgot-password")
def forgot_password(body: ForgotPasswordIn, db=Depends(core.get_db)):
    generic = {
        "message": "If an account exists for that email, a reset link has been sent."
    }
    user = db.scalar(select(User).where(User.email == body.email.lower()))
    if not user or not user.is_active:
        return generic
    now = datetime.now(UTC)
    db.execute(
        update(PasswordResetToken)
        .where(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.used_at.is_(None),
        )
        .values(used_at=now)
    )
    raw, hashed = core.new_reset_token()
    db.add(
        PasswordResetToken(
            user_id=user.id,
            token_hash=hashed,
            expires_at=now + timedelta(minutes=core.RESET_TOKEN_MINUTES),
        )
    )
    db.commit()
    try:
        core.send_reset_email(user.email, raw)
    except Exception:
        core.logger.exception("Failed to send password reset email")
    return generic


@router.post("/auth/reset-password")
def reset_password(body: ResetPasswordIn, db=Depends(core.get_db)):
    hashed = core.hash_token(body.token)
    record = db.scalar(
        select(PasswordResetToken).where(PasswordResetToken.token_hash == hashed)
    )
    now = datetime.now(UTC)
    if not record:
        raise HTTPException(400, "This reset link is invalid or has expired")
    if record.used_at is not None:
        raise HTTPException(400, "This reset link has already been used")
    if utc(record.expires_at) < now:
        raise HTTPException(400, "This reset link has expired")
    user = db.get(User, record.user_id)
    if not user or not user.is_active:
        raise HTTPException(400, "This reset link is invalid or has expired")
    user.password_hash = core.hash_password(body.new_password)
    user.token_version += 1
    record.used_at = now
    db.execute(
        update(PasswordResetToken)
        .where(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.used_at.is_(None),
            PasswordResetToken.id != record.id,
        )
        .values(used_at=now)
    )
    notify_service.create_notification(
        db,
        user,
        "ACCOUNT_SECURITY",
        "Password reset",
        "Your password was reset and previous sessions were signed out.",
        link="/settings",
        dedupe_key=f"password-reset:{record.id}",
    )
    db.commit()
    return {
        "message": (
            "Your password has been updated and existing sessions were signed out. "
            "You can now sign in."
        )
    }


@router.get("/me", response_model=Me)
def me(user=Depends(current_user)):
    return user


@router.put("/me", response_model=Me)
def update_me(
    body: ProfileUpdate,
    user=Depends(current_user),
    db=Depends(core.get_db),
):
    user.full_name = body.full_name.strip()
    db.commit()
    db.refresh(user)
    return user


@router.post("/me/email-change")
def request_email_change(
    body: EmailChangeRequest,
    user=Depends(current_user),
    db=Depends(core.get_db),
):
    if not core.verify_password(body.current_password, user.password_hash):
        raise HTTPException(400, "Current password is incorrect")
    new_email = body.new_email.lower()
    if new_email == user.email.lower():
        raise HTTPException(
            400, "New email address must be different from your current email"
        )
    existing = db.scalar(select(User.id).where(User.email == new_email))
    if existing:
        raise HTTPException(409, "This email address is already registered")
    user.pending_email = new_email
    raw = _issue_verification_token(
        db, user, new_email, "EMAIL_CHANGE", datetime.now(UTC)
    )
    notify_service.create_notification(
        db,
        user,
        "ACCOUNT_SECURITY",
        "Email change requested",
        f"A verification link was sent to {new_email}. "
        f"Your current email ({user.email}) remains active until confirmed.",
        link="/settings",
    )
    db.commit()
    try:
        core.send_email_change_verification(new_email, raw)
    except Exception:
        core.logger.exception("Failed to send email change verification email")
    return {
        "message": (
            f"A verification email has been sent to {new_email}. "
            "Your current email address remains active until you verify the new one."
        ),
        "pending_email": new_email,
    }


@router.delete("/me/email-change")
def cancel_email_change(
    user=Depends(current_user),
    db=Depends(core.get_db),
):
    now = datetime.now(UTC)
    user.pending_email = None
    db.execute(
        update(EmailVerificationToken)
        .where(
            EmailVerificationToken.user_id == user.id,
            EmailVerificationToken.purpose == "EMAIL_CHANGE",
            EmailVerificationToken.used_at.is_(None),
        )
        .values(used_at=now)
    )
    db.commit()
    return {"message": "Pending email change canceled."}


@router.put("/me/password")
def change_password(
    body: PasswordChange,
    user=Depends(current_user),
    db=Depends(core.get_db),
):
    if not core.verify_password(body.current_password, user.password_hash):
        raise HTTPException(400, "Current password is incorrect")
    if body.new_password == body.current_password:
        raise HTTPException(
            400, "New password must be different from your current password"
        )
    user.password_hash = core.hash_password(body.new_password)
    user.token_version += 1
    notify_service.create_notification(
        db,
        user,
        "ACCOUNT_SECURITY",
        "Password changed",
        "Your password was changed and other active sessions were signed out.",
        link="/settings",
    )
    db.commit()
    return {
        "message": "Password changed successfully.",
        "access_token": core.create_token(user.id, user.token_version),
    }


@router.put("/me/preferences", response_model=Me)
def update_preferences(
    body: PreferencesUpdate,
    user=Depends(current_user),
    db=Depends(core.get_db),
):
    user.theme = body.theme
    user.email_notifications = body.email_notifications
    db.commit()
    db.refresh(user)
    return user


@router.get("/stats")
def public_stats(db=Depends(core.get_db)):
    return stats.public(db)


@router.get("/dashboard")
def dashboard(user=Depends(current_user), db=Depends(core.get_db)):
    return stats.dashboard(db, user)
