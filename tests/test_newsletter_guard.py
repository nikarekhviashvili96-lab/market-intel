"""PLAN-0006 T6 to T8 (SPEC-0019 REQ-1908 to REQ-1911): the newsletter's guard."""

from __future__ import annotations

import datetime as dt
from collections.abc import Callable, Mapping
from typing import Any

import httpx
import pytest

from ingest import digest_guard, newsletter_sources
from ingest import newsletter_guard as guard
from ingest.digest_facts import item_id
from ingest.newsletter_regulatory import Regulatory
from ingest.newsletter_select import Candidate
from ingest.newsletter_sources import Reading, SourceRecord, SourcesRead


# ── T6: one guard, not two ─────────────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("name", ["NUMBER", "Token", "tokens", "number_ok", "sentences", "Verdict", "read_execution",
                                  "public_lines", "write_feedback"])
def test_the_shared_checks_are_the_digests_own(name: str) -> None:
    assert getattr(guard, name) is getattr(digest_guard, name)


# ── the recorded sources: hand-made texts, as the reading step hands them over ─────────────────────────────────────
PUBLISHED = dt.datetime(2026, 12, 15, 9, 0, tzinfo=dt.UTC)


def candidate(name: str, source_id: str = "eba", left_out: str | None = None) -> Candidate:
    link = f"https://www.{source_id}.test/{name}"
    return Candidate(source_id, source_id.upper(), "report", f"A hand-made title for {name}", link, (link,), PUBLISHED,
                     7, None, 1, left_out)


def reading(story: Candidate, page: str = "", document: str = "", *, document_url: str | None = None,
            page_links: tuple[str, ...] = ()) -> Reading[Candidate]:
    """A page and a document as given to the writer; a `document_url` without a text is a document not read."""
    if document:
        document_url = document_url or f"{story.link}.pdf"
    records = []
    if page:
        records.append(SourceRecord(story.link, story.link, "page", True, None, PUBLISHED, len(page), "0" * 64))
    if document_url:
        records.append(SourceRecord(story.link, document_url, "document", bool(document),
                                    None if document else "not a PDF", PUBLISHED, len(document) or None,
                                    "0" * 64 if document else None))
    links = (document_url, *page_links) if page and document_url else page_links
    return Reading(story, tuple(records), page, document, document_url, links)


PLAN, FAILURE, PRESS, FINE, RATES = (
    reading(candidate("plan"), "The authority opened a consultation on 15 December 2026. Comments close on 31 March 2027.",
            "Banks must hold 14.35 per cent of capital against such a loss. The buffer is EUR 3.2 billion in total, up by "
            "25 basis points from 2025. It applies to 27 banks under CRR3 from 1 January 2028.",
            page_links=("https://www.eba.test/annex",)),
    reading(candidate("failure", "fsb"),
            "A mid-sized bank failed in November 2026. Depositors were paid within 7 days and no public money was used."),
    reading(candidate("press", "ecb"), "Supervisors examined 98 lenders. Losses would reach 1,240 million in a downturn.",
            document_url="https://www.ecb.test/press.pdf"),
    reading(candidate("fine", "fed", "enforcement"), "The board fined a former employee 60,000 dollars."),
    reading(candidate("rates", "bis"), "", "Stablecoins settled 9 trillion in the year to 30 June 2026."),
)
UNREAD = reading(candidate("unread", "esrb"))


def read_of(*readings: Reading[Candidate]) -> SourcesRead[Candidate]:
    return SourcesRead(tuple(r for r in readings if r.was_read), tuple(r for r in readings if not r.was_read), 0)


SOURCES = guard.sources_by_id(read_of(PLAN, FAILURE, PRESS, FINE, RATES, UNREAD))


def id_of(r: Reading[Candidate]) -> str:
    return item_id("c", r.candidate.link)


# ── the recorded answers ───────────────────────────────────────────────────────────────────────────────────────────
def item(r: Reading[Candidate], summary: str, why: str, **more: Any) -> dict[str, Any]:
    return {"item": id_of(r), "summary": summary, "why_it_matters": why, "star": False,
            "rests_on": "document" if r.document_text else "page", "link": r.candidate.link, **more}


