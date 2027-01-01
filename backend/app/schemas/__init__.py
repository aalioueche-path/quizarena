import re
from datetime import UTC, datetime
from typing import Annotated, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    field_validator,
    model_validator,
)

Role = Literal["ADMIN", "TEACHER", "STUDENT"]
Difficulty = Literal["EASY", "MEDIUM", "HARD"]
Theme = Literal["light", "dark", "system"]
QuestionType = Literal["SINGLE_CHOICE", "TRUE_FALSE", "MULTIPLE_SELECT"]
LatePolicy = Literal["ALLOW_UNTIL_DURATION", "HARD_CLOSE"]


def validate_password_strength(value: str) -> str:
    if len(value.encode()) > 72:
        raise ValueError("Password is too long (maximum 72 bytes)")
    if (
        len(value) < 8
        or not re.search(r"[A-Z]", value)
        or not re.search(r"[a-z]", value)
        or not re.search(r"\d", value)
        or not re.search(r"[^A-Za-z0-9]", value)
    ):
        raise ValueError(
            "Password must be at least 8 characters and include uppercase, "
            "lowercase, a number, and a symbol"
        )
    return value


class Login(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)
    role: Role | None = None


class Register(Login):
    """Public registration always creates a student."""

    full_name: str = Field(min_length=2, max_length=80)

    @field_validator("password")
    @classmethod
    def strong_password(cls, value: str) -> str:
        return validate_password_strength(value)


class VerifyEmailIn(BaseModel):
    token: str = Field(min_length=16, max_length=256)


class ResendVerificationIn(BaseModel):
    email: EmailStr


class Me(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    full_name: str
    email: str
    role: str
    email_verified: bool = True
    pending_email: str | None = None
    theme: str = "light"
    email_notifications: bool = True
    created_at: datetime | None = None


class ProfileUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    full_name: str = Field(min_length=2, max_length=80)


class EmailChangeRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=72)
    new_email: EmailStr


class PasswordChange(BaseModel):
    current_password: str = Field(min_length=8, max_length=72)
    new_password: str = Field(min_length=8, max_length=72)

    @field_validator("new_password")
    @classmethod
    def strong_password(cls, value: str) -> str:
        return validate_password_strength(value)


class PreferencesUpdate(BaseModel):
    theme: Theme
    email_notifications: bool = True


class ForgotPasswordIn(BaseModel):
    email: EmailStr


class ResetPasswordIn(BaseModel):
    token: str = Field(min_length=16, max_length=256)
    new_password: str = Field(min_length=8, max_length=72)

    @field_validator("new_password")
    @classmethod
    def strong_password(cls, value: str) -> str:
        return validate_password_strength(value)


class AdminUserCreate(BaseModel):
    full_name: str = Field(min_length=2, max_length=80)
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)
    role: Role = "TEACHER"

    @field_validator("password")
    @classmethod
    def strong_password(cls, value: str) -> str:
        return validate_password_strength(value)


class AdminUserUpdate(BaseModel):
    full_name: str | None = Field(None, min_length=2, max_length=80)
    role: Role | None = None
    is_active: bool | None = None


class PlatformSettingIn(BaseModel):
    platform_name: str = Field(min_length=2, max_length=60)
    allow_registration: bool = True
    default_duration_minutes: int = Field(ge=1, le=180)
    default_passing_percent: int = Field(ge=0, le=100)
    default_wrong_points: float = Field(ge=0, le=100)
    default_margin_seconds: int = Field(ge=0, le=300)
    default_show_corrections: bool = True


class CategoryIn(BaseModel):
    name: str = Field(min_length=2, max_length=60)


class AnnouncementIn(BaseModel):
    title: str = Field(min_length=2, max_length=120)
    body: str = Field(min_length=2, max_length=1000)
    quiz_id: int | None = None
    send_email: bool = False


