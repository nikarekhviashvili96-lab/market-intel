"""SPEC-0018 REQ-1818 / AC-1822 (CI database): the menu's marks match the sources. The site's menu (web/lib/menu.json)
says of every tab who sees it; a mark that rests on the tab's sources must agree with their sharing flags as the
migrations leave them. When the owner shares a source, this test names the tab whose mark is to be changed. The mark
only draws the menu: what a reader may read is decided by row-level security (ADR-0101)."""

from __future__ import annotations

import json
from pathlib import Path

MENU = Path(__file__).resolve().parents[2] / "web" / "lib" / "menu.json"


def test_the_menus_marks_match_the_sources(s) -> None:
    tabs = [tab for section in json.loads(MENU.read_text(encoding="utf-8"))["sections"] for tab in section["tabs"]]
    assert len(tabs) >= 11  # a check that read no tabs is no pass
    s.admin()
    shareable = dict(s.rows("select id, shareable from core.sources"))
    problems: list[str] = []
    for tab in tabs:
        unknown = [i for i in tab["sources"] if i not in shareable]
        if unknown:
            problems.append(f"{tab['href']}: not in core.sources: {unknown}")
        shared = [i for i in tab["sources"] if shareable.get(i)]
        if tab["sees"] == "everyone" and not shared:
            problems.append(f"{tab['href']}: marked everyone, but no source of it is shareable")
        if tab["sees"] == "owner" and tab["why"] == "sources" and shared:
            problems.append(f"{tab['href']}: marked owner for its sources, but these are shareable: {shared}")
    assert problems == []
