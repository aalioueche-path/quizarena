import logging
from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient
from sqlalchemy import select, update

from app import core
from app.main import app
from app.models import EmailVerificationToken, User

client = TestClient(app)
BODY = {"full_name": "Sara", "email": "Sara@x.dz", "password": "Secret123!"}


def test_register_verify_login_roles_and_deactivation(monkeypatch):
    core.Base.metadata.drop_all(core.engine)
    core.Base.metadata.create_all(core.engine)
    sent = []

    def fake_verify_email(recipient, raw_token):
        sent.append((recipient, raw_token))
        return True

    monkeypatch.setattr(core, "send_verification_email", fake_verify_email)

    # Invalid email and weak password are rejected
    assert (
        client.post("/api/auth/register", json=BODY | {"email": "bad"}).status_code
        == 422
    )
    assert (
        client.post(
            "/api/auth/register", json=BODY | {"password": "weakpassword"}
        ).status_code
        == 422
    )

    # Registration creates unverified student without issuing a JWT
    reply = client.post("/api/auth/register", json=BODY | {"role": "ADMIN"})
    assert reply.status_code == 201
    data = reply.json()
    assert "access_token" not in data
    assert data["verification_required"] is True
    assert len(sent) == 1
    recipient, first_token = sent[0]
    assert recipient == "sara@x.dz"

    # Raw verification token must never be stored in the database
    with core.SessionLocal() as db:
        stored = db.scalar(select(EmailVerificationToken))
        assert stored is not None
        assert stored.token_hash != first_token
        assert stored.token_hash == core.hash_token(first_token)

    # Duplicate email rejected
    assert client.post("/api/auth/register", json=BODY).status_code == 409

    # Unverified account cannot log in (403), wrong password still returns 401
    wrong = BODY | {"password": "Wrong1234!"}
    assert client.post("/api/auth/login", json=wrong).status_code == 401
    unverified_login = client.post("/api/auth/login", json=BODY)
    assert unverified_login.status_code == 403
    assert "verify" in unverified_login.json()["detail"].lower()

    # Immediate resend is rate-limited by cooldown (429)
    resend_unknown = client.post(
        "/api/auth/resend-verification", json={"email": "nobody@x.dz"}
    )
    assert resend_unknown.status_code == 200
    assert len(sent) == 1
    assert (
        client.post(
            "/api/auth/resend-verification", json={"email": "sara@x.dz"}
        ).status_code
        == 429
    )
    assert len(sent) == 1

    # Simulate cooldown elapsed; resend succeeds and invalidates old token
    with core.SessionLocal() as db:
        db.execute(
            update(EmailVerificationToken).values(
                created_at=datetime.now(UTC)
                - timedelta(seconds=core.RESEND_COOLDOWN_SECONDS + 5)
            )
        )
        db.commit()
    resend_ok = client.post(
        "/api/auth/resend-verification", json={"email": "sara@x.dz"}
    )
    assert resend_ok.status_code == 200
    assert resend_ok.json()["message"] == resend_unknown.json()["message"]
    assert len(sent) == 2
    second_token = sent[1][1]
    assert (
        client.post("/api/auth/verify-email", json={"token": first_token}).status_code
        == 400
    )

    # SMTP failure during resend returns 503 instead of claiming success
    with core.SessionLocal() as db:
        db.execute(
            update(EmailVerificationToken).values(
                created_at=datetime.now(UTC)
                - timedelta(seconds=core.RESEND_COOLDOWN_SECONDS + 5)
            )
        )
        db.commit()
    monkeypatch.setattr(core, "send_verification_email", lambda *_: False)
    assert (
        client.post(
            "/api/auth/resend-verification", json={"email": "sara@x.dz"}
        ).status_code
        == 503
    )
    # Grab latest issued token (from the failed send attempt) to test expiry/use
    with core.SessionLocal() as db:
        db.execute(
            update(EmailVerificationToken).values(
                created_at=datetime.now(UTC)
                - timedelta(seconds=core.RESEND_COOLDOWN_SECONDS + 5)
            )
        )
        db.commit()
    monkeypatch.setattr(core, "send_verification_email", fake_verify_email)
    assert (
        client.post(
            "/api/auth/resend-verification", json={"email": "sara@x.dz"}
        ).status_code
        == 200
    )
    second_token = sent[-1][1]

    # Invalid and expired tokens rejected
    assert (
        client.post(
            "/api/auth/verify-email", json={"token": "invalid-token-123456789"}
        ).status_code
        == 400
    )
    with core.SessionLocal() as db:
        u = db.scalar(select(User).where(User.email == "sara@x.dz"))
        db.add(
            EmailVerificationToken(
                user_id=u.id,
                email=u.email,
                purpose="SIGNUP",
                token_hash=core.hash_token("expired-verify-token-12345"),
                expires_at=datetime.now(UTC) - timedelta(minutes=1),
            )
        )
        db.commit()
    assert (
        client.post(
            "/api/auth/verify-email", json={"token": "expired-verify-token-12345"}
        ).status_code
        == 400
    )

    # Valid verification succeeds; reusing the token fails
    verified = client.post("/api/auth/verify-email", json={"token": second_token})
    assert verified.status_code == 200
    assert (
        client.post("/api/auth/verify-email", json={"token": second_token}).status_code
        == 400
    )

    # Already-verified user does not trigger another verification email
    sent_before = len(sent)
    assert (
        client.post(
            "/api/auth/resend-verification", json={"email": "sara@x.dz"}
        ).status_code
        == 200
    )
    assert len(sent) == sent_before

    # Login now succeeds and respects roles & deactivation
    login_reply = client.post("/api/auth/login", json=BODY)
    assert login_reply.status_code == 200
    head = {"Authorization": "Bearer " + login_reply.json()["access_token"]}
    assert client.get("/api/me", headers=head).json()["role"] == "STUDENT"
    assert (
        client.post("/api/auth/login", json=BODY | {"role": "TEACHER"}).status_code
        == 403
    )
    assert (
        client.post("/api/auth/login", json=BODY | {"role": "STUDENT"}).status_code
        == 200
    )
    assert client.get("/api/dashboard", headers=head).json()["stats"]["completed"] == 0
    assert client.get("/api/stats").json()["students"] == 1
    assert client.get("/api/me").status_code == 401
    with core.SessionLocal() as db:
        db.execute(update(User).values(is_active=False))
        db.commit()
    assert client.get("/api/me", headers=head).status_code == 401


