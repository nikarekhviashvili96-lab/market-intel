"""The owner's order of 2026-12-30, night, points 3 to 6, each as a made-up run to the stored row: a figure that stands in the
report is never named as missing; a question with a part of its answer is "partly answered"; "Not covered" is at most six
lines on main questions; a heading promises what stands under it; no sentence points to something that was cut; and a figure
may be called not found only after three ways of searching."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from ingest.research import gaps, plan, report, rounds
from tests import research_answers as a
from tests.test_research_keep_everything import ASSETS, BANK, FINE, FOUND, MINIMUM, NEWS, POWER, Kept, page, run, text  # noqa: F401 — `run` is a fixture
from tests.test_research_main_questions import marked
from tests.test_research_report import LISTS, sentence, text_block
from tests.test_research_rounds import NOW, REQUEST, answer_all, folder, said, statement, write  # noqa: F401 — `folder` is a fixture

FALSE = "The Bank supervises 4321 banks."  # no document has the number: it is cut
LOCAL = "საბანკო კანონი დეპოზიტები"


def ready(run: Kept, found: dict[str, Any] = FOUND) -> dict[str, str]:  # noqa: F811
    run.read(found)
    run.review()
    return {s["text"]: s["id"] for s in rounds.found_so_far(run.folder).statements}


def sections(run: Kept, *given: tuple[str, list[dict[str, Any]]], in_short: list[dict[str, Any]] | None = None, **more: Any) -> dict[str, Any]:  # noqa: F811
    first = next(s["id"] for s in rounds.found_so_far(run.folder).statements if s["text"] == NEWS)
    run.write({"in_short": in_short or [sentence(NEWS, first)], "glance": [], "sections": [{"heading": h, "blocks": blocks} for h, blocks in given], **LISTS, **more})
    return page(run.row())


def told(body: dict[str, Any]) -> list[str]:
    return [s["text"] for section in body["sections"] for b in section["blocks"] for s in b.get("sentences", ())]


def also(body: dict[str, Any]) -> str:
    return json.dumps(body["plain"], ensure_ascii=False)


# ── 4. what stands in the report is not missing ────────────────────────────────────────────────────────────────────
def table(*rows: tuple[list[str], str]) -> dict[str, Any]:
    return {"kind": "table", "sentences": [], "columns": ["Requirement", "Size"], "rows": [{"cells": cells, "rests_on": [i]} for cells, i in rows]}


def of_capital(run: Kept, *more: str) -> dict[str, str]:  # noqa: F811
    """q4 asks for the minimum capital; its statement gives it, and no session filled the figure's field."""
    marked(run.folder, "q4", *more, figure="the minimum charter capital of a bank")
    return ready(run)


@pytest.mark.parametrize("where", ["text", "table", "list"])
def test_a_figure_in_the_report_is_never_named_as_missing(run: Kept, where: str) -> None:  # noqa: F811
    ids = of_capital(run)
    blocks = [text_block(sentence(BANK, ids[BANK]))]
    blocks += {"text": [text_block(sentence(MINIMUM, ids[MINIMUM]))], "table": [table((["Minimum charter capital", "100 billion soums"], ids[MINIMUM]))], "list": []}[where]
    body = sections(run, ("Matter", blocks))
    [line] = [x for x in a.missing(body) if x.startswith("Matter 3")]
    assert line == f"Matter 3 ({report.NO_DATE})" and "Matter 3" in body["partial"]["partly"] and "Matter 3" not in body["partial"]["open"]


def test_the_amount_alone_in_a_row_is_the_figure_too(run: Kept) -> None:  # noqa: F811
    """The row shares no word with what was asked; it rests on the question's own statement and gives that statement's amount."""
    marked(run.folder, "q4", figure="the minimum charter capital of a bank")
    ids = ready(run, {**FOUND, "q4": [{**FOUND["q4"][0], "figure": {"value": "100 billion soums", "date": None, "applies": "now"}}]})
    body = sections(run, ("Matter", [text_block(sentence(BANK, ids[BANK])), table((["Entry threshold", "100 billion soums"], ids[MINIMUM]))]))
    assert f"Matter 3 ({report.NO_DATE})" in a.missing(body), a.missing(body)


