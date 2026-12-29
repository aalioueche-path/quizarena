from fastapi.testclient import TestClient
from sqlalchemy import update

from app import core
from app.main import app
from app.models import User

client = TestClient(app)
BODY = {"full_name": "Sara", "email": "Sara@x.dz", "password": "Secret123!"}


def test_register_login_roles_and_deactivation():
    core.Base.metadata.drop_all(core.engine)
    core.Base.metadata.create_all(core.engine)
    reply = client.post("/api/auth/register", json=BODY | {"role": "ADMIN"})
    assert reply.status_code == 201
    head = {"Authorization": "Bearer " + reply.json()["access_token"]}
    assert client.get("/api/me", headers=head).json()["role"] == "STUDENT"
    assert client.post("/api/auth/register", json=BODY).status_code == 409
    assert client.post("/api/auth/login", json=BODY).status_code == 200
    assert (
        client.post("/api/auth/login", json=BODY | {"role": "TEACHER"}).status_code
        == 403
    )
    assert (
        client.post("/api/auth/login", json=BODY | {"role": "STUDENT"}).status_code
        == 200
    )
    wrong = BODY | {"password": "Wrong1234"}
    assert client.post("/api/auth/login", json=wrong).status_code == 401
    assert client.get("/api/dashboard", headers=head).json()["stats"]["completed"] == 0
    assert client.get("/api/stats").json()["students"] == 1
    assert client.get("/api/me").status_code == 401
    with core.SessionLocal() as db:
        db.execute(update(User).values(is_active=False))
        db.commit()
    assert client.get("/api/me", headers=head).status_code == 401
