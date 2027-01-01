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
    User,
)
from app.services import notifications as notify_service


def utc(value):
    return value if value.tzinfo else value.replace(tzinfo=UTC)


def rows(db, model, *where):
    return db.scalars(select(model).where(*where).order_by(model.id)).all()


def quiz_availability(quiz: Quiz, now: datetime | None = None) -> dict:
    current = now or datetime.now(UTC)
    opens = utc(quiz.opens_at) if quiz.opens_at else None
    closes = utc(quiz.closes_at) if quiz.closes_at else None
    if quiz.status == "DRAFT":
        state = "DRAFT"
    elif quiz.status == "ARCHIVED":
        state = "ARCHIVED"
    elif opens and current < opens:
        state = "SCHEDULED"
    elif closes and current >= closes:
        state = "CLOSED"
    else:
        state = "AVAILABLE"
    return {
        "availability": state,
        "opens_at": opens.isoformat() if opens else None,
        "closes_at": closes.isoformat() if closes else None,
        "seconds_until_open": (
            max(0, int((opens - current).total_seconds()))
            if opens and current < opens
            else None
        ),
        "seconds_until_close": (
            max(0, int((closes - current).total_seconds()))
            if closes and current < closes
            else None
        ),
        "server_time": current.isoformat(),
    }


def attempt_summary(quiz: Quiz, attempts: list[Attempt]) -> dict:
    ordered = sorted(attempts, key=lambda a: (a.attempt_number, a.id))
    used = len(ordered)
    active = next((a for a in ordered if a.status == "IN_PROGRESS"), None)
    latest = active or (ordered[-1] if ordered else None)
    remaining = None if quiz.max_attempts is None else max(0, quiz.max_attempts - used)
    can_start_new = active is None and (
        quiz.max_attempts is None or used < quiz.max_attempts
    )
    return {
        "max_attempts": quiz.max_attempts,
        "attempts_used": used,
        "attempts_remaining": remaining,
        "can_start_new": can_start_new,
        "attempt_id": latest.id if latest else None,
        "attempt_status": latest.status if latest else None,
        "active_attempt_id": active.id if active else None,
    }


def own_attempt(db, attempt_id, user) -> Attempt:
    attempt = db.get(Attempt, attempt_id)
    if not attempt:
        raise HTTPException(404, "Attempt not found")
    if attempt.student_id != user.id:
        raise HTTPException(403, "Not your attempt")
    return attempt


def effective_expires_at(quiz: Quiz, attempt: Attempt) -> datetime:
    deadline = utc(attempt.expires_at)
    if quiz.late_policy == "HARD_CLOSE" and quiz.closes_at:
        deadline = min(deadline, utc(quiz.closes_at))
    return deadline


