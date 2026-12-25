"""The addresses a run has been shown (ADR-0116 §3): only these may be opened, so that the model cannot compose an address
that carries words out.

They come from two places: the results of the run's own searches, written here by a hook on WebSearch
(`python -m ingest.research.shown <the reader's folder>`), and the links the reader hands over inside a document's text.
The hook takes the address field of each structured result and nothing else — not the search words, not a title, not an
address inside a text — and nothing at all on a shape it does not know. It never prints.

The shape of a WebSearch answer was read in this project's own session records on 2026-12-25; that the hook runs inside
the GitHub action is proven only by the first run (PLAN-0016 T7).
"""

from __future__ import annotations

import json
import sys
from collections.abc import Iterable
from pathlib import Path

import httpx

from ingest.research import fetch

NAME = "shown.jsonl"
MOST = 5_000  # addresses of one run; a page full of links must not fill the machine


class Shown:
    def __init__(self, folder: Path) -> None:
        self._file = folder / NAME

    def _all(self) -> list[str]:
        if not self._file.exists():
            return []
        *lines, _ = self._file.read_text(encoding="utf-8").split("\n")  # the last may be a line the hook is still writing
        return [json.loads(line) for line in lines]

    def add(self, addresses: Iterable[object]) -> None:
        """Keeps the plain https addresses among them, each in one spelling."""
        known = dict.fromkeys(self._all())
        new: dict[str, None] = {}
        for address in addresses:
            if len(known) + len(new) >= MOST:
                break
            try:
                spelled = str(fetch.plain(address))
            except fetch.NotRead:
                continue
            if spelled not in known:
                new[spelled] = None
        with self._file.open("a", encoding="utf-8", newline="\n") as file:
            file.writelines(json.dumps(address) + "\n" for address in new)

    def has(self, url: httpx.URL) -> bool:
        return str(url) in self._all()


def addresses(event: object) -> list[str]:
    """The addresses of a WebSearch answer's results, or none when any part of it has another shape."""
    if not isinstance(event, dict) or event.get("tool_name") != "WebSearch":
        return []
    answer = event.get("tool_response")
    results = answer.get("results") if isinstance(answer, dict) else None
    if not isinstance(results, list):
        return []
    found = []
    for result in results:
        if isinstance(result, str):
            continue  # the search's own words about the results
        entries = result.get("content") if isinstance(result, dict) else None
        if not isinstance(entries, list):
            return []
        for entry in entries:
            if not (isinstance(entry, dict) and isinstance(entry.get("title"), str) and isinstance(entry.get("url"), str)):
                return []
            found.append(entry["url"])
    return found


def hook(given: str, folder: Path) -> int:
    try:
        event = json.loads(given)
    except ValueError:
        return 0
    Shown(folder).add(addresses(event))
    return 0


if __name__ == "__main__":
    sys.stdin.reconfigure(encoding="utf-8", errors="replace")  # type: ignore[union-attr]
    sys.exit(hook(sys.stdin.read(), Path(sys.argv[1])))