def test_no_tokens_logged_when_smtp_not_configured(monkeypatch, caplog):
    monkeypatch.setenv("SMTP_HOST", "")
    raw = "super-secret-raw-token-value-999"
    with caplog.at_level(logging.INFO, logger="quizarena"):
        assert core.send_verification_email("user@x.dz", raw) is False
        assert core.send_email_change_verification("new@x.dz", raw) is False
        assert core.send_reset_email("user@x.dz", raw) is False
    assert raw not in caplog.text


def test_register_reports_email_sent_false_on_smtp_failure(monkeypatch):
    core.Base.metadata.drop_all(core.engine)
    core.Base.metadata.create_all(core.engine)
    monkeypatch.setattr(core, "send_verification_email", lambda *_: False)
    reply = client.post("/api/auth/register", json=BODY)
    assert reply.status_code == 201
    data = reply.json()
    assert data["email_sent"] is False
    assert "could not send" in data["message"].lower()


def test_resend_verification_hourly_limit(monkeypatch):
    core.Base.metadata.drop_all(core.engine)
    core.Base.metadata.create_all(core.engine)
    monkeypatch.setattr(core, "RESEND_COOLDOWN_SECONDS", 0)
    monkeypatch.setattr(core, "RESEND_MAX_PER_HOUR", 2)
    monkeypatch.setattr(core, "send_verification_email", lambda *_: True)
    assert client.post("/api/auth/register", json=BODY).status_code == 201
    # 1 token already created during registration; 1 more allowed in this hour
    assert (
        client.post(
            "/api/auth/resend-verification", json={"email": "sara@x.dz"}
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/api/auth/resend-verification", json={"email": "sara@x.dz"}
        ).status_code
        == 429
    )