def is_late(db, attempt) -> bool:
    quiz = db.get(Quiz, attempt.quiz_id)
    deadline = effective_expires_at(quiz, attempt)
    return datetime.now(UTC) > deadline + timedelta(seconds=quiz.margin_seconds)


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
    quiz = db.get(Quiz, quiz_id)
    if not quiz or quiz.status != "PUBLISHED":
        raise HTTPException(404, "Quiz not found")

    existing = db.scalars(
        select(Attempt)
        .where(Attempt.quiz_id == quiz_id, Attempt.student_id == user.id)
        .order_by(Attempt.attempt_number.asc(), Attempt.id.asc())
    ).all()
    active = next((a for a in existing if a.status == "IN_PROGRESS"), None)
    if active:
        return active

    now = datetime.now(UTC)
    avail = quiz_availability(quiz, now)["availability"]
    if avail == "SCHEDULED":
        raise HTTPException(403, "This quiz is scheduled and has not opened yet")
    if avail == "CLOSED":
        raise HTTPException(
            403, "This quiz is closed and no longer accepts new attempts"
        )

    if quiz.max_attempts is not None and len(existing) >= quiz.max_attempts:
        raise HTTPException(
            409,
            f"You have reached the maximum number of attempts ({quiz.max_attempts}) "
            "for this quiz",
        )

    question_ids = _select_question_ids(db, quiz)
    next_number = max((a.attempt_number for a in existing), default=0) + 1
    expires_at = now + timedelta(seconds=quiz.duration_seconds)
    if quiz.late_policy == "HARD_CLOSE" and quiz.closes_at:
        expires_at = min(expires_at, utc(quiz.closes_at))

    attempt = Attempt(
        quiz_id=quiz_id,
        student_id=user.id,
        attempt_number=next_number,
        started_at=now,
        expires_at=expires_at,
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
    except IntegrityError:
        db.rollback()
        winner = db.scalar(
            select(Attempt).where(
                Attempt.quiz_id == quiz_id,
                Attempt.student_id == user.id,
                Attempt.attempt_number == next_number,
            )
        )
        if winner and winner.status == "IN_PROGRESS":
            return winner
        raise HTTPException(
            409,
            "Another attempt was started simultaneously. Please refresh and try again.",
        ) from None
    return attempt


def load(db, attempt):
    items = db.scalars(
        select(AttemptQuestion)
        .where(AttemptQuestion.attempt_id == attempt.id)
        .order_by(AttemptQuestion.position)
    ).all()
    ids = [item.question_id for item in items]
    if not ids:
        return items, {}, defaultdict(list)
    questions = {q.id: q for q in rows(db, Question, Question.id.in_(ids))}
    options = defaultdict(list)
    for option in rows(db, Option, Option.question_id.in_(ids)):
        options[option.question_id].append(option)
    return items, questions, options


def view(db, attempt) -> dict:
    """Never includes which option is correct or question explanations."""
    quiz = db.get(Quiz, attempt.quiz_id)
    items, questions, options = load(db, attempt)
    deadline = effective_expires_at(quiz, attempt)
    left = (deadline - datetime.now(UTC)).total_seconds()
    return {
        "title": quiz.title,
        "status": attempt.status,
        "remaining": max(0, int(left)),
        "attempt_number": attempt.attempt_number,
        "questions": [
            {
                "id": i.question_id,
                "question_type": questions[i.question_id].question_type,
                "text": questions[i.question_id].text,
                "selected": i.selected_option_id,
                "selected_ids": (
                    list(i.selected_option_ids)
                    if i.selected_option_ids is not None
                    else ([i.selected_option_id] if i.selected_option_id else [])
                ),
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
    if not item:
        raise HTTPException(422, "Invalid answer")
    question = db.get(Question, item.question_id)
    valid_ids = {o.id for o in rows(db, Option, Option.question_id == item.question_id)}
    if question.question_type == "MULTIPLE_SELECT":
        chosen = sorted(set(body.option_ids or []))
        if any(oid not in valid_ids for oid in chosen):
            raise HTTPException(422, "Invalid answer option")
        item.selected_option_id = None
        item.selected_option_ids = chosen if chosen else None
    else:
        chosen_id = body.option_id
        if chosen_id is None and body.option_ids:
            if len(set(body.option_ids)) != 1:
                raise HTTPException(
                    422, "Select exactly one option for this question type"
                )
            chosen_id = body.option_ids[0]
        if chosen_id is not None and chosen_id not in valid_ids:
            raise HTTPException(422, "Invalid answer")
        item.selected_option_id = chosen_id
        item.selected_option_ids = [chosen_id] if chosen_id is not None else None
    item.marked = body.marked
    db.commit()


def score_question(
    question: Question, opts: list[Option], item: AttemptQuestion, wrong_points: float
):
    texts = {o.id: o.text for o in opts}
    correct_ids = [o.id for o in opts if o.is_correct]
    correct_set = set(correct_ids)
    correct_labels = [texts[oid] for oid in correct_ids]

    if question.question_type == "MULTIPLE_SELECT":
        chosen_ids = sorted(set(item.selected_option_ids or []))
        chosen_set = set(chosen_ids)
        chosen_labels = [texts[oid] for oid in chosen_ids if oid in texts]
        if not chosen_set:
            outcome = "UNANSWERED"
            earned = 0.0
        elif chosen_set == correct_set:
            outcome = "CORRECT"
            earned = float(question.points)
        elif question.partial_credit and correct_set:
            net = len(chosen_set & correct_set) - len(chosen_set - correct_set)
            ratio = max(0.0, min(1.0, net / len(correct_set)))
            earned = round(ratio * question.points, 2)
            outcome = "PARTIAL" if earned > 0 else "INCORRECT"
        else:
            outcome = "INCORRECT"
            earned = -float(wrong_points)
        return {
            "outcome": outcome,
            "earned": round(earned, 2),
            "selected": ", ".join(chosen_labels) if chosen_labels else None,
            "selected_list": chosen_labels,
            "correct": ", ".join(correct_labels),
            "correct_list": correct_labels,
        }

    chosen_id = item.selected_option_id
    if chosen_id is None and item.selected_option_ids:
        chosen_id = item.selected_option_ids[0]
    if chosen_id is None:
        outcome = "UNANSWERED"
        earned = 0.0
    elif chosen_id in correct_set:
        outcome = "CORRECT"
        earned = float(question.points)
    else:
        outcome = "INCORRECT"
        earned = -float(wrong_points)
    chosen_label = texts.get(chosen_id)
    return {
        "outcome": outcome,
        "earned": round(earned, 2),
        "selected": chosen_label,
        "selected_list": [chosen_label] if chosen_label else [],
        "correct": ", ".join(correct_labels),
        "correct_list": correct_labels,
    }


def grade(db, attempt) -> dict:
    quiz = db.get(Quiz, attempt.quiz_id)
    items, questions, options = load(db, attempt)
    score = maximum = 0.0
    right = wrong = unanswered = partial = 0
    review = []
    for item in items:
        question = questions[item.question_id]
        maximum += question.points
        res = score_question(question, options[question.id], item, quiz.wrong_points)
        score += res["earned"]
        if res["outcome"] == "CORRECT":
            right += 1
        elif res["outcome"] == "PARTIAL":
            partial += 1
            wrong += 1
        elif res["outcome"] == "INCORRECT":
            wrong += 1
        else:
            unanswered += 1
        review.append(
            {
                "question_type": question.question_type,
                "text": question.text,
                "selected": res["selected"],
                "selected_list": res["selected_list"],
                "correct": res["correct"],
                "correct_list": res["correct_list"],
                "is_correct": res["outcome"] == "CORRECT",
                "is_partial": res["outcome"] == "PARTIAL",
                "outcome": res["outcome"],
                "points_earned": res["earned"],
                "max_points": question.points,
                "explanation": question.explanation,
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
        "partial": partial,
        "incorrect": wrong,
        "unanswered": unanswered,
        "attempt_number": attempt.attempt_number,
        "review": review,
    }


def submit(db, attempt):
    """Grades the saved answers. Saving stops at the deadline."""
    status = "EXPIRED" if is_late(db, attempt) else "SUBMITTED"
    graded = grade(db, attempt)
    result = db.execute(
        update(Attempt)
        .where(Attempt.id == attempt.id, Attempt.status == "IN_PROGRESS")
        .values(
            status=status,
            submitted_at=datetime.now(UTC),
            score=graded["score"],
        )
    )
    if result.rowcount == 0:
        db.commit()
        raise HTTPException(409, "Already submitted")
    student = db.get(User, attempt.student_id)
    if student:
        notify_service.create_notification(
            db,
            student,
            "SUBMISSION_CONFIRMED",
            f"Submission received: {graded['quiz_title']}",
            f'Your attempt #{attempt.attempt_number} for "{graded["quiz_title"]}" '
            "has been submitted.",
            link=f"/student/results/{attempt.id}",
            dedupe_key=f"submission:{attempt.id}",
        )
        notify_service.create_notification(
            db,
            student,
            "RESULT_PUBLISHED",
            f"Result ready: {graded['quiz_title']}",
            f'You scored {graded["score"]} pts ({graded["percent"]}%) on '
            f'"{graded["quiz_title"]}".',
            link=f"/student/results/{attempt.id}",
            dedupe_key=f"result:{attempt.id}",
        )
    db.commit()