def test_a_figure_that_another_question_brought_is_not_missing_either(run: Kept) -> None:  # noqa: F811
    marked(run.folder, "q6", figure="the minimum charter capital of a bank")
    ids = ready(run)
    body = sections(run, ("Matter", [text_block(sentence(MINIMUM, ids[MINIMUM]))]))
    assert f"Matter 5 ({report.ELSEWHERE})" in a.missing(body) and "Matter 5" in body["partial"]["partly"]


@pytest.mark.parametrize("figure", ["the minimum charter capital of an insurer", "the number of licensed banks", "the limit for one borrower", "the Tier 1 ratio"])
def test_another_figure_is_no_answer(run: Kept, figure: str) -> None:  # noqa: F811
    marked(run.folder, "q6", figure=figure)
    ids = ready(run)
    body = sections(run, ("Matter", [text_block(sentence(MINIMUM, ids[MINIMUM]))]))
    assert "Matter 5" in body["partial"]["open"] and any(x.startswith(f"Matter 5 (the figure sought: {figure}") for x in a.missing(body))


def test_the_three_states_are_counted_in_the_page_and_in_the_log(run: Kept) -> None:  # noqa: F811
    """q1 whole; q2 to q5 stand only in the list after the text; q6 to q8 have nothing."""
    ids = ready(run)
    run.write(text((BANK, ids[BANK])))
    row = run.row()
    assert page(row)["partial"] == {"answered": 1, "main": 8, "partly": [f"Matter {n}" for n in range(1, 5)], "open": [f"Matter {n}" for n in range(5, 8)]}
    assert any("main questions answered 1 of 8, partly answered 4, open 3" in line for line in row.log)


# ── 6. the list ────────────────────────────────────────────────────────────────────────────────────────────────────
def test_not_covered_is_six_lines_on_main_questions_and_the_rest_is_behind_more(run: Kept) -> None:  # noqa: F811
    ids = ready(run, {"q1": FOUND["q1"]})
    run.write(text((BANK, ids[BANK])))
    said_ = page(run.row())["not_covered"]
    assert said_["lines"] == [f"Matter {n}" for n in range(1, 7)] and said_["more"][:2] == ["Matter 7", "Matter 8"]
    assert not any("who" in x for x in [*said_["lines"], *said_["more"]])


@pytest.mark.parametrize(("request_", "asks"), [
    ({"own_topic": "Deposit insurance", "focus": None}, False), ({"own_topic": None, "focus": "What does it cost?"}, False), ({"own_topic": None, "focus": "Who owns the fund?"}, True),
    ({"own_topic": "Who created the resolution fund", "focus": None}, True), ({"own_topic": "Ownership of banks", "focus": ""}, True), ({"focus": "ვინ შექმნა ფონდი?"}, True),
    ({"focus": "its own capital"}, False), ({"focus": "asset recreation"}, False)])
def test_who_owns_a_body_is_asked_only_in_the_owners_own_words(request_: dict[str, Any], asks: bool) -> None:
    assert plan.asks_who(request_) is asks


def test_code_asks_nobody_who_owns_a_body_unless_the_request_does(folder: Path) -> None:  # noqa: F811
    answer_all(folder)
    write(folder, "lead-second", {"questions": [], "thin": [], "bodies": [{"name": "The Reserve", "local": None, "creates": [], "owns": [], "supervises": []}]})
    assert rounds.second(folder, "Georgia", NOW) == {} and len(rounds.the_plan(folder).questions) == 18
    (folder / "request.json").write_text(json.dumps({**REQUEST, "focus": "Who owns the reserve?"}), encoding="utf-8")
    assert rounds.second(folder, "Georgia", NOW) == {"again-1": ["q19"]}


# ── 5. headings, and sentences that point to what was cut ──────────────────────────────────────────────────────────
@pytest.mark.parametrize(("heading", "becomes"), [
    ("Supervision and licences", "Supervision"),  # "licences" stood in the sentence that was cut
    ("Licences", "Matter 0"), ("Who supervises banks", "Who supervises banks"), ("Supervision of 4 banks", "Matter 0"), ("Supervision, licences and capital", "Supervision"),
    ("What the law says", "What the law says")])
