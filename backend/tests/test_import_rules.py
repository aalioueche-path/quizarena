from app.services.importer import check_rows, clean
from app.services.opentdb import fetch_questions


def test_clean_normalizes_html_whitespace_and_unicode():
    assert clean("  2&nbsp;+&#32;2  ") == "2 + 2"


def test_check_rows_accepts_a_valid_question():
    rows = [
        (
            1,
            {
                "text": "CPU means?",
                "option_a": "Central",
                "option_b": "Control",
                "option_c": "Core",
                "option_d": "Cache",
                "correct": "A",
                "difficulty": "easy",
                "points": "2",
            },
        )
    ]
    valid, rejected = check_rows(rows, set())
    assert not rejected
    assert valid[0]["difficulty"] == "EASY"
    assert valid[0]["points"] == 2


def test_check_rows_rejects_duplicate_and_invalid_difficulty():
    rows = [
        (
            1,
            {
                "text": "same",
                "option_a": "a",
                "option_b": "b",
                "option_c": "c",
                "option_d": "d",
                "correct": "A",
                "difficulty": "EASY",
            },
        ),
        (
            2,
            {
                "text": "same",
                "option_a": "a",
                "option_b": "b",
                "option_c": "c",
                "option_d": "d",
                "correct": "B",
                "difficulty": "unknown",
            },
        ),
    ]
    valid, rejected = check_rows(rows, set())
    assert len(valid) == 1
    assert len(rejected) == 1
    assert any("difficulty" in reason for reason in rejected[0]["reasons"])


def test_check_rows_rejects_missing_options():
    rows = [
        (
            7,
            {
                "text": "Missing?",
                "option_a": "yes",
                "option_b": "",
                "option_c": "maybe",
                "option_d": "no",
                "correct": "A",
                "difficulty": "HARD",
            },
        )
    ]
    valid, rejected = check_rows(rows, set())
    assert not valid
    assert rejected[0]["row"] == 7


def test_opentdb_amount_is_clamped(monkeypatch):
    captured = {}

    class FakeClient:
        def __init__(self, **kwargs):
            captured["timeout"] = kwargs["timeout"]

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def get(self, url, params):
            captured["amount"] = params["amount"]

            class Response:
                def raise_for_status(self):
                    pass

                def json(self):
                    return {
                        "response_code": 0,
                        "results": [
                            {
                                "question": "What?",
                                "category": "Test",
                                "difficulty": "easy",
                                "correct_answer": "A",
                                "incorrect_answers": ["B", "C", "D"],
                            }
                        ],
                    }

            return Response()

    import app.services.opentdb as module

    monkeypatch.setattr(module.httpx, "Client", FakeClient)
    module._cache.clear()
    questions = fetch_questions(100)
    assert captured["amount"] == 50
    assert captured["timeout"] == 8.0
    assert len(questions) == 1
    valid, rejected = check_rows([(questions[0]["row"], questions[0])], set())
    assert not rejected
    assert set(valid[0]["options"])
    assert valid[0]["options"][valid[0]["correct"]] == "A"
