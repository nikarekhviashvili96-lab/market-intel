"""The specialists' methods (ADR-0117 §1–§3): reads a method file, refuses one that is not as agreed, and joins the fixed
task of a session with its methods. It returns text and nothing else: no tool, cap, permission or address comes from here.
"""

from __future__ import annotations

import hashlib
import json
import re
import unicodedata
from dataclasses import dataclass
from pathlib import Path

from ingest.research import form, roles

FOLDER = Path(__file__).parent / "skills"
KEYS = {"name", "version", "date", "status", "sessions", "sources"}
MAX_BODY = 20_000  # characters; the longest method today has about 5,000
_COMPARISON = ("standards-assessor", "legal-analyst")
SESSION_SKILLS: dict[str, tuple[str, ...]] = {
    "law": ("legal-analyst",),
    "sector": ("sector-analyst", "legal-analyst"),  # the legal analyst's as its rules for reading a law
    "assessments": ("standards-assessor",),
    **dict.fromkeys(form.COMPARISON_READING, _COMPARISON),
    "review": ("skeptical-reviewer",),
    "conclusions": ("editor",),
    "georgian": ("editor",),
    **dict.fromkeys((roles.LEAD, roles.LEAD_SECOND), ("lead-researcher",)),
    **dict.fromkeys(roles.REVIEWING, ("passage-reviewer",)),
    roles.CORRECT: ("legal-analyst",),
    roles.EDITOR: ("report-editor",),
    roles.MEASURE: (),  # its task says all of it
    # one task for all of them: which kind of source answers a question, no session knows before it has read
    **dict.fromkeys(roles.ROUNDS, ("legal-analyst", "sector-analyst", "standards-assessor")),
}


class SkillError(Exception):
    """A method that cannot be put into a session: the session does not start."""


@dataclass(frozen=True)
class Skill:
    name: str
    version: int
    sha256: str  # of the whole file, line ends normalised
    body: str


def names(session: str) -> tuple[str, ...]:
    if session not in SESSION_SKILLS:
        raise SkillError(f"no methods are set for session {session!r}")
    return SESSION_SKILLS[session]


def _header(name: str, text: str) -> dict[str, str]:
    found: dict[str, str] = {}
    for line in text.split("\n"):
        if line.startswith("  - ") and found and list(found)[-1] == "sources":
            continue
        key, colon, value = line.partition(":")
        if not colon or key not in KEYS:
            raise SkillError(f"{name}: unknown header key")
        if key in found:
            raise SkillError(f"{name}: a header key stands twice")
        found[key] = value.strip()
    if KEYS - set(found):
        raise SkillError(f"{name}: header key missing")
    return found


def load(name: str, folder: Path = FOLDER) -> Skill:
    try:
        text = (folder / f"{name}.md").read_bytes().decode("utf-8").replace("\r\n", "\n")
    except (OSError, UnicodeDecodeError) as exc:
        raise SkillError(f"{name}: the method file cannot be read ({type(exc).__name__})") from None
    pieces = text.split("---\n", 2)
    if len(pieces) != 3 or pieces[0]:
        raise SkillError(f"{name}: no header")
    header, body = _header(name, pieces[1].rstrip("\n")), pieces[2].strip()
    if header["name"] != name:
        raise SkillError(f"{name}: the header's name is another one")
    if not re.fullmatch(r"[1-9]\d{0,3}", header["version"]):
        raise SkillError(f"{name}: the version is not a number")
    if "@" in body:  # Claude Code can read "@path" as "load this file"
        raise SkillError(f"{name}: the body holds @")
    if any(unicodedata.category(c) in ("Cc", "Cf") and c != "\n" for c in body):
        raise SkillError(f"{name}: the body holds hidden characters")
    if not 0 < len(body) <= MAX_BODY:
        raise SkillError(f"{name}: the body is empty or too long")
    return Skill(name, int(header["version"]), hashlib.sha256(text.encode("utf-8")).hexdigest(), body)


def used(session: str, folder: Path = FOLDER) -> list[Skill]:
    """The session's methods, each being the last one recorded in `versions.json`. A report keeps their names, versions
    and hashes."""
    try:
        versions = json.loads((folder / "versions.json").read_text(encoding="utf-8"))
        kept = {name: (entries[-1]["version"], entries[-1]["sha256"]) for name, entries in versions.items()}
    except (OSError, ValueError, LookupError, TypeError, AttributeError) as exc:
        raise SkillError(f"versions.json cannot be read ({type(exc).__name__})") from None
    found = [load(name, folder) for name in names(session)]
    for skill in found:
        if kept.get(skill.name) != (skill.version, skill.sha256):
            raise SkillError(f"{skill.name}: not the version and hash kept in versions.json")
    return found


def compose(session: str, folder: Path = FOLDER) -> str:
    """The session's instructions: its fixed task, then each method whole."""
    methods = [f"The method you work by ({s.name}, version {s.version}):\n\n{s.body}" for s in used(session, folder)]
    return "\n\n".join([form.task(session), *methods]) + "\n"
