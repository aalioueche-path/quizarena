from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from test_quiz import client, login

from app import core
from app.models import Attempt, Notification, User
from app.services import notifications as notify_service


def _reset_db():
    core.Base.metadata.drop_all(core.engine)
    core.Base.metadata.create_all(core.engine)


def test_question_types_explanations_and_grading():
    _reset_db()
    teacher = login("TEACHER")
    student = login("STUDENT")
    cat_id = client.post(
        "/api/teacher/categories", json={"name": "CS"}, headers=teacher
    ).json()["id"]

    # Validation: multi-select needs >=2 correct; true/false needs exactly 2 options
    assert (
        client.post(
            "/api/teacher/questions",
            json={
                "category_id": cat_id,
                "text": "Invalid multi",
                "question_type": "MULTIPLE_SELECT",
                "difficulty": "EASY",
                "points": 2,
                "options": ["A", "B", "C"],
                "correct_indices": [0],
            },
            headers=teacher,
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/teacher/questions",
            json={
                "category_id": cat_id,
                "text": "Invalid TF",
                "question_type": "TRUE_FALSE",
                "difficulty": "EASY",
                "points": 1,
                "options": ["True", "False", "Maybe"],
                "correct_indices": [0],
            },
            headers=teacher,
        ).status_code
        == 422
    )

    # Single-choice with 2 options (not forced to 4) + explanation
    q_single = client.post(
        "/api/teacher/questions",
        json={
            "category_id": cat_id,
            "text": "Is Python compiled or interpreted primarily?",
            "question_type": "SINGLE_CHOICE",
            "explanation": "CPython compiles to bytecode and interprets it.",
            "difficulty": "EASY",
            "points": 2,
            "options": ["Compiled to native only", "Bytecode interpreted"],
            "correct_indices": [1],
        },
        headers=teacher,
    )
    assert q_single.status_code == 201
    q_single_id = q_single.json()["id"]

    # True / False question
    q_tf = client.post(
        "/api/teacher/questions",
        json={
            "category_id": cat_id,
            "text": "HTTP is stateless.",
            "question_type": "TRUE_FALSE",
            "explanation": "Each HTTP request is independent.",
            "difficulty": "EASY",
            "points": 2,
            "options": ["True", "False"],
            "correct_indices": [0],
        },
        headers=teacher,
    )
    assert q_tf.status_code == 201
    q_tf_id = q_tf.json()["id"]

    # Multiple-select question with partial credit enabled (5 options)
    q_multi_partial = client.post(
        "/api/teacher/questions",
        json={
            "category_id": cat_id,
            "text": "Select prime numbers.",
            "question_type": "MULTIPLE_SELECT",
            "partial_credit": True,
            "explanation": "2 and 3 are prime; 4, 6, 9 are composite.",
            "difficulty": "MEDIUM",
            "points": 4,
            "options": ["2", "3", "4", "6", "9"],
            "correct_indices": [0, 1],
        },
        headers=teacher,
    )
    assert q_multi_partial.status_code == 201
    q_multi_partial_id = q_multi_partial.json()["id"]

    # Multiple-select question with exact match only
    q_multi_exact = client.post(
        "/api/teacher/questions",
        json={
            "category_id": cat_id,
            "text": "Select HTTP safe methods.",
            "question_type": "MULTIPLE_SELECT",
            "partial_credit": False,
            "explanation": "GET and HEAD do not modify server state.",
            "difficulty": "HARD",
            "points": 4,
            "options": ["GET", "HEAD", "POST", "DELETE"],
            "correct_indices": [0, 1],
        },
        headers=teacher,
    )
    assert q_multi_exact.status_code == 201
    q_multi_exact_id = q_multi_exact.json()["id"]

    # Edit single-choice to 6 options before it is used in attempts
    upd = client.put(
        f"/api/teacher/questions/{q_single_id}",
        json={
            "category_id": cat_id,
            "text": "Pick the HTTP OK code.",
            "question_type": "SINGLE_CHOICE",
            "explanation": "200 means OK.",
            "difficulty": "EASY",
            "points": 2,
            "options": ["100", "200", "201", "301", "404", "500"],
            "correct_indices": [1],
        },
        headers=teacher,
    )
    assert upd.status_code == 200

    quiz_id = client.post(
        "/api/teacher/quizzes",
        json={
            "title": "Mixed Types Quiz",
            "duration_minutes": 10,
            "show_corrections": True,
            "question_ids": [
                q_single_id,
                q_tf_id,
                q_multi_partial_id,
                q_multi_exact_id,
            ],
            "publish": True,
        },
        headers=teacher,
    ).json()["id"]

    attempt_id = client.post(
        f"/api/student/quizzes/{quiz_id}/start", headers=student
    ).json()["id"]
    view = client.get(f"/api/student/attempts/{attempt_id}", headers=student).json()
    # Answers and explanations must never leak before submission
    assert "explanation" not in str(view).lower()
    assert "is_correct" not in str(view).lower()

    by_id = {q["id"]: q for q in view["questions"]}
    # Answer single-choice correctly ("200")
    opt_200 = next(o["id"] for o in by_id[q_single_id]["options"] if o["text"] == "200")
    assert (
        client.put(
            f"/api/student/attempts/{attempt_id}/answers",
            json={"question_id": q_single_id, "option_id": opt_200},
            headers=student,
        ).status_code
        == 204
    )
    # Answer T/F correctly ("True")
    opt_true = next(o["id"] for o in by_id[q_tf_id]["options"] if o["text"] == "True")
    assert (
        client.put(
            f"/api/student/attempts/{attempt_id}/answers",
            json={"question_id": q_tf_id, "option_id": opt_true},
            headers=student,
        ).status_code
        == 204
    )
    # Partial credit: pick only "2" out of {"2","3"} -> 50% of 4 = 2.0 pts
    opt_2 = next(
        o["id"] for o in by_id[q_multi_partial_id]["options"] if o["text"] == "2"
    )
    assert (
        client.put(
            f"/api/student/attempts/{attempt_id}/answers",
            json={"question_id": q_multi_partial_id, "option_ids": [opt_2]},
            headers=student,
        ).status_code
        == 204
    )
    # Exact match: pick only "GET" out of {"GET","HEAD"} -> 0 pts
    opt_get = next(
        o["id"] for o in by_id[q_multi_exact_id]["options"] if o["text"] == "GET"
    )
    assert (
        client.put(
            f"/api/student/attempts/{attempt_id}/answers",
            json={"question_id": q_multi_exact_id, "option_ids": [opt_get]},
            headers=student,
        ).status_code
        == 204
    )

    assert (
        client.post(
            f"/api/student/attempts/{attempt_id}/submit", headers=student
        ).status_code
        == 204
    )
    result = client.get(
        f"/api/student/attempts/{attempt_id}/result", headers=student
    ).json()
    assert result["score"] == 6.0
    assert result["correct"] == 2
    assert result["partial"] == 1
    assert any(r["explanation"] == "200 means OK." for r in result["review"])

    # Analytics works cleanly with mixed/multi-select questions
    analytics = client.get(
        f"/api/teacher/analytics?quiz_id={quiz_id}", headers=teacher
    ).json()
    assert analytics["attempts"] == 1
    assert len(analytics["missed"]) == 4

    # Hidden corrections hide explanations too
    client.put(
        f"/api/teacher/quizzes/{quiz_id}",
        json={
            "title": "Mixed Types Quiz",
            "duration_minutes": 10,
            "show_corrections": False,
            "question_ids": [
                q_single_id,
                q_tf_id,
                q_multi_partial_id,
                q_multi_exact_id,
            ],
            "publish": True,
        },
        headers=teacher,
    )
    hidden = client.get(
        f"/api/student/attempts/{attempt_id}/result", headers=student
    ).json()
    assert hidden["review"] == []


