from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from app import core
from app.api.deps import current_user
from app.models import (
    Attempt,
    AttemptQuestion,
    Category,
    Option,
    Question,
    Quiz,
    QuizQuestion,
    QuizRule,
    User,
)
from app.schemas import AnswerIn, CategoryIn, QuestionIn, QuizIn, StatusIn
from app.services import notifications as notify_service
from app.services import quiz as service
from app.services import settings as settings_service
from app.services.quiz import rows

router = APIRouter(prefix="/api")
DIFFICULTIES = ("EASY", "MEDIUM", "HARD")


def role(name):
    def check(user=Depends(current_user)):
        if user.role != name:
            raise HTTPException(403, "Forbidden")
        return user

    return check


teacher, student, admin = role("TEACHER"), role("STUDENT"), role("ADMIN")


def owned(db, model, item_id, user):
    item = db.get(model, item_id)
    if not item:
        raise HTTPException(404, "Not found")
    if item.owner_id != user.id:
        raise HTTPException(403, "Forbidden")
    return item


def _question_count(db, quiz: Quiz) -> int:
    if quiz.selection_mode == "RANDOM":
        return (
            db.scalar(
                select(func.sum(QuizRule.quota)).where(QuizRule.quiz_id == quiz.id)
            )
            or 0
        )
    return (
        db.scalar(
            select(func.count())
            .select_from(QuizQuestion)
            .where(QuizQuestion.quiz_id == quiz.id)
        )
        or 0
    )


def _attempt_count(db, quiz_id: int) -> int:
    return (
        db.scalar(
            select(func.count()).select_from(Attempt).where(Attempt.quiz_id == quiz_id)
        )
        or 0
    )


def _validate_quiz_body(db, body: QuizIn, user: User) -> tuple[set[int], dict]:
    if body.selection_mode == "RANDOM":
        cleaned = {d: max(0, int(body.rules.get(d, 0))) for d in DIFFICULTIES}
        total = sum(cleaned.values())
        if body.publish and total == 0:
            raise HTTPException(422, "Set at least one question quota to publish")
        for difficulty, quota in cleaned.items():
            if quota <= 0:
                continue
            available = (
                db.scalar(
                    select(func.count())
                    .select_from(Question)
                    .where(
                        Question.owner_id == user.id,
                        Question.difficulty == difficulty,
                    )
                )
                or 0
            )
            if available < quota:
                raise HTTPException(
                    422,
                    f"Only {available} {difficulty.lower()} question(s) in your bank "
                    f"(requested {quota})",
                )
        return set(), cleaned
    ids = set(body.question_ids)
    if not ids:
        raise HTTPException(422, "Select at least one question")
    for item_id in ids:
        owned(db, Question, item_id, user)
    return ids, {}


def _quiz_meta(db, quiz: Quiz) -> dict:
    owner = db.get(User, quiz.owner_id)
    if quiz.selection_mode == "RANDOM":
        rules = rows(db, QuizRule, QuizRule.quiz_id == quiz.id)
        diffs = {r.difficulty for r in rules if r.quota > 0}
        categories: list[str] = []
    else:
        query = (
            select(Question.difficulty, Category.name)
            .join(QuizQuestion, QuizQuestion.question_id == Question.id)
            .join(Category, Category.id == Question.category_id)
            .where(QuizQuestion.quiz_id == quiz.id)
        )
        pairs = db.execute(query).all()
        diffs = {d for d, _ in pairs}
        categories = sorted({c for _, c in pairs})
    if not diffs:
        difficulty = "MIXED"
    elif len(diffs) == 1:
        difficulty = next(iter(diffs))
    else:
        difficulty = "MIXED"
    return {
        "teacher": owner.full_name if owner else "Unknown",
        "categories": categories,
        "difficulty": difficulty,
    }


@router.get("/teacher/defaults")
def teacher_defaults(user=Depends(teacher), db=Depends(core.get_db)):
    cfg = settings_service.get_settings(db)
    return {
        "duration_minutes": cfg.default_duration_minutes,
        "passing_percent": cfg.default_passing_percent,
        "wrong_points": cfg.default_wrong_points,
        "margin_seconds": cfg.default_margin_seconds,
        "show_corrections": cfg.default_show_corrections,
    }


