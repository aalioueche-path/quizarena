import random
from collections import defaultdict
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError

from app.models import (
    Attempt,
    AttemptQuestion,
    Option,
    Question,
    Quiz,
    QuizQuestion,
    QuizRule,
)


def utc(value):
    return value if value.tzinfo else value.replace(tzinfo=UTC)


def rows(db, model, *where):
    return db.scalars(select(model).where(*where).order_by(model.id)).all()


def own_attempt(db, attempt_id, user) -> Attempt:
    attempt = db.get(Attempt, attempt_id)
    if not attempt:
        raise HTTPException(404, "Attempt not found")
    if attempt.student_id != user.id:
        raise HTTPException(403, "Not your attempt")
    return attempt


def is_late(db, attempt) -> bool:
    margin = db.get(Quiz, attempt.quiz_id).margin_seconds
    return datetime.now(UTC) > utc(attempt.expires_at) + timedelta(seconds=margin)


def _select_question_ids(db, quiz: Quiz) -> list[int]:
    if quiz.selection_mode == "RANDOM":
        rules = rows(db, QuizRule, QuizRule.quiz_id == quiz.id)
        chosen: list[int] = []
        for rule in rules:
            if rule.quota <= 0:
                continue
            pool = db.scalars(
                select(Question.id).where(
                    Question.owner_id == quiz.owner_id,
                    Question.difficulty == rule.difficulty,
                )
            ).all()
            if len(pool) < rule.quota:
                raise HTTPException(
                    409,
                    f"Not enough {rule.difficulty.lower()} questions available",
                )
            chosen.extend(random.sample(list(pool), rule.quota))
        if not chosen:
            raise HTTPException(409, "This quiz has no questions configured")
        random.shuffle(chosen)
        return chosen
    links = rows(db, QuizQuestion, QuizQuestion.quiz_id == quiz.id)
    if not links:
        raise HTTPException(409, "This quiz has no questions configured")
    ids = [link.question_id for link in links]
    return random.sample(ids, len(ids))


def start(db, quiz_id, user) -> Attempt:
    mine = select(Attempt).where(
        Attempt.quiz_id == quiz_id, Attempt.student_id == user.id
    )
    attempt = db.scalar(mine)
    if attempt:
        if attempt.status != "IN_PROGRESS":
            raise HTTPException(409, "You already took this quiz")
        return attempt
    quiz = db.get(Quiz, quiz_id)
    if not quiz or quiz.status != "PUBLISHED":
        raise HTTPException(404, "Quiz not found")
    question_ids = _select_question_ids(db, quiz)
    now = datetime.now(UTC)
    attempt = Attempt(
        quiz_id=quiz_id,
        student_id=user.id,
        started_at=now,
        expires_at=now + timedelta(seconds=quiz.duration_seconds),
    )
    try:
        db.add(attempt)
        db.flush()
        for position, question_id in enumerate(question_ids):
            db.add(
                AttemptQuestion(
                    attempt_id=attempt.id,
                    question_id=question_id,
                    position=position,
                )
            )
        db.commit()
    except IntegrityError:  # a parallel start won
        db.rollback()
        return db.scalar(mine)
    return attempt


def load(db, attempt):
    items = db.scalars(
        select(AttemptQuestion)
        .where(AttemptQuestion.attempt_id == attempt.id)
        .order_by(AttemptQuestion.position)
    ).all()
    ids = [item.question_id for item in items]
    questions = {q.id: q for q in rows(db, Question, Question.id.in_(ids))}
    options = defaultdict(list)
    for option in rows(db, Option, Option.question_id.in_(ids)):
        options[option.question_id].append(option)
    return items, questions, options


def view(db, attempt) -> dict:
    """Never includes which option is correct."""
    items, questions, options = load(db, attempt)
    left = (utc(attempt.expires_at) - datetime.now(UTC)).total_seconds()
    return {
        "title": db.get(Quiz, attempt.quiz_id).title,
        "status": attempt.status,
        "remaining": max(0, int(left)),
        "questions": [
            {
                "id": i.question_id,
                "text": questions[i.question_id].text,
                "selected": i.selected_option_id,
                "marked": i.marked,
                "options": [
                    {"id": o.id, "text": o.text} for o in options[i.question_id]
                ],
            }
            for i in items
        ],
    }


def save(db, attempt, body):
    if attempt.status != "IN_PROGRESS" or is_late(db, attempt):
        raise HTTPException(409, "This attempt is closed")
    item = db.scalar(
        select(AttemptQuestion).where(
            AttemptQuestion.attempt_id == attempt.id,
            AttemptQuestion.question_id == body.question_id,
        )
    )
    option = db.get(Option, body.option_id) if body.option_id else None
    if not item or (
        body.option_id and getattr(option, "question_id", 0) != item.question_id
    ):
        raise HTTPException(422, "Invalid answer")
    item.selected_option_id = body.option_id
    item.marked = body.marked
    db.commit()


def grade(db, attempt) -> dict:
    quiz = db.get(Quiz, attempt.quiz_id)
    items, questions, options = load(db, attempt)
    score = maximum = right = wrong = 0
    review = []
    for item in items:
        question = questions[item.question_id]
        texts = {o.id: o.text for o in options[question.id]}
        correct = next(o.id for o in options[question.id] if o.is_correct)
        maximum += question.points
        if item.selected_option_id == correct:
            right += 1
            score += question.points
        elif item.selected_option_id:
            wrong += 1
            score -= quiz.wrong_points
        review.append(
            {
                "text": question.text,
                "selected": texts.get(item.selected_option_id),
                "correct": texts[correct],
            }
        )
    percent = round(max(score, 0) / maximum * 100) if maximum else 0
    return {
        "quiz_id": quiz.id,
        "quiz_title": quiz.title,
        "passing_percent": quiz.passing_percent,
        "show_corrections": quiz.show_corrections,
        "score": round(score, 2),
        "percent": percent,
        "passed": percent >= quiz.passing_percent,
        "correct": right,
        "incorrect": wrong,
        "unanswered": len(items) - right - wrong,
        "review": review,
    }


def submit(db, attempt):
    """Grades the saved answers. Saving stops at the deadline."""
    status = "EXPIRED" if is_late(db, attempt) else "SUBMITTED"
    result = db.execute(
        update(Attempt)
        .where(Attempt.id == attempt.id, Attempt.status == "IN_PROGRESS")
        .values(
            status=status,
            submitted_at=datetime.now(UTC),
            score=grade(db, attempt)["score"],
        )
    )
    db.commit()
    if result.rowcount == 0:
        raise HTTPException(409, "Already submitted")