def test_scheduling_and_attempt_limits():
    _reset_db()
    teacher = login("TEACHER")
    student = login("STUDENT")
    cat_id = client.post(
        "/api/teacher/categories", json={"name": "Math"}, headers=teacher
    ).json()["id"]
    q_id = client.post(
        "/api/teacher/questions",
        json={
            "category_id": cat_id,
            "text": "1+1?",
            "difficulty": "EASY",
            "points": 1,
            "options": ["2", "3"],
            "correct_indices": [0],
        },
        headers=teacher,
    ).json()["id"]

    now = datetime.now(UTC)
    # Invalid schedule: closes before opens
    assert (
        client.post(
            "/api/teacher/quizzes",
            json={
                "title": "Bad Schedule",
                "duration_minutes": 5,
                "question_ids": [q_id],
                "opens_at": (now + timedelta(hours=2)).isoformat(),
                "closes_at": (now + timedelta(hours=1)).isoformat(),
                "publish": True,
            },
            headers=teacher,
        ).status_code
        == 422
    )

    # Scheduled future quiz cannot be started via API
    future_id = client.post(
        "/api/teacher/quizzes",
        json={
            "title": "Future Quiz",
            "duration_minutes": 5,
            "question_ids": [q_id],
            "opens_at": (now + timedelta(hours=2)).isoformat(),
            "closes_at": (now + timedelta(hours=4)).isoformat(),
            "publish": True,
        },
        headers=teacher,
    ).json()["id"]
    instr = client.get(f"/api/student/quizzes/{future_id}", headers=student).json()
    assert instr["availability"] == "SCHEDULED"
    assert (
        client.post(
            f"/api/student/quizzes/{future_id}/start", headers=student
        ).status_code
        == 403
    )

    # Closed quiz cannot be started via API
    closed_id = client.post(
        "/api/teacher/quizzes",
        json={
            "title": "Closed Quiz",
            "duration_minutes": 5,
            "question_ids": [q_id],
            "opens_at": (now - timedelta(hours=4)).isoformat(),
            "closes_at": (now - timedelta(hours=1)).isoformat(),
            "publish": True,
        },
        headers=teacher,
    ).json()["id"]
    assert (
        client.get(f"/api/student/quizzes/{closed_id}", headers=student).json()[
            "availability"
        ]
        == "CLOSED"
    )
    assert (
        client.post(
            f"/api/student/quizzes/{closed_id}/start", headers=student
        ).status_code
        == 403
    )

    # Two-attempt quiz: resume open attempt, allow 2nd, block 3rd
    two_try_id = client.post(
        "/api/teacher/quizzes",
        json={
            "title": "Two Attempts",
            "duration_minutes": 10,
            "question_ids": [q_id],
            "max_attempts": 2,
            "publish": True,
        },
        headers=teacher,
    ).json()["id"]
    a1 = client.post(
        f"/api/student/quizzes/{two_try_id}/start", headers=student
    ).json()["id"]
    # Resuming returns the same attempt ID
    assert (
        client.post(f"/api/student/quizzes/{two_try_id}/start", headers=student).json()[
            "id"
        ]
        == a1
    )
    client.post(f"/api/student/attempts/{a1}/submit", headers=student)
    a2 = client.post(
        f"/api/student/quizzes/{two_try_id}/start", headers=student
    ).json()["id"]
    assert a2 != a1
    client.post(f"/api/student/attempts/{a2}/submit", headers=student)
    assert (
        client.post(
            f"/api/student/quizzes/{two_try_id}/start", headers=student
        ).status_code
        == 409
    )
    details = client.get(f"/api/student/quizzes/{two_try_id}", headers=student).json()
    assert details["attempts_used"] == 2
    assert details["attempts_remaining"] == 0
    assert len(details["attempt_history"]) == 2

    # DB uniqueness blocks duplicate attempt_number for same quiz/student
    with core.SessionLocal() as db:
        u = db.scalar(select(User).where(User.email == "student@x.dz"))
        db.add(
            Attempt(
                quiz_id=two_try_id,
                student_id=u.id,
                attempt_number=2,
                started_at=now,
                expires_at=now + timedelta(minutes=5),
            )
        )
        try:
            db.commit()
            raise AssertionError("Duplicate attempt_number should fail")
        except IntegrityError:
            db.rollback()

    # Unlimited attempts quiz allows 3+ attempts
    unlimited_id = client.post(
        "/api/teacher/quizzes",
        json={
            "title": "Unlimited Practice",
            "duration_minutes": 5,
            "question_ids": [q_id],
            "max_attempts": None,
            "publish": True,
        },
        headers=teacher,
    ).json()["id"]
    for _ in range(3):
        aid = client.post(
            f"/api/student/quizzes/{unlimited_id}/start", headers=student
        ).json()["id"]
        client.post(f"/api/student/attempts/{aid}/submit", headers=student)
    assert (
        client.get(f"/api/student/quizzes/{unlimited_id}", headers=student).json()[
            "attempts_remaining"
        ]
        is None
    )


