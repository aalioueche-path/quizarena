from collections import defaultdict

from sqlalchemy import func, select

from app.models import Attempt, AttemptQuestion, Option, Question, Quiz, User
from app.services.quiz import score_question, utc


def finished(db, *where) -> list:
    """Finished attempts with their percentage, in one query."""
    totals = (
        select(AttemptQuestion.attempt_id, func.sum(Question.points).label("total"))
        .join(Question, Question.id == AttemptQuestion.question_id)
        .group_by(AttemptQuestion.attempt_id)
        .subquery()
    )
    query = (
        select(Attempt, Quiz.title, User.full_name, totals.c.total)
        .join(Quiz, Quiz.id == Attempt.quiz_id)
        .join(User, User.id == Attempt.student_id)
        .join(totals, totals.c.attempt_id == Attempt.id)
        .where(Attempt.status != "IN_PROGRESS", *where)
        .order_by(Attempt.submitted_at.desc())
    )
    return [
        {
            "id": a.id,
            "student_id": a.student_id,
            "student": name,
            "quiz": title,
            "attempt_number": a.attempt_number,
            "score": a.score,
            "percent": round(max(a.score, 0) / total * 100),
            "seconds": int((utc(a.submitted_at) - utc(a.started_at)).total_seconds()),
            "status": a.status,
            "date": utc(a.submitted_at).date().isoformat(),
        }
        for a, title, name, total in db.execute(query)
    ]


def analytics(db, *where) -> dict:
    items = finished(db, *where)
    percents = [item["percent"] for item in items]
    buckets = [0] * 5
    for percent in percents:
        buckets[min(percent // 20, 4)] += 1

    rows_data = db.execute(
        select(AttemptQuestion, Question, Quiz.wrong_points)
        .join(Attempt, Attempt.id == AttemptQuestion.attempt_id)
        .join(Quiz, Quiz.id == Attempt.quiz_id)
        .join(Question, Question.id == AttemptQuestion.question_id)
        .where(Attempt.status != "IN_PROGRESS", *where)
    ).all()
    q_ids = {q.id for _, q, _ in rows_data}
    opts_by_q: dict[int, list[Option]] = defaultdict(list)
    if q_ids:
        for opt in db.scalars(select(Option).where(Option.question_id.in_(q_ids))):
            opts_by_q[opt.question_id].append(opt)

    counts: dict[int, list] = {}
    for aq, question, wrong_points in rows_data:
        res = score_question(question, opts_by_q[question.id], aq, wrong_points)
        entry = counts.setdefault(question.id, [question.text, 0, 0])
        entry[1] += 1
        if res["outcome"] != "CORRECT":
            entry[2] += 1

    missed = [
        {"text": text, "miss_rate": round(bad / total * 100)}
        for text, total, bad in counts.values()
        if total > 0
    ]
    return {
        "attempts": len(items),
        "average": round(sum(percents) / len(percents)) if percents else 0,
        "lowest": min(percents, default=0),
        "highest": max(percents, default=0),
        "buckets": buckets,
        "missed": sorted(missed, key=lambda m: -m["miss_rate"])[:10],
    }