def test_a_heading_promises_what_stands_under_it(run: Kept, heading: str, becomes: str) -> None:  # noqa: F811
    ids = ready(run)
    body = sections(run, (heading, [text_block(sentence(BANK, ids[BANK]), sentence("It licensed 4321 of them.", ids[POWER]))]))
    assert body["sections"][0]["heading"] == becomes and told(body) == [BANK] and POWER in also(body)


def test_a_heading_with_all_its_parts_there_stays(run: Kept) -> None:  # noqa: F811
    ids = ready(run)
    body = sections(run, ("Supervision and licences", [text_block(sentence(BANK, ids[BANK]), sentence(POWER, ids[POWER]))]))
    assert body["sections"][0]["heading"] == "Supervision and licences"


@pytest.mark.parametrize(("sentence_", "left"), [
    (f"As the table below shows, {BANK[0].lower()}{BANK[1:]}", BANK), (f"{BANK[:-1]}, as shown above.", BANK), (f"{BANK[:-1]} (see the table below).", BANK),
    ("The Bank supervises the following banks:", BANK), ("These three rules bind commercial banks.", BANK), ("The table shows what the Bank supervises.", BANK), ("The Bank supervises them as follows.", BANK),
    ("The Bank supervises banks in the following year.", "The Bank supervises banks in the following year."), (BANK, BANK),
    ("The Bank supervises banks above all.", "The Bank supervises banks above all.")])
def test_no_sentence_points_to_what_was_cut(run: Kept, sentence_: str, left: str) -> None:  # noqa: F811
    ids = ready(run)
    cut = table((["Banks", "4321"], ids[BANK]), (["Licences", "4322"], ids[BANK]))
    body = sections(run, ("Matter", [text_block(sentence(FINE, ids[FINE]), sentence(sentence_, ids[BANK])), cut]))
    assert told(body) == [FINE, left]


def test_where_nothing_was_cut_a_sentence_may_point(run: Kept) -> None:  # noqa: F811
    ids = ready(run)
    body = sections(run, ("Matter", [text_block(sentence("As the table below shows, the Bank supervises commercial banks.", ids[BANK])), table((["Fine", "1,500 lari"], ids[FINE]))]))
    assert told(body) == ["As the table below shows, the Bank supervises commercial banks."]


def test_a_sentence_that_leans_on_one_that_was_cut_gives_way_to_its_plain_statement(run: Kept) -> None:  # noqa: F811
    ids = ready(run)
    body = sections(run, ("Matter", [text_block(sentence(FALSE, ids[BANK]), sentence("It may withdraw a licence.", ids[POWER]), sentence("It is a fine.", ids[FINE]))]))
    assert told(body)[0] == POWER, "\"It\" stood for a bank that is gone"


def test_what_gives_way_and_stands_there_already_is_said_once_and_nothing_is_lost(run: Kept) -> None:  # noqa: F811
    ids = ready(run)
    body = sections(run, ("Matter", [text_block(sentence(BANK, ids[BANK]), sentence("The Bank supervises the following banks:", ids[BANK]), sentence(FALSE, ids[BANK]))]))
    shown = {i for e in body["in_short"] for i in e["rests_on"]} | {i for s in body["sections"] for b in s["blocks"] for e in b["sentences"] for i in e["rests_on"]} | {i for q in body["plain"] for s in q["statements"] for i in s["rests_on"]}
    assert told(body) == [BANK] and shown == {*ids.values()} and ASSETS[:-1] in also(body)


# ── 3. the ways of searching ───────────────────────────────────────────────────────────────────────────────────────
SITE = "site:bank.example capital"


@pytest.mark.parametrize(("searches", "country", "left"), [
    ([], "Georgia", (gaps.IN_ENGLISH, gaps.IN_THE_LANGUAGE, gaps.AT_THE_SITE)), (["deposit fund size", LOCAL, SITE], "Georgia", ()), (["deposit fund size", LOCAL], "Georgia", (gaps.AT_THE_SITE,)),
    ([LOCAL, "site:bank.example"], "Georgia", (gaps.IN_ENGLISH,)), (["deposit fund size", SITE], "Georgia", (gaps.IN_THE_LANGUAGE,)), (["deposit fund size", SITE], "Ireland", ()),
    (["deposit fund website: bank"], "Ireland", (gaps.AT_THE_SITE,)), (["site: the bank"], "Ireland", (gaps.AT_THE_SITE,))])