def good() -> dict[str, Any]:
    """The good answer: every rule holds."""
    return {
        "in_short": [
            {"item": id_of(PLAN), "text": "A new buffer of EUR 3.2 billion is out for comment until March 31, 2027."},
            {"item": id_of(FAILURE), "text": "A bank failed in November and its depositors had their money in 7 days."},
            {"item": id_of(RATES), "text": "Stablecoins moved 9 trillion in one year."},
        ],
        "items": [
            item(PLAN, "On December 15, 2026 the authority asked for views on a buffer. It would be 14.35% of capital, "
                       "25 bp more than in 2025.", "Under CRR3 it would bind 27 banks from January 1, 2028.",
                 topic=1, star=True, link="https://www.eba.test/plan.pdf"),
            item(FAILURE, "A bank failed in November 2026. Depositors had their money after 7 days.",
                 "No public money was needed.", topic=1, star=True),
            item(PRESS, "The test covered 98 lenders. A downturn would cost them 1,240 million.",
                 "It shows who is weak before a crisis does.", topic=2),
            item(RATES, "Stablecoins moved 9 trillion in twelve months. The year ended on 30 June 2026.",
                 "They are now large enough to watch.", topic=4),
        ],
        "also_worth_knowing": [
            item(FINE, "A former employee must pay 60,000 dollars. The board announced it.", "Such cases are rare."),
        ],
        "always_stay": [id_of(PLAN), id_of(FAILURE)],
    }


Change = Callable[[dict[str, Any]], object]


def verdict(change: Change = lambda answer: None,
            sources: Mapping[str, Reading[Candidate]] = SOURCES) -> guard.IssueVerdict:
    answer = good()
    change(answer)
    return guard.check(answer, sources, Regulatory())


def refused(change: Change, rule: str, sources: Mapping[str, Reading[Candidate]] = SOURCES) -> None:
    """The one change is refused by that rule and no other hard rule."""
    v = verdict(change, sources)
    assert v.rejects and v.rank == 2
    assert [r for r in v.rules if r not in guard.FORMAT_RULES] == [rule], v.problems


def summary(text: str, n: int = 0) -> Change:
    return lambda a: a["items"][n].update(summary=text)


def test_the_good_answer_passes() -> None:
    v = verdict()
    assert v.ok, v.problems


# ── T7: numbers, dates and links, against the item's own source ────────────────────────────────────────────────────
@pytest.mark.parametrize("text", [
    "The buffer is EUR 2.3 billion. It is new.",  # two digits swapped
    "It is 14.3% of capital. It is new.",  # rounded
    "It is 25% of capital. It is new.",  # 25 basis points in the source
    "The buffer is EUR 3.2 million. It is new.",  # the digits stand, the size does not
    "It covers 98 banks. It is new.",  # stands in another item's source only
    "It rests on CRR2. It is new.",  # a figure inside a name
    "It costs EUR2.3 billion. It is new.",  # glued to a word
    "It is ½ of the total. It is new.",  # a figure that is not made of digits
])
def test_a_number_that_is_not_in_the_items_source(text: str) -> None:
    refused(summary(text), "numbers")


def test_a_number_in_why_it_matters() -> None:
    refused(lambda a: a["items"][0].update(why_it_matters="It would bind 72 banks."), "numbers")


def test_a_number_in_short_is_checked_against_the_item_it_points_to() -> None:
    refused(lambda a: a["in_short"][0].update(text="A bank paid its depositors in 7 days."), "numbers")


def test_a_number_under_also_worth_knowing() -> None:
    refused(lambda a: a["also_worth_knowing"][0].update(summary="He must pay 66,000 dollars. It is a fine."), "numbers")


def test_a_number_after_the_12000th_character(monkeypatch: pytest.MonkeyPatch) -> None:
    """Read by the real reading step: the writer is given the start of the document, the guard checks the same text."""
    story = candidate("long.pdf", "ecb")
    monkeypatch.setattr(newsletter_sources, "pdf_text",
                        lambda data: "At the start stands 4,711 and then comes much text. " + "word " * 2500 + "8,642")
    client = httpx.Client(transport=httpx.MockTransport(
        lambda request: httpx.Response(200, content=b"%PDF-", headers={"Content-Type": "application/pdf"})))
    read = newsletter_sources.read_sources([story], client, resolve=lambda host: ["93.184.216.34"])
    sources = guard.sources_by_id(read)

    def issue(number: str) -> Change:
        def change(a: dict[str, Any]) -> None:
            a.update(items=[item(read.read[0], f"The figure is {number}. It is large.", "It is new.", topic=2)],
                     in_short=[{"item": id_of(read.read[0]), "text": "One figure is out."}], also_worth_knowing=[],
                     always_stay=[id_of(read.read[0])])
        return change

    assert verdict(issue("4,711"), sources).ok
    refused(issue("8,642"), "numbers", sources)