def test_notifications_delivery_dedupe_read_and_preferences(monkeypatch):
    _reset_db()
    teacher = login("TEACHER")
    student = login("STUDENT")
    sent_emails = []

    def fake_notice_email(recipient, subject, title, message, link=None):
        sent_emails.append((recipient, subject))
        return True

    monkeypatch.setattr(core, "send_notice_email", fake_notice_email)

    cat_id = client.post(
        "/api/teacher/categories", json={"name": "Net"}, headers=teacher
    ).json()["id"]
    q_id = client.post(
        "/api/teacher/questions",
        json={
            "category_id": cat_id,
            "text": "DNS port?",
            "difficulty": "EASY",
            "points": 1,
            "options": ["53", "80"],
            "correct_indices": [0],
        },
        headers=teacher,
    ).json()["id"]

    # Publishing a quiz with a deadline within 24h creates both notifications
    now = datetime.now(UTC)
    quiz_id = client.post(
        "/api/teacher/quizzes",
        json={
            "title": "Deadline Quiz",
            "duration_minutes": 10,
            "question_ids": [q_id],
            "closes_at": (now + timedelta(hours=3)).isoformat(),
            "publish": True,
        },
        headers=teacher,
    ).json()["id"]
    assert quiz_id > 0

    inbox = client.get("/api/notifications", headers=student).json()
    types = [n["type"] for n in inbox["items"]]
    assert "QUIZ_PUBLISHED" in types
    assert "QUIZ_DEADLINE" in types
    initial_unread = inbox["unread_count"]

    # Calling again must not create duplicates
    inbox2 = client.get("/api/notifications", headers=student).json()
    assert inbox2["unread_count"] == initial_unread

    # Teacher announcement respects email_notifications=False
    client.put(
        "/api/me/preferences",
        json={"theme": "light", "email_notifications": False},
        headers=student,
    )
    ann = client.post(
        "/api/teacher/announcements",
        json={
            "title": "Class note",
            "body": "Review chapter 3.",
            "send_email": True,
        },
        headers=teacher,
    )
    assert ann.status_code == 201
    assert sent_emails == []

    # Mark one read and mark all read; teacher cannot read student's notification
    inbox3 = client.get("/api/notifications", headers=student).json()
    first_id = inbox3["items"][0]["id"]
    assert (
        client.post(f"/api/notifications/{first_id}/read", headers=teacher).status_code
        == 404
    )
    mark_one = client.post(
        f"/api/notifications/{first_id}/read", headers=student
    ).json()
    assert mark_one["unread_count"] == inbox3["unread_count"] - 1
    mark_all = client.post("/api/notifications/read-all", headers=student).json()
    assert mark_all["unread_count"] == 0

    # Submission creates SUBMISSION_CONFIRMED and RESULT_PUBLISHED
    aid = client.post(f"/api/student/quizzes/{quiz_id}/start", headers=student).json()[
        "id"
    ]
    client.post(f"/api/student/attempts/{aid}/submit", headers=student)
    after = client.get("/api/notifications", headers=student).json()
    after_types = {n["type"] for n in after["items"]}
    assert "SUBMISSION_CONFIRMED" in after_types
    assert "RESULT_PUBLISHED" in after_types

    # Manual dedupe check via service helper
    with core.SessionLocal() as db:
        u = db.scalar(select(User).where(User.email == "student@x.dz"))
        before_count = len(db.scalars(select(Notification)).all())
        notify_service.create_notification(
            db, u, "ANNOUNCEMENT", "Dup", "Test", dedupe_key="same-key"
        )
        notify_service.create_notification(
            db, u, "ANNOUNCEMENT", "Dup", "Test", dedupe_key="same-key"
        )
        db.commit()
        after_count = len(db.scalars(select(Notification)).all())
        assert after_count == before_count + 1


