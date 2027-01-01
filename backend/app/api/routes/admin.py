from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError

from app import core
from app.api.routes.quizzes import _attempt_count, _question_count, admin
from app.models import Quiz, User
from app.schemas import AdminUserCreate, AdminUserUpdate, PlatformSettingIn, StatusIn
from app.services import settings as settings_service

router = APIRouter(prefix="/api/admin")


@router.get("/users")
def list_users(
    role: str | None = None,
    search: str | None = None,
    user=Depends(admin),
    db=Depends(core.get_db),
):
    query = select(User).order_by(User.id.desc())
    if role and role.upper() in ("ADMIN", "TEACHER", "STUDENT"):
        query = query.where(User.role == role.upper())
    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.where(or_(User.full_name.ilike(term), User.email.ilike(term)))
    items = db.scalars(query).all()
    return [
        {
            "id": u.id,
            "full_name": u.full_name,
            "email": u.email,
            "role": u.role,
            "is_active": u.is_active,
            "created_at": u.created_at.isoformat() if u.created_at else None,
            "is_me": u.id == user.id,
        }
        for u in items
    ]


@router.post("/users", status_code=201)
def create_user(
    body: AdminUserCreate,
    user=Depends(admin),
    db=Depends(core.get_db),
):
    created = User(
        full_name=body.full_name.strip(),
        email=body.email.lower(),
        password_hash=core.hash_password(body.password),
        role=body.role,
        is_active=True,
        email_verified=True,
    )
    db.add(created)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "This email is already registered") from None
    db.refresh(created)
    return {
        "id": created.id,
        "full_name": created.full_name,
        "email": created.email,
        "role": created.role,
        "is_active": created.is_active,
    }


@router.put("/users/{user_id}")
def update_user(
    user_id: int,
    body: AdminUserUpdate,
    current=Depends(admin),
    db=Depends(core.get_db),
):
    target = db.get(User, user_id)
    if not target:
        raise HTTPException(404, "User not found")
    if target.id == current.id:
        if body.is_active is False:
            raise HTTPException(409, "You cannot deactivate your own account")
        if body.role and body.role != "ADMIN":
            raise HTTPException(409, "You cannot remove your own admin role")
    if body.full_name is not None:
        target.full_name = body.full_name.strip()
    if body.role is not None:
        raise HTTPException(
            400,
            "Roles cannot be changed after creation. "
            "Create a new account with the required role.",
        )
    if body.is_active is not None:
        target.is_active = body.is_active
    db.commit()
    db.refresh(target)
    return {
        "id": target.id,
        "full_name": target.full_name,
        "email": target.email,
        "role": target.role,
        "is_active": target.is_active,
    }


@router.get("/quizzes")
def list_quizzes(
    status: str | None = None,
    search: str | None = None,
    user=Depends(admin),
    db=Depends(core.get_db),
):
    query = (
        select(Quiz, User.full_name, User.email)
        .join(User, User.id == Quiz.owner_id)
        .order_by(Quiz.id.desc())
    )
    if status and status.upper() in ("DRAFT", "PUBLISHED", "ARCHIVED"):
        query = query.where(Quiz.status == status.upper())
    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.where(
            or_(
                Quiz.title.ilike(term),
                User.full_name.ilike(term),
                User.email.ilike(term),
            )
        )
    return [
        {
            "id": q.id,
            "title": q.title,
            "description": q.description,
            "status": q.status,
            "owner_id": q.owner_id,
            "owner_name": name,
            "owner_email": email,
            "duration_minutes": q.duration_seconds // 60,
            "selection_mode": q.selection_mode,
            "questions": _question_count(db, q),
            "attempts": _attempt_count(db, q.id),
        }
        for q, name, email in db.execute(query)
    ]


@router.put("/quizzes/{quiz_id}/status", status_code=204)
def set_quiz_status(
    quiz_id: int,
    body: StatusIn,
    user=Depends(admin),
    db=Depends(core.get_db),
):
    quiz = db.get(Quiz, quiz_id)
    if not quiz:
        raise HTTPException(404, "Quiz not found")
    quiz.status = body.status
    db.commit()


@router.get("/settings")
def get_platform_settings(user=Depends(admin), db=Depends(core.get_db)):
    cfg = settings_service.get_settings(db)
    return {
        "platform_name": cfg.platform_name,
        "allow_registration": cfg.allow_registration,
        "default_duration_minutes": cfg.default_duration_minutes,
        "default_passing_percent": cfg.default_passing_percent,
        "default_wrong_points": cfg.default_wrong_points,
        "default_margin_seconds": cfg.default_margin_seconds,
        "default_show_corrections": cfg.default_show_corrections,
        "updated_at": cfg.updated_at.isoformat() if cfg.updated_at else None,
        "user_count": db.scalar(select(func.count()).select_from(User)) or 0,
    }


@router.put("/settings")
def update_platform_settings(
    body: PlatformSettingIn,
    user=Depends(admin),
    db=Depends(core.get_db),
):
    cfg = settings_service.get_settings(db)
    cfg.platform_name = body.platform_name.strip()
    cfg.allow_registration = body.allow_registration
    cfg.default_duration_minutes = body.default_duration_minutes
    cfg.default_passing_percent = body.default_passing_percent
    cfg.default_wrong_points = body.default_wrong_points
    cfg.default_margin_seconds = body.default_margin_seconds
    cfg.default_show_corrections = body.default_show_corrections
    cfg.updated_at = datetime.now(UTC)
    db.commit()
    db.refresh(cfg)
    return {
        "platform_name": cfg.platform_name,
        "allow_registration": cfg.allow_registration,
        "default_duration_minutes": cfg.default_duration_minutes,
        "default_passing_percent": cfg.default_passing_percent,
        "default_wrong_points": cfg.default_wrong_points,
        "default_margin_seconds": cfg.default_margin_seconds,
        "default_show_corrections": cfg.default_show_corrections,
        "updated_at": cfg.updated_at.isoformat() if cfg.updated_at else None,
    }
