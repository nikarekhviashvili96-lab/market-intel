"""The form of a Research report, the one place a correction of it is made (SPEC-0025 §4a, PLAN-0016 T1).

`form.json` holds the parts, headings and fixed sentences in both languages, `topics.json` what each part is expected to
cover (a general list, and under "subjects" a subject's own list for the parts it names), `glossary.json` the technical terms, `grades.json` the official grades with the assessment they were read in, and
`tasks.md` the fixed task text of every session. This module reads them and builds each session's answer schema.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

_HERE = Path(__file__).parent


def _read(name: str) -> Any:
    return json.loads((_HERE / name).read_text(encoding="utf-8"))


_FORM = _read("form.json")
STANDARDS: dict[str, dict[str, str]] = _FORM["standards"]
COLUMNS: dict[str, dict[str, str]] = _FORM["columns"]
MARKS: dict[str, dict[str, str]] = _FORM["marks"]
LABELS: dict[str, dict[str, str]] = _FORM["labels"]
TEXTS: dict[str, dict[str, str]] = _FORM["texts"]
REVIEW_REASONS: dict[str, dict[str, str]] = _FORM["review_reasons"]
REFUSALS: dict[str, dict[str, str]] = _FORM["refusals"]
RULES: dict[str, dict[str, str]] = _FORM["rules"]  # the check's own names of its rules → plain words
GLOSSARY: list[dict[str, str]] = _read("glossary.json")
GRADES: dict[str, Any] = _read("grades.json")
# What the form stores as a request's topic (web/lib/research-request.ts; a test holds the two lists together).
SUBJECTS = ("resolution", "supervision", "deposit-insurance", "emergency-liquidity", "crypto", "payments", "aml")
Topics = dict[str, list[dict[str, str]]]  # a part's id → its expected topics


def _topic_list(found: Any, where: str) -> None:
    """A part's topics as they must be written: at least one, each an id and its text in both languages, no id twice."""
    if not isinstance(found, list) or not found:
        raise ValueError(f"topics.json: {where}: not a list of at least one topic")
    for n, topic in enumerate(found):
        if not isinstance(topic, dict) or set(topic) != {"id", "en", "ka"}:
            raise ValueError(f"topics.json: {where}[{n}]: not exactly id, en and ka")
        if not all(isinstance(text, str) and text.strip() for text in topic.values()):
            raise ValueError(f"topics.json: {where}[{n}]: an empty text")
    if len({topic["id"] for topic in found}) != len(found):
        raise ValueError(f"topics.json: {where}: one id twice")


def read_topics(found: Any) -> tuple[Topics, dict[str, Topics]]:
    """The general list and each subject's own, or a ValueError that names the place. Nothing wrong is passed over: a
    subject the form does not offer, a part no reading session writes and an empty list all stop the program."""
    if not isinstance(found, dict):
        raise ValueError("topics.json: not an object")
    general = {part: topics for part, topics in found.items() if part != "subjects"}
    subjects = found.get("subjects", {})
    written = sorted(p["id"] for p in _FORM["parts"]["overview"] if p["writer"] in OVERVIEW_READING)
    if sorted(general) != written:
        raise ValueError(f"topics.json: the general list must name exactly the parts {', '.join(written)}")
    for part, topics in general.items():
        _topic_list(topics, part)
    if not isinstance(subjects, dict):
        raise ValueError("topics.json: subjects: not an object")
    for subject, own in subjects.items():
        if subject not in SUBJECTS:
            raise ValueError(f"topics.json: subjects.{subject}: not a topic of the form")
        if not isinstance(own, dict) or not own:
            raise ValueError(f"topics.json: subjects.{subject}: names no part")
        for part, topics in own.items():
            if part not in general:
                raise ValueError(f"topics.json: subjects.{subject}.{part}: not a part with expected topics")
            _topic_list(topics, f"subjects.{subject}.{part}")
    return general, subjects


def topics(subject: str | None) -> Topics:
    """What each part of a report on this subject is expected to cover: the subject's own list for the parts it names,
    the general list for the rest and for every subject without a list (a topic in the owner's own words, too)."""
    return {**TOPICS, **_SUBJECT_TOPICS.get(subject or "", {})}


NOT_ESTABLISHED = "could not be established"
MIN_QUOTE = 40  # characters of a quoted passage
CONCLUSION_WORDS = {"overview": 250, "comparison": 500}
REPORT_WORDS = (3_000, 4_000)  # an Overview outside it gets a note

OVERVIEW_READING = ("law", "sector", "assessments")
COMPARISON_READING = tuple(f"comparison-{n}" for n in range(1, 7))  # 1–3 the first standard's groups, 4–6 the second's
COMPARISON_COLUMNS = ("requirement", "law_says", "article", "mark", "gap", "source")
_OTHER = ("review", "conclusions", "georgian")
_ROW_FIELDS = ("article", "value", "date", "principle", "grade", "edition")

# TOPICS is the general list; a subject's own list stands under "subjects" in the same file and is read with `topics`.
TOPICS, _SUBJECT_TOPICS = read_topics(_read("topics.json"))


def parts(mode: str) -> list[dict[str, Any]]:
    return _FORM["parts"][mode]


def part(part_id: str) -> dict[str, Any]:
    return next(p for m in _FORM["parts"].values() for p in m if p["id"] == part_id)


