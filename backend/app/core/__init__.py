import hashlib
import html
import logging
import os
import secrets
import smtplib
from datetime import UTC, datetime, timedelta
from email.message import EmailMessage

import bcrypt
import jwt
from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

load_dotenv()
logger = logging.getLogger("quizarena")
SECRET = os.environ["JWT_SECRET"]
if len(SECRET) < 32:
    raise RuntimeError("JWT_SECRET needs at least 32 characters")
ORIGINS = os.getenv("ALLOWED_ORIGINS", "http://localhost:5173").split(",")
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")
RESET_TOKEN_MINUTES = int(os.getenv("RESET_TOKEN_MINUTES", "30"))
VERIFICATION_TOKEN_HOURS = int(os.getenv("VERIFICATION_TOKEN_HOURS", "24"))
RESEND_COOLDOWN_SECONDS = int(os.getenv("RESEND_COOLDOWN_SECONDS", "60"))
RESEND_MAX_PER_HOUR = int(os.getenv("RESEND_MAX_PER_HOUR", "5"))
engine = create_engine(os.getenv("DATABASE_URL", "sqlite:///./quizarena.db"))
SessionLocal = sessionmaker(engine)


class Base(DeclarativeBase):
    pass


def get_db():
    with SessionLocal() as db:
        yield db


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def verify_password(password: str, hashed: str) -> bool:
    return bcrypt.checkpw(password.encode()[:72], hashed.encode())


def create_token(user_id: int, token_version: int = 0) -> str:
    exp = datetime.now(UTC) + timedelta(hours=2)
    return jwt.encode(
        {"sub": str(user_id), "ver": token_version, "exp": exp},
        SECRET,
        "HS256",
    )


def new_token() -> tuple[str, str]:
    raw = secrets.token_urlsafe(32)
    return raw, hash_token(raw)


def new_reset_token() -> tuple[str, str]:
    return new_token()


