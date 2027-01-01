from collections import defaultdict

from sqlalchemy import func, select

from app.models import Attempt, Question, Quiz, QuizQuestion, QuizRule, User
from app.services import quiz as quiz_service
from app.services import reports


def count(db, model, *where) -> int:
    return db.scalar(select(func.count()).select_from(model).where(*where)) or 0


def public(db) -> dict:
    return {
        "students": count(db, User, User.role == "STUDENT"),
        "quizzes": count(db, Quiz, Quiz.status == "PUBLISHED"),
        "questions": count(db, Question),
        "attempts": count(db, Attempt, Attempt.status != "IN_PROGRESS"),
    }


def _quiz_question_count(db, quiz: Quiz) -> int:
    if quiz.selection_mode == "RANDOM":
        return (
            db.scalar(
                select(func.sum(QuizRule.quota)).where(QuizRule.quiz_id == quiz.id)
            )
            or 0
        )
    return count(db, QuizQuestion, QuizQuestion.quiz_id == quiz.id)


def dashboard(db, user: User) -> dict:
    """Real stats and recent activity limited to what the role may see."""
    if user.role == "ADMIN":
        recent = reports.finished(db)[:6]
        recent_users = db.scalars(
            select(User).order_by(User.created_at.desc()).limit(5)
        ).all()
        overview = {
            "draft": count(db, Quiz, Quiz.status == "DRAFT"),
            "published": count(db, Quiz, Quiz.status == "PUBLISHED"),
            "archived": count(db, Quiz, Quiz.status == "ARCHIVED"),
            "students": count(db, User, User.role == "STUDENT"),
            "teachers": count(db, User, User.role == "TEACHER"),
            "admins": count(db, User, User.role == "ADMIN"),
        }
        return {
            "stats": {
                "users": count(db, User),
                "students": overview["students"],
                "teachers": overview["teachers"],
                "quizzes": count(db, Quiz),
                "questions": count(db, Question),
                "attempts": count(db, Attempt, Attempt.status != "IN_PROGRESS"),
            },
            "overview": overview,
            "recent_attempts": recent,
            "recent_users": [
                {
                    "id": u.id,
                    "full_name": u.full_name,
                    "email": u.email,
                    "role": u.role,
                    "is_active": u.is_active,
                }
                for u in recent_users
            ],
        }

    if user.role == "TEACHER":
        items = reports.finished(db, Quiz.owner_id == user.id)
        percents = [i["percent"] for i in items]
        avg = round(sum(percents) / len(percents)) if percents else 0
        quizzes = db.scalars(
            select(Quiz).where(Quiz.owner_id == user.id).order_by(Quiz.id.desc())
        ).all()
        performance = []
        for q in quizzes[:6]:
            q_items = [i["percent"] for i in items if i["quiz"] == q.title]
            performance.append(
                {
                    "id": q.id,
                    "title": q.title,
                    "attempts": len(q_items),
                    "average": round(sum(q_items) / len(q_items)) if q_items else 0,
                }
            )
        return {
            "stats": {
                "quizzes": len(quizzes),
                "questions": count(db, Question, Question.owner_id == user.id),
                "attempts": len(items),
                "average": avg,
            },
            "recent_attempts": items[:5],
            "performance": performance,
        }

    mine = reports.finished(db, Attempt.student_id == user.id)
    percents = [i["percent"] for i in mine]
    avg = round(sum(percents) / len(percents)) if percents else 0
    by_quiz: dict[int, list[Attempt]] = defaultdict(list)
    for a in db.scalars(select(Attempt).where(Attempt.student_id == user.id)).all():
        by_quiz[a.quiz_id].append(a)
    published = db.scalars(
        select(Quiz).where(Quiz.status == "PUBLISHED").order_by(Quiz.id.desc()).limit(4)
    ).all()
    return {
        "stats": {
            "available": count(db, Quiz, Quiz.status == "PUBLISHED"),
            "completed": len(mine),
            "average": avg,
        },
        "recent_attempts": mine[:5],
        "available_quizzes": [
            {
                "id": q.id,
                "title": q.title,
                "minutes": q.duration_seconds // 60,
                "questions": _quiz_question_count(db, q),
                **quiz_service.quiz_availability(q),
                **quiz_service.attempt_summary(q, by_quiz.get(q.id, [])),
            }
            for q in published
        ],
    }