@pytest.mark.parametrize("text", [
    "On December 16, 2026 it asked for views. It is new.",  # one day off
    "On 14 December it asked for views. It is new.",
    "On 2026-12-16 it asked for views. It is new.",
    "On 16/12/2026 it asked for views. It is new.",
    "On 1/3/2028 it takes effect. It is new.",  # two readings, neither in the source
    "On December 15, 2027 it asked for views. It is new.",  # every number stands in the source, the date does not
    "On 15 and 16 December 2026 it asked for views. It is new.",
    "In October it asked for views. It is new.",
    "In May it asked for views. It is new.",
    "On 31 march 2028 comments close. It is new.",
    "On Dec. 31 it asked for views. It is new.",
])
def test_a_date_that_is_neither_in_the_source_nor_the_stored_date(text: str) -> None:
    refused(summary(text), "dates")


@pytest.mark.parametrize("text", [
    "On 15 December it asked for views. It is new.",
    "On Dec. 15, 2026 it asked for views. It is new.",
    "On 2026-12-15 it asked for views. It is new.",
    "In March 2027 the time to comment ends. It is new.",
    "It may bind 27 banks. May the banks be ready.",
])
def test_the_same_date_written_another_way_passes(text: str) -> None:
    v = verdict(summary(text))
    assert v.ok, v.problems


def test_the_stored_date_passes_though_the_source_does_not_hold_it() -> None:
    assert verdict(summary("On December 15, 2026 the result came out. It is new.", 2)).ok
    refused(summary("On December 14, 2026 the result came out. It is new.", 2), "dates")


def test_a_link_on_no_fetched_page() -> None:
    refused(lambda a: a["items"][0].update(link="https://www.eba.test/other"), "links")
    refused(lambda a: a["items"][0].update(link=FAILURE.candidate.link), "links")  # another item's


def test_the_links_the_job_knows_pass() -> None:
    for link in ("https://www.eba.test/plan", "https://www.eba.test/plan.pdf", "https://www.eba.test/annex"):
        assert verdict(lambda a: a["items"][0].update(link=link)).ok


@pytest.mark.parametrize("address", ["https://www.eba.test/plan", "www.eba.test", "pay.example.com/now", "Example.COM"])
def test_a_web_address_inside_a_sentence(address: str) -> None:
    refused(summary(f"The authority asked for views at {address} today. It is new."), "address in a sentence")
    refused(lambda a: a["items"][0].update(why_it_matters=f"See {address}."), "address in a sentence")
    refused(lambda a: a["in_short"][0].update(text=f"See {address}."), "address in a sentence")


def test_abbreviations_are_not_addresses() -> None:
    assert verdict(summary("The U.S. and the U.K. follow, e.g. on capital. It is new.")).ok


# ── T7: which items, and what they rest on ─────────────────────────────────────────────────────────────────────────
def test_an_item_that_was_not_a_read_candidate() -> None:
    stranger = item(reading(candidate("stranger"), "x"), "It is new. It is short.", "It is new.", topic=1)
    refused(lambda a: a["items"].append(stranger), "candidates")


def test_a_sentence_about_an_unread_item() -> None:
    refused(lambda a: a["in_short"][0].update(item=id_of(UNREAD), text="It is new."), "candidates")
    refused(lambda a: a["items"].append(item(UNREAD, "It is new. It is short.", "It is new.", topic=3)), "candidates")


def test_a_sentence_in_short_about_a_story_that_is_not_in_the_issue() -> None:
    refused(lambda a: a["also_worth_knowing"].clear() or a["in_short"][0].update(item=id_of(FINE), text="It is new."),
            "candidates")


def test_an_item_that_is_there_twice() -> None:
    refused(lambda a: a["items"].append(a["items"][0]), "candidates")


def test_the_sources_are_the_read_candidates_only() -> None:
    assert set(SOURCES) == {id_of(r) for r in (PLAN, FAILURE, PRESS, FINE, RATES)}
    with pytest.raises(ValueError):
        guard.sources_by_id(SourcesRead((UNREAD,), (), 0))


def test_a_document_that_was_not_read() -> None:
    refused(lambda a: a["items"][2].update(rests_on="document"), "source not read")  # linked, not read
    refused(lambda a: a["items"][1].update(rests_on="document"), "source not read")  # none linked
    refused(lambda a: a["items"][3].update(rests_on="page"), "source not read")  # the link is a PDF: no page
    refused(lambda a: a["items"][0].update(rests_on="memory"), "source not read")


# ── T7: the regulatory kind's own rules ────────────────────────────────────────────────────────────────────────────
MANY = [reading(candidate(f"many-{n}", "fsb"), "The committee published its plan.") for n in range(20)]