def test_opentdb_selective_preview_and_import(monkeypatch):
    _reset_db()
    teacher = login("TEACHER")
    student = login("STUDENT")

    sample = [
        {
            "row": 1,
            "text": "What does C++ stand for?",
            "category": "Computer Science",
            "difficulty": "EASY",
            "question_type": "SINGLE_CHOICE",
            "points": 1,
            "options": ["Option 1", "C Plus Plus", "Option 3", "Option 4"],
            "correct_index": 1,
            "correct_answer": "C Plus Plus",
            "correct": "B",
        },
        {
            "row": 2,
            "text": "HTTP is stateless.",
            "category": "Computer Science",
            "difficulty": "MEDIUM",
            "question_type": "TRUE_FALSE",
            "points": 1,
            "options": ["True", "False"],
            "correct_index": 0,
            "correct_answer": "True",
            "correct": "A",
        },
        {
            "row": 3,
            "text": "Unselected trivia question?",
            "category": "General",
            "difficulty": "HARD",
            "question_type": "SINGLE_CHOICE",
            "points": 1,
            "options": ["A", "B", "C", "D"],
            "correct_index": 2,
            "correct_answer": "C",
            "correct": "C",
        },
    ]

    import app.services.opentdb as otdb

    monkeypatch.setattr(otdb, "fetch_questions", lambda *a, **kw: list(sample))

    # Student forbidden
    assert (
        client.post(
            "/api/teacher/import/opentdb?amount=3&save=false", headers=student
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/teacher/import/opentdb/selected",
            json={"questions": [sample[0]]},
            headers=student,
        ).status_code
        == 403
    )

    # Preview returns decoded items without saving to bank
    preview = client.post(
        "/api/teacher/import/opentdb?amount=3&save=false", headers=teacher
    ).json()
    assert preview["total"] == 3
    assert len(preview["preview"]) == 3
    assert all(not item["duplicate"] for item in preview["preview"])
    assert client.get("/api/teacher/questions", headers=teacher).json() == []

    # Empty selection rejected
    assert (
        client.post(
            "/api/teacher/import/opentdb/selected",
            json={"questions": []},
            headers=teacher,
        ).status_code
        == 422
    )

    # Import only 2 selected questions (MCQ + True/False)
    sel_res = client.post(
        "/api/teacher/import/opentdb/selected",
        json={
            "questions": [
                {
                    "text": sample[0]["text"],
                    "category": sample[0]["category"],
                    "difficulty": sample[0]["difficulty"],
                    "question_type": sample[0]["question_type"],
                    "points": 1,
                    "options": sample[0]["options"],
                    "correct_index": sample[0]["correct_index"],
                },
                {
                    "text": sample[1]["text"],
                    "category": sample[1]["category"],
                    "difficulty": sample[1]["difficulty"],
                    "question_type": sample[1]["question_type"],
                    "points": 1,
                    "options": sample[1]["options"],
                    "correct_index": sample[1]["correct_index"],
                },
            ]
        },
        headers=teacher,
    )
    assert sel_res.status_code == 200
    body = sel_res.json()
    assert body["selected"] == 2
    assert body["imported"] == 2
    assert len(body["rejected"]) == 0

    # Verify ONLY those 2 are in the question bank with proper types
    bank = client.get("/api/teacher/questions", headers=teacher).json()
    assert len(bank) == 2
    texts = {q["text"] for q in bank}
    assert sample[0]["text"] in texts
    assert sample[1]["text"] in texts
    assert sample[2]["text"] not in texts
    types = {q["question_type"] for q in bank}
    assert types == {"SINGLE_CHOICE", "TRUE_FALSE"}

    # Re-preview flags the 2 already-imported items as duplicates
    preview2 = client.post(
        "/api/teacher/import/opentdb?amount=3&save=false", headers=teacher
    ).json()
    dup_map = {item["text"]: item["duplicate"] for item in preview2["preview"]}
    assert dup_map[sample[0]["text"]] is True
    assert dup_map[sample[1]["text"]] is True
    assert dup_map[sample[2]["text"]] is False

    # Re-importing an already-imported question rejects it as duplicate
    reimport = client.post(
        "/api/teacher/import/opentdb/selected",
        json={
            "questions": [
                {
                    "text": sample[0]["text"],
                    "category": sample[0]["category"],
                    "difficulty": sample[0]["difficulty"],
                    "question_type": sample[0]["question_type"],
                    "points": 1,
                    "options": sample[0]["options"],
                    "correct_index": sample[0]["correct_index"],
                }
            ]
        },
        headers=teacher,
    ).json()
    assert reimport["imported"] == 0
    assert len(reimport["rejected"]) == 1

    # Import history updated
    history = client.get("/api/teacher/imports", headers=teacher).json()
    assert len(history) >= 1
    assert any(h["filename"] == "OpenTriviaDB (selected)" for h in history)