@router.get("/teacher/categories")
def categories(user=Depends(teacher), db=Depends(core.get_db)):
    counts = dict(
        db.execute(
            select(Question.category_id, func.count())
            .where(Question.owner_id == user.id)
            .group_by(Question.category_id)
        ).all()
    )
    mine = rows(db, Category, Category.owner_id == user.id)
    return [
        {"id": c.id, "name": c.name, "question_count": counts.get(c.id, 0)}
        for c in mine
    ]


@router.post("/teacher/categories", status_code=201)
def add_category(body: CategoryIn, user=Depends(teacher), db=Depends(core.get_db)):
    category = Category(owner_id=user.id, name=body.name.strip())
    db.add(category)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Category already exists") from None
    return {"id": category.id, "name": category.name, "question_count": 0}


@router.put("/teacher/categories/{item_id}")
def update_category(
    item_id: int,
    body: CategoryIn,
    user=Depends(teacher),
    db=Depends(core.get_db),
):
    category = owned(db, Category, item_id, user)
    category.name = body.name.strip()
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Category already exists") from None
    return {"id": category.id, "name": category.name}


@router.delete("/teacher/categories/{item_id}", status_code=204)
def delete_category(item_id: int, user=Depends(teacher), db=Depends(core.get_db)):
    category = owned(db, Category, item_id, user)
    if rows(db, Question, Question.category_id == item_id):
        raise HTTPException(409, "This category still has questions")
    db.delete(category)
    db.commit()


@router.get("/teacher/questions")
def questions(
    category_id: int | None = None,
    difficulty: str | None = None,
    question_type: str | None = None,
    search: str | None = None,
    user=Depends(teacher),
    db=Depends(core.get_db),
):
    query = (
        select(Question, Category.name)
        .join(Category, Category.id == Question.category_id)
        .where(Question.owner_id == user.id)
        .order_by(Question.id.desc())
    )
    if category_id:
        query = query.where(Question.category_id == category_id)
    if difficulty:
        query = query.where(Question.difficulty == difficulty.upper())
    if question_type:
        query = query.where(Question.question_type == question_type.upper())
    if search:
        query = query.where(Question.text.ilike(f"%{search.strip()}%"))
    opt_counts = dict(
        db.execute(
            select(Option.question_id, func.count())
            .join(Question, Question.id == Option.question_id)
            .where(Question.owner_id == user.id)
            .group_by(Option.question_id)
        ).all()
    )
    return [
        {
            "id": q.id,
            "text": q.text,
            "question_type": q.question_type,
            "difficulty": q.difficulty,
            "points": q.points,
            "category_id": q.category_id,
            "category": name,
            "option_count": opt_counts.get(q.id, 0),
            "has_explanation": bool(q.explanation),
        }
        for q, name in db.execute(query)
    ]


@router.get("/teacher/questions/{item_id}")
def get_question(item_id: int, user=Depends(teacher), db=Depends(core.get_db)):
    question = owned(db, Question, item_id, user)
    options = rows(db, Option, Option.question_id == question.id)
    correct_indices = [i for i, o in enumerate(options) if o.is_correct]
    return {
        "id": question.id,
        "category_id": question.category_id,
        "text": question.text,
        "question_type": question.question_type,
        "explanation": question.explanation or "",
        "partial_credit": question.partial_credit,
        "difficulty": question.difficulty,
        "points": question.points,
        "options": [o.text for o in options],
        "correct": correct_indices[0] if correct_indices else 0,
        "correct_indices": correct_indices,
    }


@router.post("/teacher/questions", status_code=201)
def add_question(body: QuestionIn, user=Depends(teacher), db=Depends(core.get_db)):
    owned(db, Category, body.category_id, user)
    data = body.model_dump(exclude={"options", "correct", "correct_indices"})
    question = Question(owner_id=user.id, **data)
    db.add(question)
    db.flush()
    correct_set = set(body.correct_indices or [])
    for i, text in enumerate(body.options):
        db.add(Option(question_id=question.id, text=text, is_correct=i in correct_set))
    db.commit()
    return {"id": question.id}


