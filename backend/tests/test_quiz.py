from fastapi.testclient import TestClient

from app import core
from app.main import app
from app.models import User

client = TestClient(app)


def login(role):
    with core.SessionLocal() as db:
        user = User(
            full_name=role,
            email=f"{role}@x.dz".lower(),
            password_hash=core.hash_password("Secret123!"),
            role=role,
            email_verified=True,
        )
        db.add(user)
        db.commit()
        return {"Authorization": "Bearer " + core.create_token(user.id)}


def test_create_take_and_score():
    core.Base.metadata.drop_all(core.engine)
    core.Base.metadata.create_all(core.engine)
    teacher, student = login("TEACHER"), login("STUDENT")
    client.post("/api/teacher/categories", json={"name": "Web"}, headers=teacher)
    question = {"category_id": 1, "text": "2 + 2?", "difficulty": "EASY"}
    question |= {"options": ["3", "4", "5", "6"], "correct": 1, "points": 2}
    assert (
        client.post(
            "/api/teacher/questions", json=question, headers=student
        ).status_code
        == 403
    )
    client.post("/api/teacher/questions", json=question, headers=teacher)
    quiz = {
        "title": "Maths",
        "duration_minutes": 1,
        "question_ids": [1],
        "publish": True,
    }
    client.post("/api/teacher/quizzes", json=quiz, headers=teacher)
    assert client.delete("/api/teacher/questions/1", headers=teacher).status_code == 409
    start = "/api/student/quizzes/1/start"
    base = f"/api/student/attempts/{client.post(start, headers=student).json()['id']}"
    shown = client.get(base, headers=student)
    assert "correct" not in shown.text
    option = shown.json()["questions"][0]["options"][1]["id"]
    body = {"question_id": 1, "option_id": option}
    assert client.put(base + "/answers", json=body, headers=student).status_code == 204
    assert client.get(base + "/result", headers=student).status_code == 409
    assert client.post(base + "/submit", headers=student).status_code == 204
    assert client.put(base + "/answers", json=body, headers=student).status_code == 409
    assert client.get(base + "/result", headers=student).json()["score"] == 2
    assert client.post(start, headers=student).status_code == 409
