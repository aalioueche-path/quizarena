from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from test_quiz import client, login

from app import core
from app.models import PasswordResetToken, User


def test_admin_settings_profile_and_reset_flows(monkeypatch):
    core.Base.metadata.drop_all(core.engine)
    core.Base.metadata.create_all(core.engine)
    admin = login("ADMIN")
    teacher = login("TEACHER")
    student = login("STUDENT")

    # Non-admin blocked from admin endpoints
    assert client.get("/api/admin/users", headers=student).status_code == 403
    assert client.get("/api/admin/settings", headers=teacher).status_code == 403

    # Admin creates a teacher and updates platform settings
    created = client.post(
        "/api/admin/users",
        json={
            "full_name": "Prof Ali",
            "email": "ali@uni.dz",
            "password": "Password123!",
            "role": "TEACHER",
        },
        headers=admin,
    )
    assert created.status_code == 201
    ali_id = created.json()["id"]

    # Admin cannot deactivate self
    me = client.get("/api/me", headers=admin).json()
    assert (
        client.put(
            f"/api/admin/users/{me['id']}",
            json={"is_active": False},
            headers=admin,
        ).status_code
        == 409
    )
    assert (
        client.put(
            f"/api/admin/users/{ali_id}",
            json={"is_active": False},
            headers=admin,
        ).status_code
        == 200
    )
    assert (
        client.put(
            f"/api/admin/users/{ali_id}",
            json={"role": "STUDENT"},
            headers=admin,
        ).status_code
        == 400
    )

    # Registration closed via platform settings
    cfg = client.put(
        "/api/admin/settings",
        json={
            "platform_name": "UniQuiz",
            "allow_registration": False,
            "default_duration_minutes": 20,
            "default_passing_percent": 60,
            "default_wrong_points": 0.25,
            "default_margin_seconds": 15,
            "default_show_corrections": False,
        },
        headers=admin,
    )
    assert cfg.status_code == 200
    assert client.get("/api/config").json()["platform_name"] == "UniQuiz"
    blocked = client.post(
        "/api/auth/register",
        json={"full_name": "Late User", "email": "late@x.dz", "password": "Secret123!"},
    )
    assert blocked.status_code == 403

    # Direct email editing through PUT /api/me must be blocked
    assert (
        client.put(
            "/api/me",
            json={"full_name": "Hacker", "email": "hacked@x.dz"},
            headers=student,
        ).status_code
        == 422
    )
    assert client.get("/api/me", headers=student).json()["email"] == "student@x.dz"

    # Profile update (name only), preferences & password change
    upd = client.put(
        "/api/me",
        json={"full_name": "Student Updated"},
        headers=student,
    )
    assert upd.status_code == 200 and upd.json()["full_name"] == "Student Updated"
    prefs = client.put(
        "/api/me/preferences",
        json={"theme": "dark", "email_notifications": False},
        headers=student,
    )
    assert prefs.status_code == 200 and prefs.json()["theme"] == "dark"

    # Email change flow requires current password & verification of new email
    email_change_tokens = {}

    def fake_email_change(recipient, raw_token):
        email_change_tokens["email"] = recipient
        email_change_tokens["token"] = raw_token
        return True

    monkeypatch.setattr(core, "send_email_change_verification", fake_email_change)
    assert (
        client.post(
            "/api/me/email-change",
            json={
                "current_password": "WrongPassword!",
                "new_email": "newstudent@x.dz",
            },
            headers=student,
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/me/email-change",
            json={
                "current_password": "Secret123!",
                "new_email": "student@x.dz",
            },
            headers=student,
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/me/email-change",
            json={
                "current_password": "Secret123!",
                "new_email": "teacher@x.dz",
            },
            headers=student,
        ).status_code
        == 409
    )
    req_change = client.post(
        "/api/me/email-change",
        json={
            "current_password": "Secret123!",
            "new_email": "newstudent@x.dz",
        },
        headers=student,
    )
    assert req_change.status_code == 200
    assert email_change_tokens["email"] == "newstudent@x.dz"
    # Old email remains active before verification
    me_before = client.get("/api/me", headers=student).json()
    assert me_before["email"] == "student@x.dz"
    assert me_before["pending_email"] == "newstudent@x.dz"
    # Verify email change updates email and clears pending_email
    confirm_change = client.post(
        "/api/auth/verify-email", json={"token": email_change_tokens["token"]}
    )
    assert confirm_change.status_code == 200
    me_after = client.get("/api/me", headers=student).json()
    assert me_after["email"] == "newstudent@x.dz"
    assert me_after["pending_email"] is None
    # Reusing the email-change token fails
    assert (
        client.post(
            "/api/auth/verify-email", json={"token": email_change_tokens["token"]}
        ).status_code
        == 400
    )

    # Password change validates strength & rotates token version
    assert (
        client.put(
            "/api/me/password",
            json={
                "current_password": "WrongPassword!",
                "new_password": "NewPassword1!",
            },
            headers=student,
        ).status_code
        == 400
    )
    assert (
        client.put(
            "/api/me/password",
            json={
                "current_password": "Secret123!",
                "new_password": "weakpassword",
            },
            headers=student,
        ).status_code
        == 422
    )
    pw_change = client.put(
        "/api/me/password",
        json={"current_password": "Secret123!", "new_password": "NewPassword1!"},
        headers=student,
    )
    assert pw_change.status_code == 200
    # Old JWT is invalidated after password change
    assert client.get("/api/me", headers=student).status_code == 401
    student = {"Authorization": "Bearer " + pw_change.json()["access_token"]}
    assert client.get("/api/me", headers=student).status_code == 200

    # Password reset single-use, strength, expiry, and session invalidation
    captured = {}

    def fake_send(recipient, raw_token):
        captured["email"] = recipient
        captured["token"] = raw_token
        return True

    monkeypatch.setattr(core, "send_reset_email", fake_send)
    res_unknown = client.post(
        "/api/auth/forgot-password", json={"email": "missing@x.dz"}
    )
    assert res_unknown.status_code == 200
    assert "token" not in captured

    res_known = client.post(
        "/api/auth/forgot-password", json={"email": "newstudent@x.dz"}
    )
    assert res_known.status_code == 200
    assert res_known.json()["message"] == res_unknown.json()["message"]
    raw_token = captured["token"]

    assert (
        client.post(
            "/api/auth/reset-password",
            json={"token": raw_token, "new_password": "weakpassword"},
        ).status_code
        == 422
    )
    reset_ok = client.post(
        "/api/auth/reset-password",
        json={"token": raw_token, "new_password": "ResetPassword9!"},
    )
    assert reset_ok.status_code == 200
    # Existing session token must be invalidated after reset
    assert client.get("/api/me", headers=student).status_code == 401
    # New password works
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "newstudent@x.dz", "password": "ResetPassword9!"},
        ).status_code
        == 200
    )
    # Reusing the same token must fail
    reset_reuse = client.post(
        "/api/auth/reset-password",
        json={"token": raw_token, "new_password": "AnotherPassword9!"},
    )
    assert reset_reuse.status_code == 400

    # Expired token must fail
    with core.SessionLocal() as db:
        u = db.scalar(select(User).where(User.email == "newstudent@x.dz"))
        db.add(
            PasswordResetToken(
                user_id=u.id,
                token_hash=core.hash_token("expired-token-value-12345"),
                expires_at=datetime.now(UTC) - timedelta(minutes=5),
            )
        )
        db.commit()
    assert (
        client.post(
            "/api/auth/reset-password",
            json={
                "token": "expired-token-value-12345",
                "new_password": "NewPassword9!",
            },
        ).status_code
        == 400
    )


