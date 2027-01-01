"""Safe, cached Open Trivia DB question import."""

import html
import random
import time
from urllib.parse import unquote

import httpx

from app.services.importer import clean

API_URL = "https://opentdb.com/api.php"
CACHE_TTL_SECONDS = 600
_cache: dict[
    tuple[int, int | None, str | None, str | None], tuple[float, list[dict]]
] = {}


class OpenTDBError(ValueError):
    """The external service could not provide usable questions."""


def decode_text(value: object) -> str:
    """Decode URL-encoded (RFC 3986) and HTML-encoded OpenTDB strings."""
    if value is None:
        return ""
    text = str(value)
    # Use unquote (not unquote_plus) so literal '+' characters like 'C++' stay intact.
    decoded = unquote(text)
    # Handle rare double-encoded percent sequences if still present.
    if "%" in decoded and decoded != text:
        second = unquote(decoded)
        if second != decoded:
            decoded = second
    decoded = html.unescape(decoded)
    return clean(decoded)


def fetch_questions(
    amount: int,
    category: int | None = None,
    difficulty: str | None = None,
    question_type: str | None = None,
) -> list[dict]:
    amount = max(1, min(amount, 50))
    difficulty = difficulty.upper() if difficulty else None
    if difficulty not in (None, "EASY", "MEDIUM", "HARD"):
        raise OpenTDBError("difficulty must be EASY, MEDIUM or HARD")

    qtype = question_type.lower().strip() if question_type else None
    if qtype in (None, "", "any", "all"):
        qtype = None
    elif qtype in ("multiple", "single_choice"):
        qtype = "multiple"
    elif qtype in ("boolean", "true_false"):
        qtype = "boolean"
    else:
        raise OpenTDBError("question_type must be multiple, boolean, or empty")

    key = (amount, category, difficulty, qtype)
    cached = _cache.get(key)
    if cached and cached[0] > time.monotonic():
        return [dict(item) for item in cached[1]]

    params: dict[str, str | int] = {"amount": amount, "encode": "url3986"}
    if qtype:
        params["type"] = qtype
    if category:
        params["category"] = category
    if difficulty:
        params["difficulty"] = difficulty.lower()

    try:
        with httpx.Client(timeout=8.0) as client:
            response = client.get(API_URL, params=params)
            response.raise_for_status()
            payload = response.json()
    except httpx.TimeoutException as error:
        raise OpenTDBError(
            "Open Trivia DB timed out. Please try again in a moment."
        ) from error
    except (httpx.HTTPError, ValueError) as error:
        raise OpenTDBError(
            "Open Trivia DB is unavailable or returned an invalid response"
        ) from error

    if not isinstance(payload, dict):
        raise OpenTDBError("Open Trivia DB returned an invalid response")

    code = payload.get("response_code")
    if code == 1:
        raise OpenTDBError(
            "Open Trivia DB did not return enough questions for these filters"
        )
    if code == 5:
        raise OpenTDBError(
            "Open Trivia DB rate limit reached. Please wait a few seconds."
        )
    if code != 0:
        raise OpenTDBError(
            "Open Trivia DB did not return enough questions for these filters"
        )

    valid: list[dict] = []
    for number, item in enumerate(payload.get("results") or [], 1):
        if not isinstance(item, dict):
            continue
        raw_type = decode_text(item.get("type", "multiple")).lower()
        text = decode_text(item.get("question", ""))
        correct = decode_text(item.get("correct_answer", ""))
        wrong = [
            decode_text(value)
            for value in (item.get("incorrect_answers") or [])
            if decode_text(value)
        ]
        cat_name = decode_text(item.get("category") or "Open Trivia DB")
        diff = decode_text(item.get("difficulty") or "MEDIUM").upper()
        if diff not in ("EASY", "MEDIUM", "HARD"):
            diff = "MEDIUM"

        if not text or not correct:
            continue

        if raw_type == "boolean":
            if correct.lower() not in ("true", "false"):
                continue
            options = ["True", "False"]
            correct_idx = 0 if correct.lower() == "true" else 1
            mapped_type = "TRUE_FALSE"
        else:
            if len(wrong) != 3:
                continue
            options = wrong + [correct]
            if len({opt.casefold() for opt in options}) < 4:
                continue
            random.shuffle(options)
            correct_idx = options.index(correct)
            mapped_type = "SINGLE_CHOICE"

        entry = {
            "row": number,
            "text": text,
            "category": cat_name or "Open Trivia DB",
            "difficulty": diff,
            "question_type": mapped_type,
            "points": 1,
            "options": options,
            "correct_index": correct_idx,
            "correct_answer": options[correct_idx],
            "correct": chr(ord("A") + correct_idx),
        }
        if len(options) == 4:
            entry["option_a"] = options[0]
            entry["option_b"] = options[1]
            entry["option_c"] = options[2]
            entry["option_d"] = options[3]
        valid.append(entry)

    if not valid:
        raise OpenTDBError("Open Trivia DB returned no usable questions")
    _cache[key] = (time.monotonic() + CACHE_TTL_SECONDS, valid)
    return [dict(item) for item in valid]
