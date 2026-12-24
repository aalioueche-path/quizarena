from test_quiz import client, login

from app import core

CSV = (
    b"text;option_a;option_b;option_c;option_d;correct;difficulty\n"
    b" 1+1? ;1;2;3;4; b ; easy \n1+1?;1;2;3;4;B;EASY\nBad;1;2;;4;Z;easy\n"
)


def test_import_history_leaderboard_and_analytics():
    core.Base.metadata.drop_all(core.engine)
    core.Base.metadata.create_all(core.engine)
    teacher, student = login("TEACHER"), login("STUDENT")

    def upload(save, head):
        files = {"file": ("q.csv", CSV, "text/csv")}
        url = f"/api/teacher/import?save={save}"
        return client.post(url, files=files, headers=head)

    assert upload("true", student).status_code == 403
    report = upload("false", teacher).json()
    assert (report["total"], report["imported"]) == (3, 1)
    assert client.get("/api/teacher/questions", headers=teacher).json() == []
    upload("true", teacher)
    quiz = {"title": "Sums", "duration_minutes": 1, "question_ids": [1]}
    client.post("/api/teacher/quizzes", json=quiz | {"publish": True}, headers=teacher)
    attempt = client.post("/api/student/quizzes/1/start", headers=student).json()["id"]
    client.post(f"/api/student/attempts/{attempt}/submit", headers=student)

    def get(path, head=teacher):
        return client.get("/api/" + path, headers=head).json()

    assert get("student/history", student)[0]["percent"] == 0
    assert get("student/leaderboard?quiz_id=1", student)[0]["me"]
    assert get("teacher/results")[0]["quiz"] == "Sums"
    assert get(f"teacher/results/{attempt}")[0]["correct"] == "2"
    data = get("teacher/analytics?quiz_id=1")
    assert data["attempts"] == 1 and data["missed"][0]["miss_rate"] == 100