def test_the_ways_a_figure_was_not_searched_for(searches: list[str], country: str, left: tuple[str, ...]) -> None:
    assert gaps.ways_left(searches, country) == left


@pytest.mark.parametrize(("figure", "searches", "is_open"), [
    ("the size", ["deposit fund size", "deposit fund assets", LOCAL], True), (None, ["deposit fund size", "deposit fund assets", LOCAL], False), ("the size", ["deposit fund size", SITE, LOCAL], False)])
def test_a_figure_is_called_not_found_only_after_all_three(figure: str | None, searches: list[str], is_open: bool) -> None:
    q = {"id": "q1", "main": True, "figure": figure}
    ran = [gaps.Session(["q1"], [{"question": "q1", "searches": searches}], searches)]
    assert [g.question for g in gaps.after([q], [], ran, "Georgia")] == (["q1"] if is_open else [])


def test_not_covered_says_which_way_was_not_gone(run: Kept) -> None:  # noqa: F811
    marked(run.folder, "q6", figure="the number of licensed insurers")
    ids = ready(run)
    run.write(text((BANK, ids[BANK])))
    assert f"Matter 5 (the figure sought: the number of licensed insurers; no search {report._listed([gaps.IN_ENGLISH, gaps.IN_THE_LANGUAGE, gaps.AT_THE_SITE])} was named for it)" in a.missing(page(run.row()))
    assert said and statement  # the names the other files share


# ── the reasons of "Not covered" are said only when they are so (the two reviews of Part 1) ─────────────────────────
DATED = "The minimum charter capital of a bank is 100 billion soums from 1 April 2024."
RATIO = "The capital adequacy ratio of a commercial bank shall be at least 15%."
RATIO_OF = "The capital adequacy ratio of a commercial bank shall be at least 15% of its risk-weighted assets."


def line_of(body: dict[str, Any], n: int) -> str:
    [line] = [x for x in a.missing(body) if x == f"Matter {n}" or x.startswith(f"Matter {n} (")]
    return line


def test_the_date_is_not_called_missing_when_the_entry_shown_holds_one(run: Kept) -> None:  # noqa: F811
    marked(run.folder, "q4", figure="the minimum charter capital of a bank")
    quoted = [a.quote(2, a.Q_RUSSIAN, "The minimum size of a bank's charter capital is 100 billion soums from 1 April 2024.")]
    ids = ready(run, {**FOUND, "q4": [{**statement("q4", DATED, 2), "quotes": quoted}]})
    body = sections(run, ("Matter", [text_block(sentence(DATED, ids[DATED]))]))
    assert line_of(body, 3) == f"Matter 3 ({report.NOT_CONFIRMED})" and report.NO_DATE not in json.dumps(body["not_covered"])
    assert "Matter 3" in body["partial"]["partly"]  # and it is not called answered either


@pytest.mark.parametrize("asked", ["the maximum number of licensed commercial banks", "the limit a bank may lend to one borrower", "the number of licences the bank withdrew",
                                   "the fee for a licence of a commercial bank"])
def test_another_amount_of_the_question_s_own_statement_is_not_its_figure(run: Kept, asked: str) -> None:  # noqa: F811
    """The statement gives a ratio; the question asks for a number of things or an amount of money. Its date is not what is missing."""
    marked(run.folder, "q2", figure=asked)
    ids = ready(run, {**FOUND, "q2": [statement("q2", RATIO, quoted=a.Q_RATIO, level="law")]})
    body = sections(run, ("Matter", [text_block(sentence(RATIO, ids[RATIO]))]))
    assert line_of(body, 1).startswith(f"Matter 1 (no figure of today was found: {asked}")


@pytest.mark.parametrize("asked", ["the number of commercial banks", "the number of banks breaching the capital ratio", "the amount of capital of a commercial bank",
                                   "the total assets of commercial banks"])
