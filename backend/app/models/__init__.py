from datetime import UTC, datetime

from sqlalchemy import JSON, CheckConstraint, DateTime, ForeignKey, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core import Base


def now():
    return datetime.now(UTC)


def fk(target, **kwargs):
    return mapped_column(ForeignKey(target), index=True, **kwargs)


class Id:
    id: Mapped[int] = mapped_column(primary_key=True)


class User(Id, Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("role IN ('ADMIN','TEACHER','STUDENT')"),
        CheckConstraint("theme IN ('light','dark','system')"),
    )
    full_name: Mapped[str]
    email: Mapped[str] = mapped_column(unique=True)
    password_hash: Mapped[str]
    role: Mapped[str]
    is_active: Mapped[bool] = mapped_column(default=True)
    email_verified: Mapped[bool] = mapped_column(default=False)
    pending_email: Mapped[str | None] = mapped_column(default=None)
    token_version: Mapped[int] = mapped_column(default=0)
    theme: Mapped[str] = mapped_column(default="light")
    email_notifications: Mapped[bool] = mapped_column(default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Category(Id, Base):
    __tablename__ = "categories"
    __table_args__ = (UniqueConstraint("owner_id", "name"),)
    owner_id: Mapped[int] = fk("users.id")
    name: Mapped[str]


class Question(Id, Base):
    __tablename__ = "questions"
    __table_args__ = (
        CheckConstraint(
            "question_type IN ('SINGLE_CHOICE','TRUE_FALSE','MULTIPLE_SELECT')"
        ),
    )
    owner_id: Mapped[int] = fk("users.id")
    category_id: Mapped[int] = fk("categories.id")
    text: Mapped[str]
    question_type: Mapped[str] = mapped_column(default="SINGLE_CHOICE", index=True)
    explanation: Mapped[str | None] = mapped_column(default=None)
    partial_credit: Mapped[bool] = mapped_column(default=False)
    difficulty: Mapped[str] = mapped_column(index=True)
    points: Mapped[float]


class Option(Id, Base):
    __tablename__ = "options"
    question_id: Mapped[int] = fk("questions.id")
    text: Mapped[str]
    is_correct: Mapped[bool]


class Quiz(Id, Base):
    __tablename__ = "quizzes"
    owner_id: Mapped[int] = fk("users.id")
    title: Mapped[str]
    description: Mapped[str]
    status: Mapped[str] = mapped_column(default="DRAFT", index=True)
    selection_mode: Mapped[str] = mapped_column(default="MANUAL")
    show_corrections: Mapped[bool] = mapped_column(default=True)
    duration_seconds: Mapped[int]
    margin_seconds: Mapped[int]
    passing_percent: Mapped[int]
    wrong_points: Mapped[float]
    opens_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), default=None
    )
    closes_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), default=None
    )
    late_policy: Mapped[str] = mapped_column(default="ALLOW_UNTIL_DURATION")
    max_attempts: Mapped[int | None] = mapped_column(nullable=True)


class QuizQuestion(Id, Base):
    __tablename__ = "quiz_questions"
    __table_args__ = (UniqueConstraint("quiz_id", "question_id"),)
    quiz_id: Mapped[int] = fk("quizzes.id")
    question_id: Mapped[int] = fk("questions.id")


class QuizRule(Id, Base):
    __tablename__ = "quiz_rules"
    __table_args__ = (UniqueConstraint("quiz_id", "difficulty"),)
    quiz_id: Mapped[int] = fk("quizzes.id")
    difficulty: Mapped[str]
    quota: Mapped[int]


class Attempt(Id, Base):
    __tablename__ = "attempts"
    __table_args__ = (
        UniqueConstraint(
            "quiz_id",
            "student_id",
            "attempt_number",
            name="uq_attempts_quiz_student_number",
        ),
    )
    quiz_id: Mapped[int] = fk("quizzes.id")
    student_id: Mapped[int] = fk("users.id")
    attempt_number: Mapped[int] = mapped_column(default=1)
    status: Mapped[str] = mapped_column(default="IN_PROGRESS", index=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    score: Mapped[float | None] = mapped_column(index=True)


class AttemptQuestion(Id, Base):
    __tablename__ = "attempt_questions"
    __table_args__ = (UniqueConstraint("attempt_id", "question_id"),)
    attempt_id: Mapped[int] = fk("attempts.id")
    question_id: Mapped[int] = fk("questions.id")
    position: Mapped[int]
    selected_option_id: Mapped[int | None] = fk("options.id")
    selected_option_ids: Mapped[list | None] = mapped_column(JSON, default=None)
    marked: Mapped[bool] = mapped_column(default=False)


class ImportReport(Id, Base):
    __tablename__ = "import_reports"
    owner_id: Mapped[int] = fk("users.id")
    filename: Mapped[str]
    total: Mapped[int]
    imported: Mapped[int]
    rejected: Mapped[list] = mapped_column(JSON)


class PasswordResetToken(Id, Base):
    __tablename__ = "password_reset_tokens"
    user_id: Mapped[int] = fk("users.id")
    token_hash: Mapped[str] = mapped_column(unique=True, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class EmailVerificationToken(Id, Base):
    __tablename__ = "email_verification_tokens"
    __table_args__ = (CheckConstraint("purpose IN ('SIGNUP','EMAIL_CHANGE')"),)
    user_id: Mapped[int] = fk("users.id")
    email: Mapped[str]
    purpose: Mapped[str] = mapped_column(index=True)
    token_hash: Mapped[str] = mapped_column(unique=True, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Notification(Id, Base):
    __tablename__ = "notifications"
    __table_args__ = (
        UniqueConstraint("user_id", "dedupe_key", name="uq_notifications_user_dedupe"),
    )
    user_id: Mapped[int] = fk("users.id")
    type: Mapped[str] = mapped_column(index=True)
    title: Mapped[str]
    body: Mapped[str]
    link: Mapped[str | None] = mapped_column(default=None)
    dedupe_key: Mapped[str | None] = mapped_column(default=None, index=True)
    is_read: Mapped[bool] = mapped_column(default=False, index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now, index=True
    )


class PlatformSetting(Id, Base):
    __tablename__ = "platform_settings"
    platform_name: Mapped[str] = mapped_column(default="QuizArena")
    allow_registration: Mapped[bool] = mapped_column(default=True)
    default_duration_minutes: Mapped[int] = mapped_column(default=15)
    default_passing_percent: Mapped[int] = mapped_column(default=50)
    default_wrong_points: Mapped[float] = mapped_column(default=0.0)
    default_margin_seconds: Mapped[int] = mapped_column(default=10)
    default_show_corrections: Mapped[bool] = mapped_column(default=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
