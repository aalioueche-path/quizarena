from app.services.importer import check_rows, clean
from app.services.opentdb import OpenTDBError, decode_text, fetch_questions


def test_clean_normalizes_html_whitespace_and_unicode():
    assert clean("  2&nbsp;+&#32;2  ") == "2 + 2"


def test_decode_text_decodes_url_and_html_and_preserves_plus():
    assert decode_text("What%20is%20C%2B%2B%3F") == "What is C++?"
    assert decode_text("It%27s%20%22fast%22%20%26%20safe") == 'It\'s "fast" & safe'
    assert decode_text("Tom &amp; Jerry&#039;s &quot;Show&quot;") == (
        'Tom & Jerry\'s "Show"'
    )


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


def test_opentdb_decodes_url3986_and_supports_boolean(monkeypatch):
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
            captured["encode"] = params["encode"]

            class Response:
                def raise_for_status(self):
                    pass

                def json(self):
                    return {
                        "response_code": 0,
                        "results": [
                            {
                                "type": "multiple",
                                "question": "What%20does%20C%2B%2B%20stand%20for%3F",
                                "category": "Science%3A%20Computers",
                                "difficulty": "easy",
                                "correct_answer": "C%20%2B%2B%20%26%20OOP",
                                "incorrect_answers": [
                                    "Don%27t%20know",
                                    "It%27s%20%22Basic%22",
                                    "A&amp;B",
                                ],
                            },
                            {
                                "type": "boolean",
                                "question": "Is%20HTTP%20stateless%3F",
                                "category": "Science%3A%20Computers",
                                "difficulty": "medium",
                                "correct_answer": "True",
                                "incorrect_answers": ["False"],
                            },
                        ],
                    }

            return Response()

    import app.services.opentdb as module

    monkeypatch.setattr(module.httpx, "Client", FakeClient)
    module._cache.clear()
    questions = fetch_questions(100)
    assert captured["amount"] == 50
    assert captured["timeout"] == 8.0
    assert captured["encode"] == "url3986"
    assert len(questions) == 2

    mcq = questions[0]
    assert mcq["text"] == "What does C++ stand for?"
    assert mcq["category"] == "Science: Computers"
    assert mcq["question_type"] == "SINGLE_CHOICE"
    assert mcq["options"][mcq["correct_index"]] == "C ++ & OOP"
    assert "Don't know" in mcq["options"]
    assert 'It\'s "Basic"' in mcq["options"]
    assert "A&B" in mcq["options"]
    valid, rejected = check_rows([(mcq["row"], mcq)], set())
    assert not rejected and len(valid) == 1

    tf = questions[1]
    assert tf["question_type"] == "TRUE_FALSE"
    assert tf["options"] == ["True", "False"]
    assert tf["correct_index"] == 0
    assert tf["correct_answer"] == "True"


def test_opentdb_handles_timeout_and_bad_response(monkeypatch):
    import app.services.opentdb as module

    class TimeoutClient:
        def __init__(self, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def get(self, url, params):
            raise module.httpx.TimeoutException("timeout")

    monkeypatch.setattr(module.httpx, "Client", TimeoutClient)
    module._cache.clear()
    try:
        fetch_questions(5)
        raise AssertionError("Expected OpenTDBError on timeout")
    except OpenTDBError as err:
        assert "timed out" in str(err).lower()