def test_a_figure_of_another_kind_does_not_stand_in_another_part(run: Kept, asked: str) -> None:  # noqa: F811
    """A "number of" needs a counted thing of that kind, an amount of money a currency: a ratio that shares the words is neither."""
    marked(run.folder, "q6", figure=asked)
    ids = ready(run, {**FOUND, "q2": [statement("q2", RATIO_OF, quoted=a.Q_RATIO, level="law")]})
    body = sections(run, ("Matter", [text_block(sentence(RATIO_OF, ids[RATIO_OF]))]))
    assert line_of(body, 5).startswith(f"Matter 5 (the figure sought: {asked}") and report.ELSEWHERE not in json.dumps(body["not_covered"])


@pytest.mark.parametrize(("asked", "is_there"), [
    ("the capital adequacy ratio of a commercial bank", True), ("the ratio of capital to the risk-weighted assets of a commercial bank", True),
    ("the number of commercial banks", False)])
def test_a_ratio_stands_in_another_part_for_a_question_that_asks_a_ratio(run: Kept, asked: str, is_there: bool) -> None:  # noqa: F811
    marked(run.folder, "q6", figure=asked)
    ids = ready(run, {**FOUND, "q2": [statement("q2", RATIO_OF, quoted=a.Q_RATIO, level="law")]})
    body = sections(run, ("Matter", [text_block(sentence(RATIO_OF, ids[RATIO_OF]))]))
    assert (line_of(body, 5) == f"Matter 5 ({report.ELSEWHERE})") is is_there


@pytest.mark.parametrize(("asked", "text", "kind"), [
    ("the number of commercial banks", "It licensed 12 commercial banks.", True), ("the number of commercial banks", "Commercial banks | 12", True),
    ("the number of commercial banks", "Commercial banks hold 12% of the assets.", False), ("the number of commercial banks", "Commercial banks paid 12 million lari.", False),
    ("the number of commercial banks", "The 12 branches of commercial banks.", False), ("the number of commercial banks", "Commercial banks were counted in 2024.", False),
    ("the capital ratio", "The capital ratio is 15%.", True), ("the capital ratio", "The capital is 15 million lari.", False), ("the share of state banks", "State banks hold 40 per cent.", True),
    ("the minimum capital of a bank", "The minimum capital is 100 billion soums.", True), ("the minimum capital of a bank", "The minimum capital is 15% of assets.", False),
    ("the size of the capital requirement", "A bank holds 15% of its risk-weighted assets.", True), ("the level of non-performing loans", "Non-performing loans | 3.1%", True), ("the capital buffer", "The buffer is 2.5%.", True),
    ("the number of commercial banks", "The number of commercial banks was 38 in January.", True), ("the number of commercial banks", "The number of branches was 38 in January.", False),
    ("the term of an appeal", "An appeal takes 30 days.", True), ("the minimum capital of a bank", "The minimum capital was set in 2024.", False)])
def test_the_kind_of_amount_a_figure_asks_for(asked: str, text: str, kind: bool) -> None:
    wanted = {report._plain_word(word) for word in report._WORD.findall(asked) if len(word) > 2} - report._NO_MARK
    assert report._is_of_the_kind(asked, text, (), wanted) is kind


def test_a_search_that_was_made_is_not_called_not_made(run: Kept) -> None:  # noqa: F811
    """The sessions searched in English, in the language and at the site, and named none of it for this question: nobody knows
    that it was "not searched", only that no such search was named for it."""
    from tests.test_research_rounds import searched
    marked(run.folder, "q2", figure="the number of banks fined")
    for name in ("reading-1", "reading-2", "reading-3", "reading-4", "reading-5"):
        searched(run.folder, name, "number of banks fined Georgia", "site:bank.gov.ge fines banks", LOCAL)
    ids = ready(run)
    body = sections(run, ("Matter", [text_block(sentence(BANK, ids[BANK]))]))
    assert "not searched" not in json.dumps(body["not_covered"])
    assert line_of(body, 1).endswith(f"; no search {report._listed([gaps.IN_ENGLISH, gaps.IN_THE_LANGUAGE, gaps.AT_THE_SITE])} was named for it)")


