from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

Role = Literal["ADMIN", "TEACHER", "STUDENT"]
Difficulty = Literal["EASY", "MEDIUM", "HARD"]
Theme = Literal["light", "dark", "system"]


def check_bcrypt_length(value: str) -> str:
    if len(value.encode()) > 72:
        raise ValueError("password is too long")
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
    def bcrypt_limit(cls, value: str) -> str:
        return check_bcrypt_length(value)


class Me(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    full_name: str
    email: str
    role: str
    theme: str = "light"
    email_notifications: bool = True
    created_at: datetime | None = None


class ProfileUpdate(BaseModel):
    full_name: str = Field(min_length=2, max_length=80)
    email: EmailStr


class PasswordChange(BaseModel):
    current_password: str = Field(min_length=8, max_length=72)
    new_password: str = Field(min_length=8, max_length=72)

    @field_validator("new_password")
    @classmethod
    def bcrypt_limit(cls, value: str) -> str:
        return check_bcrypt_length(value)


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
    def bcrypt_limit(cls, value: str) -> str:
        return check_bcrypt_length(value)


class AdminUserCreate(BaseModel):
    full_name: str = Field(min_length=2, max_length=80)
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)
    role: Role = "TEACHER"

    @field_validator("password")
    @classmethod
    def bcrypt_limit(cls, value: str) -> str:
        return check_bcrypt_length(value)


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


class QuestionIn(BaseModel):
    category_id: int
    text: str = Field(min_length=3, max_length=1000)
    difficulty: Difficulty
    points: float = Field(1, gt=0, le=100)
    options: list[Annotated[str, Field(min_length=1)]] = Field(
        min_length=4, max_length=4
    )
    correct: int = Field(ge=0, le=3)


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


class StatusIn(BaseModel):
    status: Literal["DRAFT", "PUBLISHED", "ARCHIVED"]


class AnswerIn(BaseModel):
    question_id: int
    option_id: int | None = None
    marked: bool = False
