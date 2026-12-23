"""PLAN-0006 T2 (SPEC-0019 REQ-1907, REQ-1908, AC-1916; ADR-0110 decision 4): the writer's switch.

A source marked "no" is taken out before anything is requested or written for the writer and is listed with fixed
words; the mark turned on, it is treated like any other; a source missing from the table is "no"; every Radar source
in code has a row, and every row's mark and date stand in docs/domain/radar-sources.md."""

from __future__ import annotations

import dataclasses
import re
from dataclasses import dataclass
from pathlib import Path

import pytest

from ingest import feeds
from ingest import newsletter_terms as terms

DOC = Path(__file__).resolve().parents[1] / "docs" / "domain" / "radar-sources.md"


@dataclass(frozen=True)
class Candidate:
    source_id: str
    link: str


FINMA = Candidate("finma", "https://example.org/finma")
OPEN = Candidate("open", "https://example.org/open")
UNKNOWN = Candidate("nobody", "https://example.org/nobody")


@pytest.fixture
def open_source(monkeypatch: pytest.MonkeyPatch) -> None:
    """A source that may be given to the writer, whatever the real marks say."""
    monkeypatch.setitem(terms.TERMS, "open", dataclasses.replace(terms.TERMS["finma"], allowed=True))


def _fetch_and_write(candidates: list[Candidate]) -> tuple[list[str], list[str], list[Candidate]]:
    """The boundary the reading step uses: only what `split_candidates` allows is requested and written."""
    allowed, not_summarised = terms.split_candidates(candidates)
    requested = [c.link for c in allowed]
    writer_files = [f"{c.source_id} {c.link}" for c in allowed]
    return requested, writer_files, not_summarised


def test_the_fixed_words() -> None:
    assert terms.NOT_SUMMARISED == "Not summarised: the source's terms do not allow it"


def test_finma_is_marked_no() -> None:
    assert terms.TERMS["finma"].allowed is False
    assert terms.may_give_to_writer("finma") is False


def test_a_finma_candidate_is_not_requested_not_written_and_is_listed(open_source: None) -> None:
    requested, writer_files, not_summarised = _fetch_and_write([OPEN, FINMA])
    assert requested == [OPEN.link]
    assert not any("finma" in text for text in writer_files)
    assert not_summarised == [FINMA]


def test_with_the_mark_turned_on_it_is_like_any_other(monkeypatch: pytest.MonkeyPatch, open_source: None) -> None:
    monkeypatch.setitem(terms.TERMS, "finma", dataclasses.replace(terms.TERMS["finma"], allowed=True))
    requested, writer_files, not_summarised = _fetch_and_write([FINMA, OPEN])
    assert requested == [FINMA.link, OPEN.link]
    assert writer_files[0] == f"finma {FINMA.link}"
    assert not_summarised == []


def test_a_source_missing_from_the_table_is_no() -> None:
    assert terms.may_give_to_writer("nobody") is False
    assert terms.split_candidates([UNKNOWN]) == ([], [UNKNOWN])


def test_order_is_kept(open_source: None) -> None:
    second = Candidate("open", "https://example.org/second")
    assert terms.split_candidates([second, FINMA, OPEN, UNKNOWN]) == ([second, OPEN], [FINMA, UNKNOWN])


def _radar_source_ids(monkeypatch: pytest.MonkeyPatch) -> set[str]:
    """The ids the daily job itself stores as Radar items: its run is made with every request and write stubbed."""
    seen: list[tuple[str, str]] = []
    for name in ("fetch_feed", "fetch_json", "parse_worldbank"):
        monkeypatch.setattr(feeds, name, lambda *a, **k: [])
    monkeypatch.setattr(feeds, "parse_feed", lambda *a, **k: [])
    monkeypatch.setattr(feeds, "parse_google_news", lambda *a, **k: feeds.GoogleNewsAnswer([], 0, 0, 0, 0))
    monkeypatch.setattr(feeds, "_without_stored_titles", lambda conn, load, now: load)
    monkeypatch.setattr(feeds, "store", lambda conn, sid, kind, *a, **k: seen.append((sid, kind)))
    feeds.run_all(None, None, "", lambda: None)  # type: ignore[arg-type]
    return {sid for sid, kind in seen if kind == "radar"}


def test_every_radar_source_has_a_row(monkeypatch: pytest.MonkeyPatch) -> None:
    ids = _radar_source_ids(monkeypatch)
    assert {"finma", "esrb", "bis", "worldbank"} <= ids
    assert set(terms.TERMS) == ids


def _section(heading: str) -> str:
    found = re.search(rf"^### {re.escape(heading)}\n(.*?)(?=^##|\Z)", DOC.read_text(encoding="utf-8"), re.M | re.S)
    assert found, f"no section {heading!r} in {DOC.name}"
    return found.group(1)


@pytest.mark.parametrize("source_id", sorted(terms.TERMS))
def test_every_row_covers_only_the_site_its_terms_were_read_on(source_id: str) -> None:
    row = terms.TERMS[source_id]
    read_at = set(re.findall(r"<https://([^/>]+)/", _section(row.place)))
    assert len(read_at) == 1
    site = read_at.pop().removeprefix("www.")
    assert row.hosts == (site, f"www.{site}")


@pytest.mark.parametrize(("source_id", "host", "covered"), [
    ("eba", "www.eba.europa.eu", True), ("eba", "eba.europa.eu", True),
    ("eba", "www.finma.ch", False), ("eba", "www.bankofengland.co.uk", False), ("eba", "www.ecb.europa.eu", False),
    ("eba", "evil-eba.europa.eu", False), ("eba", "eba.europa.eu.evil.com", False), ("eba", "eba.europa.eu.", False),
    ("eba", "files.eba.europa.eu", False), ("eba", "europa.eu", False), ("eba", "", False),
    ("ecb", "www.bankingsupervision.europa.eu", False),  # a site of its own, whose terms were not read
    ("nobody", "www.eba.europa.eu", False),
])
def test_a_host_is_covered_only_when_its_own_terms_were_read(source_id: str, host: str, covered: bool) -> None:
    assert terms.covers(source_id, host) is covered


@pytest.mark.parametrize("source_id", sorted(terms.TERMS))
def test_every_row_names_the_date_and_the_place_its_terms_were_read(source_id: str) -> None:
    row = terms.TERMS[source_id]
    section = _section(row.place)
    assert f"Read {row.read_on.isoformat()}" in section
    assert f"**Mark: {'yes' if row.allowed else 'no'}**" in section
    assert "https://" in section
    if row.allowed:
        assert '"' in section, "a yes needs the quoted sentence that permits it"
