"""Stand-ins for a Research run: what the reader kept, and the answers of the sessions. No model, no web."""

from __future__ import annotations

from typing import Any

from ingest.research.check import Document, Part, Record, Request

LAW = """Law on the National Bank
Article 14. Tasks of the Bank
The Bank supervises commercial banks and other credit institutions in the country.
Article 15. Withdrawal of a licence
The Bank may withdraw the licence of a commercial bank when the bank breaches the capital requirement, as Article 40 provides.
A breach of this article is punished with a fine of up to 1,500 lari for each day of the breach.
The capital adequacy ratio of a commercial bank shall be at least 15% of its risk-weighted assets.
Article 15-1. Appeals
A decision under this law may be appealed to the court within 30 days of the day it is made.
"""
RUSSIAN = """Закон о банках
Статья 7. Капитал
Минимальный размер уставного капитала банка составляет 100 миллиардов сумов с 1 апреля 2024 года.
"""
ASSESSMENT = """Detailed Assessment of Observance, June 2018
The assessment used the Core Principles of September 2012.
Assessment of Principle 7 Materially Non-Compliant. The authority has no power to approve major acquisitions of banks.
Summary: Principle 8 Largely Compliant, Principle 9 Compliant, on the whole a fair result.
Total assets of the banking sector were 250 billion lari at the end of December 2025.
"""
PRESS = """The Daily: the ministry plans a new banking act in 2027, an official told the newspaper on Monday.
"""
DOCUMENTS = {1: ("official", LAW, "https://law.example/1", None), 2: ("official", RUSSIAN, "https://lex.example/2", "https://bank.example/2"),
             3: ("international", ASSESSMENT, "https://fund.example/3", None), 4: ("press", PRESS, "https://daily.example/4", None)}

Q_LAW = "The Bank supervises commercial banks and other credit institutions in the country."
Q_POWER = "The Bank may withdraw the licence of a commercial bank when the bank breaches the capital requirement"
Q_FINE = "A breach of this article is punished with a fine of up to 1,500 lari for each day of the breach."
Q_RATIO = "The capital adequacy ratio of a commercial bank shall be at least 15% of its risk-weighted assets."
Q_RUSSIAN = "Минимальный размер уставного капитала банка составляет 100 миллиардов сумов с 1 апреля 2024 года."
Q_GRADE = "Assessment of Principle 7 Materially Non-Compliant. The authority has no power to approve major acquisitions of banks."
Q_FIGURE = "Total assets of the banking sector were 250 billion lari at the end of December 2025."
Q_PRESS = "the ministry plans a new banking act in 2027, an official told the newspaper on Monday."


def record(sessions: tuple[str, ...] = ("law", "sector", "assessments")) -> Record:
    """Every document read whole by every session."""
    documents = {n: Document(n, address, f"Document {n}", label, len(text), "en" if n != 2 else "ru", refused)
                 for n, (label, text, address, refused) in DOCUMENTS.items()}
    return Record(documents, [Part(s, n, 0, d[1]) for s in sessions for n, d in DOCUMENTS.items()], ("A scanned decree",))


def quote(document: int, text: str, translation: str | None = None) -> dict[str, Any]:
    return {"document": document, "text": text, "translation": translation}


def row(name: str = "A row", **fields: str | None) -> dict[str, Any]:
    return {"name": name, **dict.fromkeys(("article", "value", "date", "principle", "grade", "edition")), **fields}


def statement(part: str, text: str, document: int = 1, quoted: str = Q_LAW, **more: Any) -> dict[str, Any]:
    return {"part": part, "text": text, "level": None, "documents": [document], "quotes": [quote(document, quoted)],
            "row": None, "law": None, **more}


def answer(*statements: dict[str, Any], **more: Any) -> dict[str, Any]:
    return {"statements": list(statements), "links": [], "not_found": [], **more}


def power() -> dict[str, Any]:
    return statement("p3", "The Bank may withdraw a licence.", quoted=Q_POWER, row=row("Withdraw a licence", article="Article 15"))


def grade() -> dict[str, Any]:
    return statement("p9", "Major acquisitions were graded in the assessment.", 3, Q_GRADE,
                     row=row("Major acquisitions", principle="7", grade="Materially non-compliant", date="June 2018",
                             edition="September 2012"))


def answers(*law: dict[str, Any], sector: tuple[dict[str, Any], ...] = (), assessments: tuple[dict[str, Any], ...] = (),
            filler: int = 20) -> dict[str, Any]:
    """An Overview's three answers. The statements under test come first in their session; the filler keeps one failure
    under 1 in 10."""
    plain = [statement("p2", f"The Bank supervises commercial banks ({'x' * n}).") for n in range(1, filler + 1)]
    return {"law": answer(*law, *plain),
            "sector": answer(*sector, statement("p7", "The Bank supervises banks in practice.")),
            "assessments": answer(*assessments, statement("p10", "The report looks at the sector.", 3, Q_FIGURE))}


OVERVIEW = Request("overview")
STANDARD = Request("comparison", standards=("fsb-key-attributes",), requirements={"fsb-key-attributes": [{"id": f"KA{n}", "title": f"Requirement {n}"} for n in range(1, 13)]})


def requirement(number: int, mark: str = "in place", document: int = 1, quoted: str = Q_POWER, **more: Any) -> dict[str, Any]:
    s = statement("c2", "The law lets the Bank withdraw a licence.", document, quoted, row=row(article="Article 15"),
                  requirement={"id": f"KA{number}", "title": None, "mark": mark, "gap": None})
    del s["law"]
    return {**s, **more}


def comparison(**changed: dict[str, Any]) -> dict[str, Any]:
    """Twelve requirements in three groups; `KA3=…` puts another statement in a place."""
    rows = [changed.get(f"KA{n}", requirement(n)) for n in range(1, 13)]
    return {f"comparison-{n + 1}": answer(*rows[4 * n:4 * n + 4]) for n in range(3)}


COMPARISON_RECORD = record(("comparison-1", "comparison-2", "comparison-3"))


def missing(body: dict[str, Any]) -> list[str]:
    """Every line of "Not covered", those that stand open and those behind "More"."""
    said = body["not_covered"] or {"lines": [], "more": []}
    assert len(said["lines"]) <= 6
    return [*said["lines"], *said["more"]]
