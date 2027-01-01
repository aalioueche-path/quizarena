"""Persistent in-app notifications with deduplication and email delivery."""

from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError

from app import core
from app.models import Attempt, Notification, Quiz, User

CRITICAL_TYPES = {"ACCOUNT_SECURITY", "EMAIL_VERIFICATION"}


def utc(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=UTC)


def create_notification(
    db,
    user: User,
    ntype: str,
    title: str,
    body: str,
    link: str | None = None,
    dedupe_key: str | None = None,
    send_email: bool = False,
) -> Notification | None:
    """Create a persistent notification if dedupe_key has not been sent yet."""
    if dedupe_key:
        existing = db.scalar(
            select(Notification.id).where(
                Notification.user_id == user.id,
                Notification.dedupe_key == dedupe_key,
            )
        )
        if existing:
            return None
    note = Notification(
        user_id=user.id,
        type=ntype,
        title=title[:140],
        body=body[:1000],
        link=link,
        dedupe_key=dedupe_key,
        is_read=False,
    )
    try:
        with db.begin_nested():
            db.add(note)
            db.flush()
    except IntegrityError:
        return None
    if send_email and (ntype in CRITICAL_TYPES or user.email_notifications):
        try:
            core.send_notice_email(
                user.email,
                f"QuizArena: {title[:100]}",
                title,
                body,
                link,
            )
        except Exception:
            core.logger.exception("Failed to send notification email")
    return note


def notify_students(
    db,
    ntype: str,
    title: str,
    body: str,
    link: str | None = None,
    dedupe_key_prefix: str | None = None,
    send_email: bool = False,
) -> int:
    students = db.scalars(
        select(User).where(
            User.role == "STUDENT",
            User.is_active.is_(True),
            User.email_verified.is_(True),
        )
    ).all()
    created = 0
    for s in students:
        dedupe = f"{dedupe_key_prefix}:{s.id}" if dedupe_key_prefix else None
        if create_notification(
            db,
            s,
            ntype,
            title,
            body,
            link=link,
            dedupe_key=dedupe,
            send_email=send_email,
        ):
            created += 1
    return created


def notify_quiz_publication(db, quiz: Quiz) -> int:
    now = datetime.now(UTC)
    if quiz.status != "PUBLISHED":
        return 0
    if quiz.opens_at and utc(quiz.opens_at) > now:
        opens_str = utc(quiz.opens_at).strftime("%Y-%m-%d %H:%M UTC")
        return notify_students(
            db,
            "QUIZ_SCHEDULED",
            f"Quiz scheduled: {quiz.title}",
            f'"{quiz.title}" is scheduled to open on {opens_str}.',
            link=f"/student/quizzes/{quiz.id}",
            dedupe_key_prefix=f"quiz-scheduled:{quiz.id}:{utc(quiz.opens_at).isoformat()}",
            send_email=False,
        )
    return notify_students(
        db,
        "QUIZ_PUBLISHED",
        f"New quiz published: {quiz.title}",
        f'"{quiz.title}" is now available to take.',
        link=f"/student/quizzes/{quiz.id}",
        dedupe_key_prefix=f"quiz-published:{quiz.id}",
        send_email=False,
    )


def sync_student_quiz_notifications(db, user: User) -> None:
    """Create deduplicated deadline and newly-opened quiz alerts for a student."""
    if user.role != "STUDENT" or not user.is_active or not user.email_verified:
        return
    now = datetime.now(UTC)
    soon = now + timedelta(hours=24)
    quizzes = db.scalars(select(Quiz).where(Quiz.status == "PUBLISHED")).all()
    changed = False
    for quiz in quizzes:
        opens_at = utc(quiz.opens_at) if quiz.opens_at else None
        closes_at = utc(quiz.closes_at) if quiz.closes_at else None
        # Scheduled quiz has now opened
        if opens_at and opens_at <= now and (not closes_at or closes_at > now):
            created = create_notification(
                db,
                user,
                "QUIZ_PUBLISHED",
                f"Quiz now available: {quiz.title}",
                f'The scheduled quiz "{quiz.title}" is now open.',
                link=f"/student/quizzes/{quiz.id}",
                dedupe_key=f"quiz-available:{quiz.id}:{opens_at.isoformat()}",
            )
            if created:
                changed = True
        # Upcoming deadline within 24 hours (skip if already finished all attempts)
        if closes_at and now < closes_at <= soon and (not opens_at or opens_at <= now):
            used = (
                db.scalar(
                    select(func.count())
                    .select_from(Attempt)
                    .where(
                        Attempt.quiz_id == quiz.id,
                        Attempt.student_id == user.id,
                    )
                )
                or 0
            )
            has_open = db.scalar(
                select(Attempt.id).where(
                    Attempt.quiz_id == quiz.id,
                    Attempt.student_id == user.id,
                    Attempt.status == "IN_PROGRESS",
                )
            )
            exhausted = (
                quiz.max_attempts is not None
                and used >= quiz.max_attempts
                and not has_open
            )
            if not exhausted:
                hours_left = max(1, int((closes_at - now).total_seconds() // 3600))
                created = create_notification(
                    db,
                    user,
                    "QUIZ_DEADLINE",
                    f"Upcoming deadline: {quiz.title}",
                    f'"{quiz.title}" closes in about {hours_left} hour(s).',
                    link=f"/student/quizzes/{quiz.id}",
                    dedupe_key=f"quiz-deadline:{quiz.id}:{closes_at.isoformat()}",
                )
                if created:
                    changed = True
    if changed:
        db.commit()


def serialize(note: Notification) -> dict:
    return {
        "id": note.id,
        "type": note.type,
        "title": note.title,
        "body": note.body,
        "link": note.link,
        "is_read": note.is_read,
        "created_at": utc(note.created_at).isoformat(),
    }


def list_for_user(db, user: User, unread_only: bool = False) -> dict:
    sync_student_quiz_notifications(db, user)
    query = select(Notification).where(Notification.user_id == user.id)
    if unread_only:
        query = query.where(Notification.is_read.is_(False))
    items = db.scalars(query.order_by(Notification.created_at.desc()).limit(100)).all()
    unread = unread_count(db, user.id)
    return {"items": [serialize(n) for n in items], "unread_count": unread}


def unread_count(db, user_id: int) -> int:
    return (
        db.scalar(
            select(func.count())
            .select_from(Notification)
            .where(Notification.user_id == user_id, Notification.is_read.is_(False))
        )
        or 0
    )


def mark_read(db, user: User, notification_id: int) -> Notification | None:
    note = db.get(Notification, notification_id)
    if not note or note.user_id != user.id:
        return None
    if not note.is_read:
        note.is_read = True
        db.commit()
    return note


def mark_all_read(db, user: User) -> int:
    result = db.execute(
        update(Notification)
        .where(Notification.user_id == user.id, Notification.is_read.is_(False))
        .values(is_read=True)
    )
    db.commit()
    return result.rowcount or 0