@router.put("/teacher/questions/{item_id}")
def update_question(
    item_id: int,
    body: QuestionIn,
    user=Depends(teacher),
    db=Depends(core.get_db),
):
    question = owned(db, Question, item_id, user)
    owned(db, Category, body.category_id, user)
    existing_options = rows(db, Option, Option.question_id == question.id)
    correct_set = set(body.correct_indices or [])
    if len(existing_options) == len(body.options):
        for i, option in enumerate(existing_options):
            option.text = body.options[i]
            option.is_correct = i in correct_set
    else:
        if rows(db, AttemptQuestion, AttemptQuestion.question_id == item_id):
            raise HTTPException(
                409,
                "Cannot change the number of options on a question "
                "already used in student attempts",
            )
        for option in existing_options:
            db.delete(option)
        db.flush()
        for i, text in enumerate(body.options):
            db.add(
                Option(question_id=question.id, text=text, is_correct=i in correct_set)
            )
    question.category_id = body.category_id
    question.text = body.text
    question.question_type = body.question_type
    question.explanation = body.explanation
    question.partial_credit = body.partial_credit
    question.difficulty = body.difficulty
    question.points = body.points
    db.commit()
    return {"id": question.id}


@router.delete("/teacher/questions/{item_id}", status_code=204)
def delete_question(item_id: int, user=Depends(teacher), db=Depends(core.get_db)):
    question = owned(db, Question, item_id, user)
    if rows(db, QuizQuestion, QuizQuestion.question_id == item_id) or rows(
        db, AttemptQuestion, AttemptQuestion.question_id == item_id
    ):
        raise HTTPException(409, "A quiz uses this question")
    for option in rows(db, Option, Option.question_id == item_id):
        db.delete(option)
    db.flush()
    db.delete(question)
    db.commit()


@router.get("/teacher/quizzes")
def my_quizzes(user=Depends(teacher), db=Depends(core.get_db)):
    return [
        {
            "id": q.id,
            "title": q.title,
            "description": q.description,
            "status": q.status,
            "duration_minutes": q.duration_seconds // 60,
            "passing_percent": q.passing_percent,
            "wrong_points": q.wrong_points,
            "selection_mode": q.selection_mode,
            "show_corrections": q.show_corrections,
            "late_policy": q.late_policy,
            "max_attempts": q.max_attempts,
            "questions": _question_count(db, q),
            "attempts": _attempt_count(db, q.id),
            **service.quiz_availability(q),
        }
        for q in rows(db, Quiz, Quiz.owner_id == user.id)
    ]


@router.get("/teacher/quizzes/{item_id}")
def get_quiz(item_id: int, user=Depends(teacher), db=Depends(core.get_db)):
    quiz = owned(db, Quiz, item_id, user)
    links = rows(db, QuizQuestion, QuizQuestion.quiz_id == quiz.id)
    rules = rows(db, QuizRule, QuizRule.quiz_id == quiz.id)
    return {
        "id": quiz.id,
        "title": quiz.title,
        "description": quiz.description,
        "status": quiz.status,
        "duration_minutes": quiz.duration_seconds // 60,
        "margin_seconds": quiz.margin_seconds,
        "passing_percent": quiz.passing_percent,
        "wrong_points": quiz.wrong_points,
        "selection_mode": quiz.selection_mode,
        "show_corrections": quiz.show_corrections,
        "late_policy": quiz.late_policy,
        "max_attempts": quiz.max_attempts,
        "question_ids": [link.question_id for link in links],
        "rules": {r.difficulty: r.quota for r in rules},
        "attempts": _attempt_count(db, quiz.id),
        **service.quiz_availability(quiz),
    }


@router.post("/teacher/quizzes", status_code=201)
def add_quiz(body: QuizIn, user=Depends(teacher), db=Depends(core.get_db)):
    ids, rules = _validate_quiz_body(db, body, user)
    quiz = Quiz(
        owner_id=user.id,
        title=body.title.strip(),
        description=body.description.strip(),
        status="PUBLISHED" if body.publish else "DRAFT",
        selection_mode=body.selection_mode,
        show_corrections=body.show_corrections,
        duration_seconds=body.duration_minutes * 60,
        margin_seconds=body.margin_seconds,
        passing_percent=body.passing_percent,
        wrong_points=body.wrong_points,
        opens_at=body.opens_at,
        closes_at=body.closes_at,
        late_policy=body.late_policy,
        max_attempts=body.max_attempts,
    )
    db.add(quiz)
    db.flush()
    if body.selection_mode == "RANDOM":
        db.add_all(
            QuizRule(quiz_id=quiz.id, difficulty=d, quota=q)
            for d, q in rules.items()
            if q > 0
        )
    else:
        db.add_all(QuizQuestion(quiz_id=quiz.id, question_id=i) for i in ids)
    if quiz.status == "PUBLISHED":
        notify_service.notify_quiz_publication(db, quiz)
    db.commit()
    return {"id": quiz.id, **service.quiz_availability(quiz)}


