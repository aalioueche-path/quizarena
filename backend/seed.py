"""Creates one account per role. The password comes from SEED_PASSWORD."""

import os

from sqlalchemy import select

from app import core
from app.models import (
    Category,
    Option,
    PlatformSetting,
    Question,
    Quiz,
    QuizQuestion,
    User,
)

with core.SessionLocal() as db:
    if not db.scalar(select(PlatformSetting)):
        db.add(PlatformSetting())
        db.commit()
    password = core.hash_password(os.environ["SEED_PASSWORD"])
    for role in ("ADMIN", "TEACHER", "STUDENT"):
        email = f"{role.lower()}@quizarena.dz"
        if not db.scalar(select(User).where(User.email == email)):
            name = f"Demo {role.title()}"
            db.add(
                User(
                    full_name=name,
                    email=email,
                    password_hash=password,
                    role=role,
                    email_verified=True,
                )
            )
    db.commit()
    teacher = db.scalar(select(User).where(User.role == "TEACHER"))
    if not db.scalar(select(Quiz)):
        category = Category(owner_id=teacher.id, name="Web")
        quiz = Quiz(
            owner_id=teacher.id,
            title="Web basics",
            description="Three quick questions.",
            status="PUBLISHED",
            duration_seconds=120,
            margin_seconds=10,
            passing_percent=50,
            wrong_points=0.5,
        )
        db.add_all([category, quiz])
        db.flush()
        for line in (
            "Which code means Not Found?|404|200|301|500",
            "Which language styles a page?|CSS|SQL|HTML|Bash",
            "Which method reads data?|GET|POST|PUT|DELETE",
        ):
            text, *options = line.split("|")
            question = Question(
                owner_id=teacher.id,
                category_id=category.id,
                text=text,
                difficulty="EASY",
                points=2,
            )
            db.add(question)
            db.flush()
            db.add(QuizQuestion(quiz_id=quiz.id, question_id=question.id))
            db.add_all(
                Option(question_id=question.id, text=o, is_correct=i == 0)
                for i, o in enumerate(options)
            )
        db.commit()
print("Seed ready")
