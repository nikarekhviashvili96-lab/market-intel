"""The rules and the engine of the valuation, copied beside the calculation: python -m tests.valuation_engine_copy

The host packs with web/api/valuation_service.py only what lies in web/ (the owner's trial of 2026-12-31 proved it: "The calculation from
the project's own folder: is not there; the copy beside the service: works"). So web/api/_engine holds a copy, never edited by hand: run
this after a change in ingest/valuation, ingest/valuation_inputs or ingest/valuation_excel (the Excel file of a valuation); tests/test_valuation_engine_copy.py is red until then (ADR-0120,
"Consequences").
"""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE, COPY = ROOT / "ingest", ROOT / "web" / "api" / "_engine"
PACKAGES = ("valuation", "valuation_inputs", "valuation_excel")
# Not part of a calculation: the command line, the tables printed for a reader, and the way from stage 1's figures to the stored document.
LEFT_OUT = ("valuation/__main__.py", "valuation/table.py", "valuation_inputs/stored.py", "valuation_inputs/table.py")


def files(folder: Path) -> dict[str, str]:
    """Every file under the folder, whatever its line ends."""
    return {one.relative_to(folder).as_posix(): one.read_text(encoding="utf-8")
            for one in sorted(folder.rglob("*")) if one.is_file() and "__pycache__" not in one.parts}


def wanted() -> dict[str, str]:
    found = {f"{package}/{name}": text for package in PACKAGES for name, text in files(SOURCE / package).items()}
    return {name: text for name, text in found.items() if name not in LEFT_OUT}


def write() -> None:
    new = wanted()
    for name in files(COPY) if COPY.is_dir() else ():
        if name not in new:
            (COPY / name).unlink()
    for name, text in new.items():
        (COPY / name).parent.mkdir(parents=True, exist_ok=True)
        (COPY / name).write_text(text, encoding="utf-8", newline="\n")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    write()
    print(f"written: {COPY}")