# ── the small points of the two reviews: more pointers, "They" in the next block, the cap of "More" ──────────────────
@pytest.mark.parametrize(("sentence_", "left"), [
    ("Table 1 shows what the Bank supervises.", BANK), ("Below is a list of what the Bank supervises.", BANK), ("The Bank supervises the above banks.", BANK),
    (f"{BANK[:-1]} (see the section on licences).", BANK), (f"As mentioned, {BANK[0].lower()}{BANK[1:]}", BANK), ("The Bank supervises the banks named above.", "The Bank supervises the banks."),
    (f"{BANK[:-1]}; see the table of licences.", BANK),
    # and what points to nothing stays
    ("The Bank supervises banks listed below the national level.", "The Bank supervises banks listed below the national level."),
    ("The Bank supervises banks with assets above the average.", "The Bank supervises banks with assets above the average."),
    ("The Bank supervises banks as described in the law.", "The Bank supervises banks as described in the law."),
    ("The Bank supervises commercial banks: it may inspect them.", "The Bank supervises commercial banks: it may inspect them.")])
def test_the_pointers_the_review_named_do_not_stay_either(run: Kept, sentence_: str, left: str) -> None:  # noqa: F811
    ids = ready(run)
    cut = table((["Banks", "4321"], ids[BANK]), (["Licences", "4322"], ids[BANK]))
    body = sections(run, ("Matter", [text_block(sentence(FINE, ids[FINE]), sentence(sentence_, ids[BANK])), cut]))
    assert told(body) == [FINE, left]


def test_they_at_the_head_of_the_next_block_does_not_stand_for_what_was_cut(run: Kept) -> None:  # noqa: F811
    ids = ready(run)
    body = sections(run, ("Matter", [text_block(sentence(BANK, ids[BANK]), sentence(FALSE, ids[BANK])), text_block(sentence("They may lose a licence.", ids[POWER]))]))
    assert told(body) == [BANK, POWER]
    body = sections(run, ("Matter", [text_block(sentence(FINE, ids[FINE])), table((["Banks", "4321"], ids[BANK])), text_block(sentence("These include commercial banks.", ids[BANK]))]))
    assert told(body) == [FINE, BANK]


def test_they_at_the_head_of_a_block_stays_where_nothing_before_it_was_cut(run: Kept) -> None:  # noqa: F811
    ids = ready(run)
    body = sections(run, ("Matter", [text_block(sentence(BANK, ids[BANK])), text_block(sentence("They may lose a licence.", ids[POWER]))]),
                    ("Fines", [text_block(sentence(FINE, ids[FINE]), sentence(FALSE, ids[BANK]))]), ("Licences", [text_block(sentence("They may lose a licence.", ids[POWER]))]))
    assert told(body) == [BANK, "They may lose a licence.", FINE, "They may lose a licence."]  # a cut in one section is none of the next


def test_more_holds_no_more_lines_than_the_page_takes() -> None:
    page_reads = (Path(__file__).parent.parent / "web" / "lib" / "research.ts").read_text(encoding="utf-8")
    assert f"strings(raw.lines, 0, {report.MOST_LINES}, 300), strings(raw.more, 0, {report.MOST_MORE}, 300)" in page_reads and report.MOST_LINE <= 300
    lines = [f"line {n}" for n in range(75)]
    assert report._at_most(lines[:60], 60) == lines[:60]
    assert report._at_most(lines, 60) == [*lines[:59], "and 16 more that are not listed here"]


def test_not_covered_is_cut_to_what_the_page_takes(run: Kept, monkeypatch: pytest.MonkeyPatch) -> None:  # noqa: F811
    ids = ready(run)
    whole = sections(run, ("Matter", [text_block(sentence(BANK, ids[BANK]))]))["not_covered"]["more"]
    assert len(whole) > 3
    monkeypatch.setattr(report, "MOST_MORE", 3)
    more = sections(run, ("Matter", [text_block(sentence(BANK, ids[BANK]))]))["not_covered"]["more"]
    assert more == [*whole[:2], f"and {len(whole) - 2} more that are not listed here"]
