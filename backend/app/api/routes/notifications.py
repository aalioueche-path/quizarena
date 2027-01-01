import uuid

from fastapi import APIRouter, Depends, HTTPException

from app import core
from app.api.deps import current_user
from app.models import Quiz, User
from app.schemas import AnnouncementIn
from app.services import notifications as service

router = APIRouter(prefix="/api")


@router.get("/notifications")
def list_notifications(
    unread_only: bool = False,
    user: User = Depends(current_user),
    db=Depends(core.get_db),
):
    return service.list_for_user(db, user, unread_only=unread_only)


@router.get("/notifications/unread-count")
def get_unread_count(
    user: User = Depends(current_user),
    db=Depends(core.get_db),
):
    service.sync_student_quiz_notifications(db, user)
    return {"unread_count": service.unread_count(db, user.id)}


@router.post("/notifications/{notification_id}/read")
def mark_notification_read(
    notification_id: int,
    user: User = Depends(current_user),
    db=Depends(core.get_db),
):
    note = service.mark_read(db, user, notification_id)
    if not note:
        raise HTTPException(404, "Notification not found")
    return {
        "notification": service.serialize(note),
        "unread_count": service.unread_count(db, user.id),
    }


@router.post("/notifications/read-all")
def mark_all_notifications_read(
    user: User = Depends(current_user),
    db=Depends(core.get_db),
):
    updated = service.mark_all_read(db, user)
    return {"updated": updated, "unread_count": 0}


@router.post("/teacher/announcements", status_code=201)
def send_announcement(
    body: AnnouncementIn,
    user: User = Depends(current_user),
    db=Depends(core.get_db),
):
    if user.role not in ("TEACHER", "ADMIN"):
        raise HTTPException(403, "Only teachers or admins can send announcements")
    link = None
    if body.quiz_id is not None:
        quiz = db.get(Quiz, body.quiz_id)
        if not quiz or (user.role == "TEACHER" and quiz.owner_id != user.id):
            raise HTTPException(404, "Quiz not found")
        link = f"/student/quizzes/{quiz.id}"
    key = f"announcement:{uuid.uuid4().hex}"
    sent = service.notify_students(
        db,
        "ANNOUNCEMENT",
        body.title.strip(),
        body.body.strip(),
        link=link,
        dedupe_key_prefix=key,
        send_email=body.send_email,
    )
    db.commit()
    return {
        "message": f"Announcement sent to {sent} student(s).",
        "recipients": sent,
    }
