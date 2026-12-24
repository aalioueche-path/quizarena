"""In-memory cleaning and validation of dirty CSV / JSON question files."""

import csv
import html
import io
import json
import unicodedata

MAX_BYTES = 1_000_000
REQUIRED = ["text", "option_a", "option_b", "option_c", "option_d"]
REQUIRED += ["correct_option", "difficulty"]
ALIASES = {"question": "text", "correct": "correct_option"}


class ImportFileError(ValueError):
    """The whole file is unusable (HTTP 422)."""


def clean(value) -> str:
    text = unicodedata.normalize("NFC", html.unescape(str(value)))
    return " ".join(text.split())


def read_rows(filename: str, raw: bytes) -> list:
    if len(raw) > MAX_BYTES:
        raise ImportFileError("file is larger than 1 MB")
    try:
        try:
            content = raw.decode("utf-8-sig")
        except UnicodeDecodeError:
            content = raw.decode("cp1252")  # Excel on Windows
        if filename.lower().endswith(".json"):
            data = json.loads(content)
            if not isinstance(data, list):
                raise ImportFileError("JSON must be a list of questions")
            return list(enumerate(data, 1))
        if not filename.lower().endswith(".csv"):
            raise ImportFileError("use a .csv or .json file")
        header = content.split("\n", 1)[0]
        delimiter = ";" if header.count(";") > header.count(",") else ","
        reader = csv.DictReader(io.StringIO(content, newline=""), delimiter=delimiter)
        return [(reader.line_num, row) for row in reader]
    except (UnicodeDecodeError, json.JSONDecodeError, csv.Error) as error:
        raise ImportFileError("file cannot be read") from error


def check_rows(rows: list, existing: set[str]):
    seen = {clean(text).casefold() for text in existing}
    valid, rejected = [], []
    for number, row in rows:
        row = row if isinstance(row, dict) else {}
        data = {}
        for key, value in row.items():
            if key and value is not None and not isinstance(value, (list, dict)):
                name = key.strip().lower()
                data[ALIASES.get(name, name)] = clean(value)
        reasons = [f"{name} is missing" for name in REQUIRED if not data.get(name)]
        if None in row:
            reasons.append("too many columns")
        letter = data.get("correct_option", "").upper()
        level = data.get("difficulty", "").upper()
        if letter and letter not in ("A", "B", "C", "D"):
            reasons.append("correct_option must be A, B, C or D")
        if level and level not in ("EASY", "MEDIUM", "HARD"):
            reasons.append("difficulty must be EASY, MEDIUM or HARD")
        try:
            points = float(data.get("points") or 1)
        except ValueError:
            points = 0
        if not 0 < points <= 100:
            reasons.append("points must be between 0 and 100")
        if data.get("text", "").casefold() in seen:
            reasons.append("duplicate question")
        if reasons:
            rejected.append({"row": number, "reasons": reasons})
            continue
        seen.add(data["text"].casefold())
        valid.append(
            {
                "text": data["text"],
                "category": data.get("category") or "Imported",
                "difficulty": level,
                "points": points,
                "options": [data[f"option_{k}"] for k in "abcd"],
                "correct": "ABCD".index(letter),
            }
        )
    return valid, rejected