@router.put("/teacher/quizzes/{item_id}")
def update_quiz(
    item_id: int,
    body: QuizIn,
    user=Depends(teacher),
    db=Depends(core.get_db),
):
    quiz = owned(db, Quiz, item_id, user)
    was_published = quiz.status == "PUBLISHED"
    prev_opens = quiz.opens_at
    has_attempts = _attempt_count(db, quiz.id) > 0
    ids, rules = _validate_quiz_body(db, body, user)
    quiz.title = body.title.strip()
    quiz.description = body.description.strip()
    quiz.duration_seconds = body.duration_minutes * 60
    quiz.margin_seconds = body.margin_seconds
    quiz.passing_percent = body.passing_percent
    quiz.wrong_points = body.wrong_points
    quiz.show_corrections = body.show_corrections
    quiz.opens_at = body.opens_at
    quiz.closes_at = body.closes_at
    quiz.late_policy = body.late_policy
    quiz.max_attempts = body.max_attempts
    if body.publish:
        quiz.status = "PUBLISHED"
    if not has_attempts:
        quiz.selection_mode = body.selection_mode
        for old_link in rows(db, QuizQuestion, QuizQuestion.quiz_id == quiz.id):
            db.delete(old_link)
        for old_rule in rows(db, QuizRule, QuizRule.quiz_id == quiz.id):
            db.delete(old_rule)
        db.flush()
        if body.selection_mode == "RANDOM":
            db.add_all(
                QuizRule(quiz_id=quiz.id, difficulty=d, quota=q)
                for d, q in rules.items()
                if q > 0
            )
        else:
            db.add_all(QuizQuestion(quiz_id=quiz.id, question_id=i) for i in ids)
    if quiz.status == "PUBLISHED" and (
        not was_published or quiz.opens_at != prev_opens
    ):
        notify_service.notify_quiz_publication(db, quiz)
    db.commit()
    return {"id": quiz.id, **service.quiz_availability(quiz)}


@router.post("/teacher/quizzes/{item_id}/duplicate", status_code=201)
def duplicate_quiz(item_id: int, user=Depends(teacher), db=Depends(core.get_db)):
    source = owned(db, Quiz, item_id, user)
    copy = Quiz(
        owner_id=user.id,
        title=f"{source.title} (Copy)",
        description=source.description,
        status="DRAFT",
        selection_mode=source.selection_mode,
        show_corrections=source.show_corrections,
        duration_seconds=source.duration_seconds,
        margin_seconds=source.margin_seconds,
        passing_percent=source.passing_percent,
        wrong_points=source.wrong_points,
        opens_at=source.opens_at,
        closes_at=source.closes_at,
        late_policy=source.late_policy,
        max_attempts=source.max_attempts,
    )
    db.add(copy)
    db.flush()
    for link in rows(db, QuizQuestion, QuizQuestion.quiz_id == source.id):
        db.add(QuizQuestion(quiz_id=copy.id, question_id=link.question_id))
    for rule in rows(db, QuizRule, QuizRule.quiz_id == source.id):
        db.add(QuizRule(quiz_id=copy.id, difficulty=rule.difficulty, quota=rule.quota))
    db.commit()
    return {"id": copy.id}


@router.put("/teacher/quizzes/{item_id}/status", status_code=204)
def set_status(
    item_id: int, body: StatusIn, user=Depends(teacher), db=Depends(core.get_db)
):
    quiz = owned(db, Quiz, item_id, user)
    was_published = quiz.status == "PUBLISHED"
    if body.status == "PUBLISHED" and _question_count(db, quiz) == 0:
        raise HTTPException(422, "Cannot publish a quiz with no questions")
    quiz.status = body.status
    if body.status == "PUBLISHED" and not was_published:
        notify_service.notify_quiz_publication(db, quiz)
    db.commit()


