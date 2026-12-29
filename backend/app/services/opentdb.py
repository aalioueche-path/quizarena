"""Safe, cached Open Trivia DB question import."""

import html
import random
import time

import httpx

from app.services.importer import clean

API_URL = "https://opentdb.com/api.php"
CACHE_TTL_SECONDS = 600
_cache: dict[tuple[int, int | None, str | None], tuple[float, list[dict]]] = {}


class OpenTDBError(ValueError):
    """The external service could not provide usable questions."""


def fetch_questions(
    amount: int, category: int | None = None, difficulty: str | None = None
) -> list[dict]:
    amount = max(1, min(amount, 50))
    difficulty = difficulty.upper() if difficulty else None
    if difficulty not in (None, "EASY", "MEDIUM", "HARD"):
        raise OpenTDBError("difficulty must be EASY, MEDIUM or HARD")
    key = (amount, category, difficulty)
    cached = _cache.get(key)
    if cached and cached[0] > time.monotonic():
        return cached[1]

    params = {"amount": amount, "type": "multiple", "encode": "url3986"}
    if category:
        params["category"] = category
    if difficulty:
        params["difficulty"] = difficulty.lower()
    try:
        with httpx.Client(timeout=8.0) as client:
            response = client.get(API_URL, params=params)
            response.raise_for_status()
            payload = response.json()
    except (httpx.HTTPError, ValueError) as error:
        raise OpenTDBError(
            "Open Trivia DB is unavailable or returned an invalid response"
        ) from error

    if payload.get("response_code") != 0:
        raise OpenTDBError(
            "Open Trivia DB did not return enough questions for these filters"
        )

    valid = []
    for number, item in enumerate(payload.get("results", []), 1):
        text = clean(html.unescape(item.get("question", "")))
        correct = clean(html.unescape(item.get("correct_answer", "")))
        wrong = [
            clean(html.unescape(value)) for value in item.get("incorrect_answers", [])
        ]
        if (
            not text
            or not correct
            or len(wrong) != 3
            or any(not value for value in wrong)
        ):
            continue
        options = wrong + [correct]
        random.shuffle(options)
        valid.append(
            {
                "text": text,
                "category": clean(item.get("category") or "Open Trivia DB"),
                "difficulty": (item.get("difficulty") or "MEDIUM").upper(),
                "points": 1,
                "option_a": options[0],
                "option_b": options[1],
                "option_c": options[2],
                "option_d": options[3],
                "correct": chr(ord("A") + options.index(correct)),
                "row": number,
            }
        )
    if not valid:
        raise OpenTDBError("Open Trivia DB returned no usable questions")
    _cache[key] = (time.monotonic() + CACHE_TTL_SECONDS, valid)
    return valid
