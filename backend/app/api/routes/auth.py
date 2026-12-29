from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError

from app import core
from app.api.deps import current_user
from app.models import PasswordResetToken, User
from app.schemas import (
    ForgotPasswordIn,
    Login,
    Me,
    PasswordChange,
    PreferencesUpdate,
    ProfileUpdate,
    Register,
    ResetPasswordIn,
)
from app.services import settings as settings_service
from app.services import stats
from app.services.quiz import utc

router = APIRouter(prefix="/api")


def token(user: User) -> dict:
    return {"access_token": core.create_token(user.id)}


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
    user = User(
        full_name=body.full_name.strip(),
        email=body.email.lower(),
        password_hash=core.hash_password(body.password),
        role="STUDENT",
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "This email is already registered") from None
    return token(user)


@router.post("/auth/login")
def login(body: Login, db=Depends(core.get_db)):
    user = db.scalar(select(User).where(User.email == body.email.lower()))
    if (
        not user
        or not user.is_active
        or not core.verify_password(body.password, user.password_hash)
    ):
        raise HTTPException(401, "Wrong email or password")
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
    if not record or record.used_at is not None or utc(record.expires_at) < now:
        raise HTTPException(400, "This reset link is invalid or has expired")
    user = db.get(User, record.user_id)
    if not user or not user.is_active:
        raise HTTPException(400, "This reset link is invalid or has expired")
    user.password_hash = core.hash_password(body.new_password)
    record.used_at = now
    db.commit()
    return {"message": "Your password has been updated. You can now sign in."}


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
    user.email = body.email.lower()
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "This email is already in use") from None
    db.refresh(user)
    return user


@router.put("/me/password", status_code=204)
def change_password(
    body: PasswordChange,
    user=Depends(current_user),
    db=Depends(core.get_db),
):
    if not core.verify_password(body.current_password, user.password_hash):
        raise HTTPException(400, "Current password is incorrect")
    user.password_hash = core.hash_password(body.new_password)
    db.commit()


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