@router.delete("/teacher/quizzes/{item_id}", status_code=204)
def delete_quiz(item_id: int, user=Depends(teacher), db=Depends(core.get_db)):
    quiz = owned(db, Quiz, item_id, user)
    if _attempt_count(db, quiz.id) > 0:
        raise HTTPException(409, "Cannot delete a quiz that has student attempts")
    for link in rows(db, QuizQuestion, QuizQuestion.quiz_id == quiz.id):
        db.delete(link)
    for rule in rows(db, QuizRule, QuizRule.quiz_id == quiz.id):
        db.delete(rule)
    db.flush()
    db.delete(quiz)
    db.commit()


@router.get("/student/quizzes")
def available(user=Depends(student), db=Depends(core.get_db)):
    by_quiz: dict[int, list[Attempt]] = defaultdict(list)
    for a in rows(db, Attempt, Attempt.student_id == user.id):
        by_quiz[a.quiz_id].append(a)
    result = []
    for q in rows(db, Quiz, Quiz.status == "PUBLISHED"):
        meta = _quiz_meta(db, q)
        avail = service.quiz_availability(q)
        summary = service.attempt_summary(q, by_quiz.get(q.id, []))
        result.append(
            {
                "id": q.id,
                "title": q.title,
                "description": q.description,
                "minutes": q.duration_seconds // 60,
                "questions": _question_count(db, q),
                "passing_percent": q.passing_percent,
                "wrong_points": q.wrong_points,
                "show_corrections": q.show_corrections,
                "late_policy": q.late_policy,
                **avail,
                **summary,
                **meta,
            }
        )
    return result


@router.get("/student/quizzes/{quiz_id}")
def quiz_instructions(quiz_id: int, user=Depends(student), db=Depends(core.get_db)):
    quiz = db.get(Quiz, quiz_id)
    if not quiz or quiz.status != "PUBLISHED":
        raise HTTPException(404, "Quiz not found")
    attempts = db.scalars(
        select(Attempt)
        .where(Attempt.quiz_id == quiz_id, Attempt.student_id == user.id)
        .order_by(Attempt.attempt_number.asc(), Attempt.id.asc())
    ).all()
    meta = _quiz_meta(db, quiz)
    avail = service.quiz_availability(quiz)
    summary = service.attempt_summary(quiz, list(attempts))
    return {
        "id": quiz.id,
        "title": quiz.title,
        "description": quiz.description,
        "minutes": quiz.duration_seconds // 60,
        "margin_seconds": quiz.margin_seconds,
        "questions": _question_count(db, quiz),
        "passing_percent": quiz.passing_percent,
        "wrong_points": quiz.wrong_points,
        "show_corrections": quiz.show_corrections,
        "selection_mode": quiz.selection_mode,
        "late_policy": quiz.late_policy,
        "attempt_history": [
            {
                "id": a.id,
                "attempt_number": a.attempt_number,
                "status": a.status,
                "score": a.score,
                "submitted_at": (
                    service.utc(a.submitted_at).isoformat() if a.submitted_at else None
                ),
            }
            for a in attempts
            if a.status != "IN_PROGRESS"
        ],
        **avail,
        **summary,
        **meta,
    }


@router.post("/student/quizzes/{quiz_id}/start")
def start(quiz_id: int, user=Depends(student), db=Depends(core.get_db)):
    return {"id": service.start(db, quiz_id, user).id}


@router.get("/student/attempts/{attempt_id}")
def attempt(attempt_id: int, user=Depends(student), db=Depends(core.get_db)):
    return service.view(db, service.own_attempt(db, attempt_id, user))


@router.put("/student/attempts/{attempt_id}/answers", status_code=204)
def answer(
    attempt_id: int,
    body: AnswerIn,
    user=Depends(student),
    db=Depends(core.get_db),
):
    service.save(db, service.own_attempt(db, attempt_id, user), body)


@router.post("/student/attempts/{attempt_id}/submit", status_code=204)
def submit(attempt_id: int, user=Depends(student), db=Depends(core.get_db)):
    service.submit(db, service.own_attempt(db, attempt_id, user))


@router.get("/student/attempts/{attempt_id}/result")
def result(attempt_id: int, user=Depends(student), db=Depends(core.get_db)):
    item = service.own_attempt(db, attempt_id, user)
    if item.status == "IN_PROGRESS":
        raise HTTPException(409, "Submit the quiz first")
    taken = service.utc(item.submitted_at) - service.utc(item.started_at)
    data = service.grade(db, item)
    if not data["show_corrections"]:
        data["review"] = []
    return data | {"status": item.status, "seconds": int(taken.total_seconds())}