class OpenTDBQuestionItem(BaseModel):
    text: str = Field(min_length=3, max_length=1000)
    category: str = Field(default="Open Trivia DB", max_length=120)
    difficulty: Difficulty = "MEDIUM"
    question_type: Literal["SINGLE_CHOICE", "TRUE_FALSE"] = "SINGLE_CHOICE"
    points: float = Field(default=1, gt=0, le=100)
    options: list[Annotated[str, Field(min_length=1, max_length=500)]] = Field(
        min_length=2, max_length=10
    )
    correct_index: int = Field(ge=0, le=9)

    @model_validator(mode="after")
    def validate_item(self):
        from app.services.opentdb import decode_text

        self.text = decode_text(self.text)
        self.category = decode_text(self.category) or "Open Trivia DB"
        self.options = [decode_text(o) for o in self.options]

        if not self.text:
            raise ValueError("Question text cannot be blank")
        if any(not o for o in self.options):
            raise ValueError("Answer options cannot be blank")
        if len({o.casefold() for o in self.options}) != len(self.options):
            raise ValueError("Answer options must be distinct")
        if self.correct_index >= len(self.options):
            raise ValueError("Correct option index is out of range")
        if self.question_type == "TRUE_FALSE" and len(self.options) != 2:
            raise ValueError("True/False questions must have exactly 2 options")
        return self


class OpenTDBImportSelectedIn(BaseModel):
    questions: list[OpenTDBQuestionItem] = Field(min_length=1, max_length=50)


class QuestionIn(BaseModel):
    category_id: int
    text: str = Field(min_length=3, max_length=1000)
    question_type: QuestionType = "SINGLE_CHOICE"
    explanation: str | None = Field(default=None, max_length=2000)
    partial_credit: bool = False
    difficulty: Difficulty
    points: float = Field(1, gt=0, le=100)
    options: list[Annotated[str, Field(min_length=1, max_length=500)]] = Field(
        min_length=2, max_length=10
    )
    correct: int | None = Field(default=None, ge=0, le=9)
    correct_indices: list[int] | None = None

    @model_validator(mode="after")
    def validate_question(self):
        cleaned_options = [o.strip() for o in self.options]
        if any(not o for o in cleaned_options):
            raise ValueError("Answer options cannot be blank")
        self.options = cleaned_options
        if self.explanation is not None:
            self.explanation = self.explanation.strip() or None

        if self.correct_indices is not None:
            indices = sorted(set(self.correct_indices))
        elif self.correct is not None:
            indices = [self.correct]
        else:
            indices = []

        if any(i < 0 or i >= len(self.options) for i in indices):
            raise ValueError("Correct option index is out of range")

        if self.question_type == "TRUE_FALSE":
            if len(self.options) != 2:
                raise ValueError("True/False questions must have exactly 2 options")
            if len(indices) != 1:
                raise ValueError(
                    "True/False questions must have exactly 1 correct answer"
                )
            self.partial_credit = False
        elif self.question_type == "SINGLE_CHOICE":
            if len(indices) != 1:
                raise ValueError(
                    "Single-choice questions must have exactly 1 correct answer"
                )
            self.partial_credit = False
        else:  # MULTIPLE_SELECT
            if len(indices) < 2:
                raise ValueError(
                    "Multiple-select questions must have at least 2 correct answers"
                )

        self.correct_indices = indices
        self.correct = indices[0]
        return self


class QuizIn(BaseModel):
    title: str = Field(min_length=3, max_length=120)
    description: str = Field("", max_length=1000)
    duration_minutes: int = Field(ge=1, le=180)
    margin_seconds: int = Field(10, ge=0, le=300)
    passing_percent: int = Field(50, ge=0, le=100)
    wrong_points: float = Field(0, ge=0, le=100)
    selection_mode: Literal["MANUAL", "RANDOM"] = "MANUAL"
    show_corrections: bool = True
    question_ids: list[int] = Field(default_factory=list)
    rules: dict[Difficulty, int] = Field(default_factory=dict)
    publish: bool = False
    opens_at: datetime | None = None
    closes_at: datetime | None = None
    late_policy: LatePolicy = "ALLOW_UNTIL_DURATION"
    max_attempts: int | None = Field(default=1, ge=1, le=100)

    @model_validator(mode="after")
    def validate_schedule(self):
        if self.opens_at and self.opens_at.tzinfo is None:
            self.opens_at = self.opens_at.replace(tzinfo=UTC)
        if self.closes_at and self.closes_at.tzinfo is None:
            self.closes_at = self.closes_at.replace(tzinfo=UTC)
        if self.opens_at and self.closes_at and self.closes_at <= self.opens_at:
            raise ValueError("Closing date must be after opening date")
        return self


class StatusIn(BaseModel):
    status: Literal["DRAFT", "PUBLISHED", "ARCHIVED"]


class AnswerIn(BaseModel):
    question_id: int
    option_id: int | None = None
    option_ids: list[int] | None = None
    marked: bool = False