def test_categories_edit_random_quiz_duplicate_and_hidden_corrections():
    core.Base.metadata.drop_all(core.engine)
    core.Base.metadata.create_all(core.engine)
    admin = login("ADMIN")
    teacher = login("TEACHER")
    student = login("STUDENT")

    # Categories CRUD
    cat_id = client.post(
        "/api/teacher/categories", json={"name": "Networks"}, headers=teacher
    ).json()["id"]
    assert (
        client.put(
            f"/api/teacher/categories/{cat_id}",
            json={"name": "Computer Networks"},
            headers=teacher,
        ).status_code
        == 200
    )
    unused_id = client.post(
        "/api/teacher/categories", json={"name": "Temp"}, headers=teacher
    ).json()["id"]
    assert (
        client.delete(
            f"/api/teacher/categories/{unused_id}", headers=teacher
        ).status_code
        == 204
    )

    # Create and edit questions
    q1 = client.post(
        "/api/teacher/questions",
        json={
            "category_id": cat_id,
            "text": "TCP port for HTTP?",
            "difficulty": "EASY",
            "points": 2,
            "options": ["80", "22", "53", "443"],
            "correct": 0,
        },
        headers=teacher,
    ).json()["id"]
    assert (
        client.put(
            f"/api/teacher/questions/{q1}",
            json={
                "category_id": cat_id,
                "text": "Default HTTP port?",
                "difficulty": "EASY",
                "points": 2,
                "options": ["80", "22", "53", "443"],
                "correct": 0,
            },
            headers=teacher,
        ).status_code
        == 200
    )
    assert (
        client.delete(f"/api/teacher/categories/{cat_id}", headers=teacher).status_code
        == 409
    )

    # Random quota validation (requesting more than available)
    too_many = client.post(
        "/api/teacher/quizzes",
        json={
            "title": "Impossible Random",
            "duration_minutes": 5,
            "selection_mode": "RANDOM",
            "rules": {"EASY": 5, "MEDIUM": 0, "HARD": 0},
            "publish": True,
        },
        headers=teacher,
    )
    assert too_many.status_code == 422

    # Valid random quiz with hidden corrections
    quiz_id = client.post(
        "/api/teacher/quizzes",
        json={
            "title": "Net Random",
            "description": "Randomized test",
            "duration_minutes": 5,
            "passing_percent": 50,
            "wrong_points": 0,
            "selection_mode": "RANDOM",
            "show_corrections": False,
            "rules": {"EASY": 1, "MEDIUM": 0, "HARD": 0},
            "publish": True,
        },
        headers=teacher,
    ).json()["id"]

    # Duplicate as draft
    dup_id = client.post(
        f"/api/teacher/quizzes/{quiz_id}/duplicate", headers=teacher
    ).json()["id"]
    assert (
        client.get(f"/api/teacher/quizzes/{dup_id}", headers=teacher).json()["status"]
        == "DRAFT"
    )

    # Student checks instructions, starts, submits, sees score without review
    instr = client.get(f"/api/student/quizzes/{quiz_id}", headers=student)
    assert instr.status_code == 200 and instr.json()["questions"] == 1
    attempt_id = client.post(
        f"/api/student/quizzes/{quiz_id}/start", headers=student
    ).json()["id"]
    client.post(f"/api/student/attempts/{attempt_id}/submit", headers=student)
    result = client.get(f"/api/student/attempts/{attempt_id}/result", headers=student)
    assert result.status_code == 200
    assert result.json()["show_corrections"] is False
    assert result.json()["review"] == []

    # Admin inspects and archives quiz
    all_quizzes = client.get("/api/admin/quizzes", headers=admin).json()
    assert len(all_quizzes) == 2
    assert (
        client.put(
            f"/api/admin/quizzes/{quiz_id}/status",
            json={"status": "ARCHIVED"},
            headers=admin,
        ).status_code
        == 204
    )