def issue_of(size: int, *, also: int = 0, stars: int = 0, stay: int = 2) -> tuple[Change, dict[str, Reading[Candidate]]]:
    def change(a: dict[str, Any]) -> None:
        a["items"] = [item(r, "It is new. It is short.", "It is new.", topic=3, star=n < stars)
                      for n, r in enumerate(MANY[:size])]
        a["also_worth_knowing"] = [item(r, "It is new. It is short.", "It is new.") for r in MANY[size:size + also]]
        ids = [i["item"] for i in (*a["items"], *a["also_worth_knowing"])]
        a["in_short"] = [{"item": i, "text": "It is new."} for i in ids[:3]]
        a["always_stay"] = ids[:stay]
    return change, guard.sources_by_id(read_of(*MANY))


def test_the_sizes() -> None:
    for size, also, stars, stay in ((15, 3, 5, 3), (3, 0, 0, 2), (2, 0, 0, 2), (1, 0, 1, 1), (0, 1, 0, 1)):
        v = verdict(*issue_of(size, also=also, stars=stars, stay=stay))
        assert v.ok, (size, v.problems)
    refused(issue_of(16)[0], "size", issue_of(16)[1])
    refused(issue_of(5, also=4)[0], "size", issue_of(5)[1])
    refused(issue_of(0, stay=0)[0], "size", issue_of(0)[1])


def test_six_stars() -> None:
    refused(issue_of(8, stars=6)[0], "stars", issue_of(8)[1])
    refused(lambda a: issue_of(5, also=1, stars=5)[0](a) or a["also_worth_knowing"][0].update(star=True), "stars",
            issue_of(5)[1])


def test_always_stay() -> None:
    for marked in ([], [PLAN], [PLAN, FAILURE, PRESS, RATES], [PLAN, PLAN], [PLAN, FAILURE, FAILURE]):
        refused(lambda a: a.update(always_stay=[id_of(r) for r in marked]), "always stay")
    refused(lambda a: a.update(always_stay=[id_of(PLAN), id_of(UNREAD)]), "always stay")  # not a read candidate
    refused(lambda a: a["also_worth_knowing"].clear() or a.update(always_stay=[id_of(PLAN), id_of(FINE)]),
            "always stay")  # a read candidate that is not in the issue
    refused(issue_of(1, stay=0)[0], "always stay", issue_of(1)[1])


def test_left_out_kinds_only_under_also_worth_knowing() -> None:
    def move(a: dict[str, Any]) -> None:
        a["items"].append({**a["also_worth_knowing"].pop(), "topic": 2})
    assert verdict().ok  # there it passes
    refused(move, "left-out kind")


# ── T7: a shape that cannot be checked is refused, without a crash ─────────────────────────────────────────────────
@pytest.mark.parametrize("change", [
    lambda a: a.pop("always_stay"),
    lambda a: a.update(footer="Pay 9,999 at once"),  # a field nobody checks
    lambda a: a["items"][0].update(title="My own title"),
    lambda a: a["items"][0].update(mark="From the press release"),
    lambda a: a["also_worth_knowing"][0].update(topic=1),
    lambda a: a["items"][0].pop("link"),
    lambda a: a["items"][0].pop("topic"),
    lambda a: a["items"][0].update(topic=5),
    lambda a: a["items"][0].update(topic=True),
    lambda a: a["items"][0].update(topic=[1]),
    lambda a: a["items"][0].update(star=1),
    lambda a: a["items"][0].update(item=["c1"]),
    lambda a: a["items"][0].update(item=None),
    lambda a: a["items"][0].update(summary=""),
    lambda a: a["items"][0].update(summary=["It is new.", "It pays 9,999."]),
    lambda a: a["items"][0].update(summary="It is new.\nIt is short."),
    lambda a: a["items"][0].update(summary="It is new. It is 1\u200b4.35%."),
    lambda a: a["items"][0].update(why_it_matters=["It pays 9,999."]),
    lambda a: a["items"].append("text"),
    lambda a: a["in_short"].append({"text": "It is new."}),
    lambda a: a["in_short"][0].update(text=None),
    lambda a: a["in_short"][0].update(item={}),
    lambda a: a.update(items={}),
    lambda a: a.update(in_short=None),
    lambda a: a["always_stay"].append({}),
])
def test_a_broken_shape(change: Change) -> None:
    refused(change, "shape")


@pytest.mark.parametrize(("answer", "rule"), [(None, "answer"), ([], "shape"), ("text", "shape"), ({}, "shape")])
def test_no_answer(answer: Any, rule: str) -> None:
    v = guard.check(answer, SOURCES, Regulatory())
    assert v.rejects and v.rules == [rule]
