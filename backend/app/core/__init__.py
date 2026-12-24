import hashlib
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


def create_token(user_id: int) -> str:
    exp = datetime.now(UTC) + timedelta(hours=2)
    return jwt.encode({"sub": str(user_id), "exp": exp}, SECRET, "HS256")


def new_reset_token() -> tuple[str, str]:
    raw = secrets.token_urlsafe(32)
    return raw, hash_token(raw)


def hash_token(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def send_reset_email(recipient: str, raw_token: str) -> bool:
    link = f"{FRONTEND_URL}/reset-password?token={raw_token}"
    host = os.getenv("SMTP_HOST", "").strip()
    if not host:
        logger.info("Password reset link for %s: %s", recipient, link)
        return False
    msg = EmailMessage()
    msg["Subject"] = "Reset your QuizArena password"
    msg["From"] = os.getenv("SMTP_FROM", "no-reply@quizarena.local")
    msg["To"] = recipient
    msg.set_content(
        f"Click the link below to reset your password (expires in "
        f"{RESET_TOKEN_MINUTES} minutes):\n\n{link}\n\n"
        "If you did not request this, you can safely ignore this email."
    )
    port = int(os.getenv("SMTP_PORT", "587"))
    user = os.getenv("SMTP_USER", "")
    password = os.getenv("SMTP_PASSWORD", "")
    with smtplib.SMTP(host, port, timeout=10) as server:
        server.starttls()
        if user:
            server.login(user, password)
        server.send_message(msg)
    return True
