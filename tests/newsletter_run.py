"""A whole run of the newsletter's two steps for the tests: hand-made Radar items, a web that answers without a network,
and a writer's answer. Used with a recorded database (tests/test_newsletter_run.py) and the real one (tests/db)."""

from __future__ import annotations

import datetime as dt
import json
import socket
from pathlib import Path
from typing import Any, NoReturn

import httpx
import pytest

from ingest import newsletter, newsletter_sources
from ingest.digest_facts import item_id
from ingest.newsletter_topics import RadarItem

TODAY = dt.datetime.now(dt.UTC).date()
AT = dt.datetime.combine(TODAY, dt.time(0, 30), dt.UTC) - dt.timedelta(days=3)
FILLER = " The authority explained at length how firms should prepare, and why it had chosen this way." * 6
PAGES = {
    "https://www.eba.europa.eu/quillback": "Marlowe banks must hold 14.35 per cent of capital from now on." + FILLER,
    "https://www.fsb.org/tarnished": "Seven Osprey schemes paid depositors within 9 days of a failure." + FILLER,
    "https://www.bis.org/umbrella": "Too short to be read, says Peregrine.",
}
TITLES = {
    "https://www.eba.europa.eu/quillback": ("eba", "Final guidelines on the Quillback resolution buffer"),
    "https://www.fsb.org/tarnished": ("fsb", "Report on Tarnished deposit insurance payouts"),
    "https://www.bis.org/umbrella": ("bis", "Principles for Umbrella capital supervision"),
    "https://www.finma.ch/velveteen": ("finma", "Guidance on Velveteen resolution planning"),
}
READ = ("https://www.eba.europa.eu/quillback", "https://www.fsb.org/tarnished")
UNREAD, WITHHELD = "https://www.bis.org/umbrella", "https://www.finma.ch/velveteen"
ITEMS = [RadarItem(source, source.upper(), "report", title, link, AT) for link, (source, title) in TITLES.items()]
# what the public log may never hold
PRIVATE = [*TITLES, *(title for _, title in TITLES.values()), "Quillback", "Tarnished", "Umbrella", "Velveteen",
           "Marlowe", "Osprey", "Peregrine", "14.35", "authority explained", ".europa.eu", "fsb.org", "finma.ch"]


def give_inputs(monkeypatch: pytest.MonkeyPatch, kind: str = "regulatory", origin: str = "generated", period: str = "",
                request: str = "") -> None:
    for name, value in (("KIND", kind), ("ORIGIN", origin), ("PERIOD", period), ("REQUEST", request)):
        monkeypatch.setenv(f"ISSUE_{name}", value)


def refuse_network(monkeypatch: pytest.MonkeyPatch) -> None:
    """Any connection that Python opens fails the test (the database's driver has its own)."""
    def refused(*args: object, **more: object) -> NoReturn:
        pytest.fail("a request that is not the reading step's own")
    for name in ("connect", "connect_ex"):
        monkeypatch.setattr(socket.socket, name, refused)
    monkeypatch.setattr(socket, "getaddrinfo", refused)
    monkeypatch.setattr(httpx.Client, "send", refused)


def answer_the_web(monkeypatch: pytest.MonkeyPatch, pages: dict[str, str] = PAGES) -> list[str]:
    """The reading step's own client answers from `pages`; returns the list of the addresses it asks."""
    asked: list[str] = []

    def handle(request: httpx.Request) -> httpx.Response:
        asked.append(str(request.url))
        text = pages[str(request.url)]
        if text.startswith("%PDF-"):
            return httpx.Response(200, content=text.encode(), headers={"Content-Type": "application/pdf"})
        return httpx.Response(200, html=f"<main><p>{text}</p></main>")

    monkeypatch.setattr(newsletter_sources, "open_client", lambda: httpx.Client(transport=httpx.MockTransport(handle)))
    monkeypatch.setattr(newsletter, "read_sources", lambda candidates: newsletter_sources.read_sources(
        candidates, resolve=lambda host: ["93.184.216.34"], sleep=lambda seconds: None))
    return asked


def answer() -> dict[str, Any]:
    eba, fsb = (item_id("c", link) for link in READ)
    return {
        "in_short": [{"item": eba, "text": "A buffer of 14.35% is now law."}, {"item": fsb, "text": "Payouts were quick."}],
        "items": [
            {"item": fsb, "summary": "Payouts took 9 days. No scheme ran dry.", "why_it_matters": "Speed keeps trust.",
             "rests_on": "page", "link": READ[1], "star": False, "topic": 1},
            {"item": eba, "summary": "The buffer is 14.35% of capital. It binds at once.",
             "why_it_matters": "Banks need more capital.", "rests_on": "page", "link": READ[0], "star": True, "topic": 2},
        ],
        "also_worth_knowing": [],
        "always_stay": [eba, fsb],
    }


def execution(path: Path, answer: Any, model: str = "claude-sonnet-test") -> str:
    path.write_text(json.dumps([
        {"type": "system", "subtype": "init", "model": model},
        {"type": "result", "num_turns": 9, "usage": {"input_tokens": 1200, "output_tokens": 340},
         "structured_output": answer}]), encoding="utf-8")
    return str(path)