def _kind(session: str) -> str:
    """The session's kind: the six comparison sessions share one."""
    if session in COMPARISON_READING:
        return "comparison"
    if session in OVERVIEW_READING or session in _OTHER:
        return session
    raise KeyError(session)


def session_parts(session: str) -> list[str]:
    kind = _kind(session)
    return [p["id"] for m in _FORM["parts"].values() for p in m if p["writer"] == kind]


def task(session: str) -> str:
    """The fixed task text of a session: what is common, how a reading session answers, and its own part."""
    kind = _kind(session)
    chapters = {}
    for chapter in (_HERE / "tasks.md").read_text(encoding="utf-8").split("\n## ")[1:]:
        name, text = chapter.split("\n", 1)
        chapters[name.strip()] = text.strip()
    names = ["common", kind] if kind in _OTHER else ["common", "reading", kind]
    return "\n\n".join(chapters[name] for name in names)


# ── schemas ────────────────────────────────────────────────────────────────────────────────────────────────────────
def _object(**properties: Any) -> dict[str, Any]:
    return {"type": "object", "additionalProperties": False, "required": list(properties), "properties": properties}


def _or_null(schema: dict[str, Any]) -> dict[str, Any]:
    return {**schema, "type": [schema["type"], "null"], **({"enum": [*schema["enum"], None]} if "enum" in schema else {})}


def _text(limit: int) -> dict[str, Any]:
    return {"type": "string", "minLength": 1, "maxLength": limit}


def _choice(*values: str) -> dict[str, Any]:
    return {"type": "string", "enum": list(values)}


def _list(items: dict[str, Any], most: int, least: int = 0) -> dict[str, Any]:
    return {"type": "array", "items": items, "minItems": least, "maxItems": most}


_NUMBER = {"type": "integer", "minimum": 1}


def _reading_schema(session: str) -> dict[str, Any]:
    statement = {
        "part": _choice(*session_parts(session)),
        "text": _text(900),
        "level": _or_null(_choice("law", "regulation", "guidance")),
        "documents": _list(_NUMBER, 6, 1),
        "quotes": _list(_object(document=_NUMBER, text=_text(1_500), translation=_or_null(_text(2_500))), 4),
        "row": _or_null(_object(name=_text(200), **{f: _or_null(_text(120)) for f in _ROW_FIELDS})),
    }
    if _kind(session) == "comparison":
        statement["requirement"] = _object(id=_or_null(_text(20)), title=_or_null(_text(200)), mark=_choice(*MARKS),
                                           gap=_or_null(_text(600)))
    else:
        statement["law"] = _or_null(_object(
            title=_text(300), date=_or_null(_text(60)), version=_or_null(_text(120)),
            read=_choice("original", "official translation", "unofficial translation"), text_date=_or_null(_text(60))))
    return _object(statements=_list(_object(**statement), 80, 1), links=_list(_NUMBER, 10),
                   not_found=_list(_text(200), 20))


def schema(session: str) -> dict[str, Any]:
    """The strict schema of a session's answer: closed objects, every field named."""
    kind = _kind(session)
    if kind == "review":
        reasons = [r for r in REVIEW_REASONS if r != "not_reviewed"]  # that one only code uses
        return _object(operations=_list(_object(op=_choice("remove", "mark"), id=_text(40), reason=_choice(*reasons),
                                                other=_or_null(_text(40)), topic=_or_null(_text(40))), 500))
    if kind == "conclusions":
        return _object(sentences=_list(_object(text=_text(900), rests_on=_list(_text(40), 12, 1)), 40, 1))
    if kind == "georgian":
        return _object(texts=_list(_object(id=_text(40), text=_text(2_000), gap=_or_null(_text(1_500))), 600, 1))
    return _reading_schema(session)


_TYPES = {"object": dict, "array": list, "string": str, "integer": int, "boolean": bool, "null": type(None)}


def shape_problems(value: Any, wanted: dict[str, Any], where: str = "answer") -> list[str]:
    """Where a value differs from a schema of this module. The places only: never a word of the answer."""
    types = wanted["type"] if isinstance(wanted["type"], list) else [wanted["type"]]
    if not any(isinstance(value, _TYPES[t]) and isinstance(value, bool) == (t == "boolean") for t in types):  # Python's True is an int
        return [f"{where}: not {' or '.join(types)}"]
    if value is None:
        return []
    found = []
    if "enum" in wanted and value not in wanted["enum"]:
        found.append(f"{where}: not one of the list")
    if isinstance(value, str) and not wanted.get("minLength", 0) <= len(value.strip()) <= len(value) <= wanted.get("maxLength", len(value)):
        found.append(f"{where}: length")
    if isinstance(value, int) and value < wanted.get("minimum", value):
        found.append(f"{where}: too small")
    if isinstance(value, int) and value > wanted.get("maximum", value):
        found.append(f"{where}: too large")
    if isinstance(value, list):
        if not wanted["minItems"] <= len(value) <= wanted["maxItems"]:
            found.append(f"{where}: number of entries")
        for n, entry in enumerate(value[:wanted["maxItems"]]):
            found += shape_problems(entry, wanted["items"], f"{where}[{n}]")
    if isinstance(value, dict):
        fields = wanted["properties"]
        if set(value) - set(fields):
            found.append(f"{where}: a field that is not in the form")
        for name in fields:
            found += shape_problems(value[name], fields[name], f"{where}.{name}") if name in value else [f"{where}.{name}: missing"]
    return found