def hash_token(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def _as_bool(value: str | None, default: bool = False) -> bool:
    if value is None or value.strip() == "":
        return default
    return value.strip().lower() in ("1", "true", "yes", "on")


def send_email(recipient: str, subject: str, text_body: str, html_body: str) -> bool:
    host = os.getenv("SMTP_HOST", "").strip()
    if not host:
        logger.warning(
            "SMTP_HOST is not configured; email (%s) to %s was not sent.",
            subject,
            recipient,
        )
        return False
    port_raw = os.getenv("SMTP_PORT", "587").strip()
    try:
        port = int(port_raw)
    except ValueError:
        logger.error("Invalid SMTP_PORT value; email (%s) was not sent.", subject)
        return False
    sender = os.getenv("SMTP_FROM", "no-reply@quizarena.local").strip()
    user = os.getenv("SMTP_USER", "").strip()
    password = os.getenv("SMTP_PASSWORD", "").strip()
    use_ssl = _as_bool(os.getenv("SMTP_USE_SSL"), default=False)
    use_tls = _as_bool(os.getenv("SMTP_USE_TLS"), default=not use_ssl)

    if host.lower() == "smtp.gmail.com" and user and len(password) != 16:
        logger.warning(
            "Gmail SMTP usually requires a 16-character App Password (without spaces). "
            "Current configured password length is %d.",
            len(password),
        )

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = sender
    msg["To"] = recipient.strip()
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")
    smtp_cls = smtplib.SMTP_SSL if use_ssl else smtplib.SMTP
    try:
        with smtp_cls(host, port, timeout=10) as server:
            server.ehlo()
            if not use_ssl and use_tls:
                server.starttls()
                server.ehlo()
            if user:
                server.login(user, password)
            server.send_message(msg)
        return True
    except smtplib.SMTPAuthenticationError:
        logger.error(
            "SMTP authentication failed for host=%s port=%s. "
            "Check SMTP_USER and SMTP_PASSWORD (use a 16-char App Password for Gmail).",
            host,
            port,
        )
        return False
    except (smtplib.SMTPException, OSError) as exc:
        logger.error(
            "SMTP delivery failed for host=%s port=%s (%s): %s",
            host,
            port,
            type(exc).__name__,
            exc,
        )
        return False


def send_notice_email(
    recipient: str, subject: str, title: str, message: str, link: str | None = None
) -> bool:
    base_url = os.getenv("FRONTEND_URL", FRONTEND_URL).rstrip("/")
    full_link = f"{base_url}{link}" if link and link.startswith("/") else link
    if full_link:
        text_body = f"{message}\n\nOpen in QuizArena: {full_link}"
        html_body = _build_action_html(
            title,
            message,
            "Open QuizArena",
            full_link,
            "You received this because email notifications are enabled "
            "in your QuizArena account settings.",
        )
    else:
        text_body = message
        html_body = (
            '<div style="font-family:Inter,Arial,sans-serif;max-width:560px;'
            'margin:0 auto;padding:24px;color:#0f172a;">'
            '<h2 style="color:#4f46e5;margin:0 0 12px;">QuizArena</h2>'
            f'<h3 style="margin:0 0 12px;">{html.escape(title)}</h3>'
            f'<p style="line-height:1.5;margin:0 0 20px;">{html.escape(message)}</p>'
            "</div>"
        )
    return send_email(recipient, subject, text_body, html_body)


def _build_action_html(title: str, intro: str, label: str, link: str, note: str) -> str:
    safe_link = html.escape(link, quote=True)
    return (
        '<div style="font-family:Inter,Arial,sans-serif;max-width:560px;'
        'margin:0 auto;padding:24px;color:#0f172a;">'
        '<h2 style="color:#4f46e5;margin:0 0 12px;">QuizArena</h2>'
        f'<h3 style="margin:0 0 12px;">{html.escape(title)}</h3>'
        f'<p style="line-height:1.5;margin:0 0 20px;">{html.escape(intro)}</p>'
        f'<p style="margin:0 0 20px;"><a href="{safe_link}" '
        'style="display:inline-block;background:#6366f1;color:#fff;'
        "text-decoration:none;padding:12px 20px;border-radius:10px;"
        f'font-weight:600;">{html.escape(label)}</a></p>'
        f'<p style="font-size:13px;color:#475569;line-height:1.5;">'
        f"Or copy this link into your browser:<br>{safe_link}</p>"
        f'<p style="font-size:12px;color:#64748b;margin-top:20px;">'
        f"{html.escape(note)}</p></div>"
    )


def send_verification_email(recipient: str, raw_token: str) -> bool:
    base_url = os.getenv("FRONTEND_URL", FRONTEND_URL).rstrip("/")
    hours = int(os.getenv("VERIFICATION_TOKEN_HOURS", str(VERIFICATION_TOKEN_HOURS)))
    link = f"{base_url}/verify-email?token={raw_token}"
    intro = (
        "Thank you for signing up for QuizArena. Please verify your email address "
        f"to activate your account. This link expires in {hours} hours."
    )
    note = (
        "If you did not create a QuizArena account, "
        "you can safely ignore this email."
    )
    text_body = f"{intro}\n\n{link}\n\n{note}"
    html_body = _build_action_html(
        "Verify your email address", intro, "Verify email", link, note
    )
    return send_email(recipient, "Verify your QuizArena email", text_body, html_body)


def send_email_change_verification(recipient: str, raw_token: str) -> bool:
    base_url = os.getenv("FRONTEND_URL", FRONTEND_URL).rstrip("/")
    hours = int(os.getenv("VERIFICATION_TOKEN_HOURS", str(VERIFICATION_TOKEN_HOURS)))
    link = f"{base_url}/verify-email?token={raw_token}"
    intro = (
        "We received a request to change your QuizArena email address to this address. "
        f"Confirm the change using the link below (expires in {hours} hours)."
    )
    note = (
        "Your previous email address remains active until you verify this one. "
        "If you did not request this change, ignore this email and change "
        "your password."
    )
    text_body = f"{intro}\n\n{link}\n\n{note}"
    html_body = _build_action_html(
        "Confirm your new email address",
        intro,
        "Confirm new email",
        link,
        note,
    )
    return send_email(
        recipient, "Confirm your new QuizArena email", text_body, html_body
    )


def send_reset_email(recipient: str, raw_token: str) -> bool:
    base_url = os.getenv("FRONTEND_URL", FRONTEND_URL).rstrip("/")
    minutes = int(os.getenv("RESET_TOKEN_MINUTES", str(RESET_TOKEN_MINUTES)))
    link = f"{base_url}/reset-password?token={raw_token}"
    intro = (
        "Click the link below to reset your QuizArena password. "
        f"This link expires in {minutes} minutes and can be used only once."
    )
    note = "If you did not request a password reset, you can safely ignore this email."
    text_body = f"{intro}\n\n{link}\n\n{note}"
    html_body = _build_action_html(
        "Reset your password", intro, "Reset password", link, note
    )
    return send_email(recipient, "Reset your QuizArena password", text_body, html_body)
