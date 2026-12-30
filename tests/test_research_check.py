"""The check of a Research report (ADR-0116 §5; REQ-2505, REQ-2506, REQ-2515; AC-2504 to AC-2509, AC-2520; PLAN-0016 T2).
The names in quotes are the cases of the plan's §2a."""

from __future__ import annotations

import copy
import dataclasses
import inspect
import re
from typing import Any

import pytest

from ingest.research import check, form, review
from ingest.research import text as t
from ingest.research.check import Part, Record, Refused
from tests import research_answers as a


def report(given: dict[str, Any], record: Record | None = None) -> check.Report:
    return check.check_reading(given, record or a.record(), a.OVERVIEW)


def first(given: dict[str, Any], record: Record | None = None) -> dict[str, Any]:
    return report(given, record).statements[0]


def refusal(given: Any, record: Record | None = None, request: check.Request = a.OVERVIEW) -> str:
    with pytest.raises(Refused) as caught:
        check.check_reading(given, record or a.record(), request)
    assert caught.value.reason in form.REFUSALS
    return caught.value.reason


def rules(given: dict[str, Any], record: Record | None = None) -> list[str]:
    """The rules the first statement of the law session broke, whatever became of the report."""
    try:
        found = report(given, record)
    except Refused as exc:
        assert exc.reason == "too_many_failed" and exc.report is not None
        found = exc.report
    return [p.removeprefix("s1: ") for p in found.problems if p.startswith("s1: ")]


# ── a good report ──────────────────────────────────────────────────────────────────────────────────────────────────
def test_a_good_report_passes_whole():
    good = a.answers(a.power(), assessments=(a.grade(),))
    found = report(good)
    assert (found.failed, found.total, len(found.statements)) == (0, 24, 24)
    assert found.statements[0]["row"]["article"] == "Article 15" and found.statements[0]["press"] is False


def test_the_same_answers_give_the_same_ids_and_are_not_changed():
    given = a.answers(a.power(), assessments=(a.grade(),))
    before = copy.deepcopy(given)
    assert report(given).statements == report(given).statements and given == before


# ── documents and quotes ───────────────────────────────────────────────────────────────────────────────────────────
def test_number_never_given():
    assert rules(a.answers({**a.power(), "documents": [9]})) == ["document not read"]
    assert rules(a.answers({**a.power(), "quotes": [a.quote(9, a.Q_POWER)]})) == ["document not read"]


def test_number_from_another_session():
    rec = a.record()
    only_sector = [p for p in rec.parts if not (p.session == "law" and p.document == 3)]
    given = a.answers(a.statement("p2", "The sector is large.", 3, a.Q_FIGURE))
    assert rules(given, dataclasses.replace(rec, parts=only_sector)) == ["document not read"]
    assert first(given)["documents"] == [3]


def with_law_parts(*pieces: tuple[int, int]) -> Record:
    """The law session read only these places of document 1."""
    rec = a.record()
    parts = [p for p in rec.parts if not (p.session == "law" and p.document == 1)]
    return dataclasses.replace(rec, parts=[*parts, *(Part("law", 1, i, a.LAW[i:j]) for i, j in pieces)])


def test_quote_never_read_and_part_of_another_session():
    at = a.LAW.index("Article 15-1")
    assert rules(a.answers(a.power()), with_law_parts((at, len(a.LAW)))) == ["quotation not read"]


def test_quote_across_a_gap_and_touching_parts():
    middle = a.LAW.index("licence of a commercial")
    assert first(a.answers(a.power()), with_law_parts((0, middle), (middle, len(a.LAW))))["row"]["article"] == "Article 15"
    assert first(a.answers(a.power()), with_law_parts((0, middle + 9), (middle, len(a.LAW))))
    assert rules(a.answers(a.power()), with_law_parts((0, middle), (middle + 3, len(a.LAW)))) == ["quotation not read"]
    # what stands on both sides of a gap is not one passage, even when it reads like one
    gap = a.LAW.index("the licence of a commercial")
    joined = a.answers(a.statement("p2", "The Bank acts.", quoted=a.Q_POWER.replace("withdraw the licence", "withdraw licence")))
    assert rules(joined, with_law_parts((0, gap), (gap + 4, len(a.LAW)))) == ["quotation not read"]


@pytest.mark.parametrize("altered", [
    a.Q_POWER.replace("may", "must"), a.Q_FINE.replace("1,500", "2,500"), a.Q_RATIO.replace("15%", "5%"),
    a.Q_FINE[a.Q_FINE.index("500 lari"):], a.Q_POWER[1:]])
def test_an_altered_quote_leaves_its_statement_out(altered: str):
    assert rules(a.answers(a.statement("p2", "The Bank acts.", quoted=altered))) == ["quotation not read"]


def test_a_quote_cut_at_a_number_at_the_edge_of_what_was_read():
    at = a.LAW.index("1,500 lari") + 2  # the part begins inside "1,500"
    quoted = "500 lari for each day of the breach."
    read = with_law_parts((0, a.LAW.index("Article 15.")), (at, len(a.LAW)))
    assert rules(a.answers(a.statement("p2", "The Bank acts.", quoted=quoted)), read) == ["quotation not read"]
    assert report(a.answers(a.statement("p2", "The Bank acts.", quoted=quoted[4:])), read).problems == ["s1: short quote"]


FINE = "Banks pay a fine of up to 1,500 lari for each day; the court may raise it to 1 500 000 lari in a year at most."


def run_of(start: int, end: int, whole: bool = False) -> check._Run:
    """What is left of a piece of FINE that was read from `start` to `end`."""
    edges = {"whole_start": t.whole_at(FINE, start), "whole_end": t.whole_at(FINE, end)} if whole else {}
    rec = Record({1: check.Document(1, "https://law.example/1", "Law", "official", len(FINE))}, [Part("law", 1, start, FINE[start:end], **edges)])
    return check._Read(rec, "law").runs[1][0]


@pytest.mark.parametrize(("start", "gone", "kept"), [
    (FINE.index("1,500") + 1, "500 lari", "for each day"), (FINE.index("1,500") + 2, "500", "lari for each day"),
    (FINE.index("1 500 000") + 1, "500 000 lari", "in a year"), (FINE.index("1 500 000") + 2, "500", "lari in a year"),
    (FINE.index("anks"), "anks", "pay a fine")])
def test_a_token_cut_at_the_start_is_not_read(start: int, gone: str, kept: str):
    """C7: a piece that begins inside "1,500" does not hold "500 lari"."""
    run = run_of(start, len(FINE))
    assert not run.places(gone) and run.places(kept)
    assert not {"500", "500000"} & t.long_numbers(run.folded)


@pytest.mark.parametrize(("end", "gone", "kept"), [
    (FINE.index("1,500") + 1, "up to 1", "a fine of up to"), (FINE.index("1,500") + 4, "up to 1,50", "a fine of up to"),
    (FINE.index("1 500 000") + 5, "raise it to 1 500", "may raise it to"), (FINE.index("1 500 000") + 6, "to 1 500", "may raise it to"),
    (FINE.index("court") + 3, "the cou", "for each day; the")])
def test_a_token_cut_at_the_end_is_not_read(end: int, gone: str, kept: str):
    run = run_of(0, end)
    assert not run.places(gone) and run.places(kept)


def test_an_edge_between_words_loses_nothing_when_the_reader_says_so():
    start, end = FINE.index("the court"), FINE.index(" in a year")
    assert run_of(start, end, whole=True).flat == "the court may raise it to 1 500 000 lari"
    assert run_of(start, end).flat == "court may raise it to 1 500 000"
    assert not t.whole_at(FINE, FINE.index("500 lari")) and not t.whole_at(FINE, FINE.index("500 000"))
    assert not t.whole_at(FINE, FINE.index("ourt")) and t.whole_at(FINE, 0) and t.whole_at(FINE, len(FINE))


def test_a_field_does_not_stand_in_a_cut_number():
    at = a.LAW.index("1,500 lari") + 1
    read = with_law_parts((0, a.LAW.index("Article 15.")), (at, len(a.LAW)))
    s = a.statement("p4", "A fine is due.", quoted="500 lari for each day of the breach. The capital adequacy ratio", row=a.row(value="500 lari"))
    assert rules(a.answers(s), read) == ["quotation not read"]
    assert check.check_reading(a.answers(a.statement("p2", "The fine is 500 lari.")), read, a.OVERVIEW).problems == ["s1: numbers"]


def test_spaces_quotation_marks_and_dashes_are_letter_forms():
    given = a.answers(a.statement("p2", "The Bank acts.", quoted="The  Bank supervises\ncommercial banks and other\u00a0credit institutions"))
    assert first(given)["id"] == "s1"


def test_one_word_quote():
    assert rules(a.answers(a.statement("p2", "The Bank acts.", quoted="The Bank supervises"))) == ["short quote"]


# ── numbers, translations, absence ─────────────────────────────────────────────────────────────────────────────────
def test_a_number_no_cited_part_holds_leaves_the_statement_out():
    found = report(a.answers(a.statement("p2", "The Bank supervises 34 banks.")))
    assert found.statements[0]["id"] == "s2" and (found.failed, found.problems) == (1, ["s1: numbers"])


def test_number_only_in_an_unread_part():
    given = a.answers(a.statement("p2", "An appeal is open for 30 days."))
    assert first(given)["id"] == "s1"
    assert check.check_reading(given, with_law_parts((0, a.LAW.index("Article 15-1"))), a.OVERVIEW).problems == ["s1: numbers"]


def translated(translation: str | None) -> dict[str, Any]:
    return a.answers(a.statement("p2", "The least capital is set by law.", 2, quotes=[a.quote(2, a.Q_RUSSIAN, translation)]))


def test_translation_changes_the_amount():
    assert rules(translated("The least charter capital of a bank is 100 billion soums from 1 April 2024.")) == []
    assert rules(translated("The least charter capital of a bank is 10 billion soums from 1 April 2024.")) == ["numbers of a translation"]
    assert rules(translated(None)) == ["no translation"]


def test_a_translation_says_absent_only_when_the_original_does():
    assert "absence wording" in rules(translated("There is no law on capital: 100 billion soums from 1 April 2024."))


@pytest.mark.parametrize("text", [
    "Such a law does not exist.", "There is no deposit insurance law.", "The country has no resolution framework.",
    "There are currently no rules on this.", "The law doesn't exist.", "No such authority was named.",
    "No separate law governs crypto-assets.", "The framework is absent.", "ასეთი კანონი არ არსებობს.", "ქვეყანას კანონი არ აქვს."])
def test_absence_forms(text: str):
    assert t.says_absent(text)


@pytest.mark.parametrize("text", [
    "The country does not have a deposit insurance law.", "Banks do not have any such framework.", "It didn't have a resolution regime.",
    "No deposit insurance exists in Armenia.", "No bridge bank has ever existed.", "There is no deposit insurance.",
    "The country has no deposit insurance.", "The country lacks a resolution regime.", "Armenia has no resolution or insolvency framework.",
    "The country has no supervisory authority.", "The market works without any law.",
    "There is not yet a deposit insurance law in Armenia.", "There is at present no deposit insurance law.",  # F6
    "ქვეყანას არ აქვს დეპოზიტების დაზღვევის (deposit insurance) სისტემა.", "ქვეყანას ფონდი (fund) არ აქვს.",
    "There has never been a deposit insurance law.", "There is, for now, no such fund.", "There are in Armenia no rules on this.",
    "ქვეყანას არ აქვს დაზღვევის კანონი.", "ქვეყანას არ აქვს დეპოზიტების დაზღვევის სისტემა.", "ქვეყანას კანონი არ გააჩნია.",
    "არ არსებობს ასეთი წესი.", "ქვეყანას არ ჰქონდა რეზოლუციის ჩარჩო."])
def test_more_absence_forms(text: str):
    """C5: these passed."""
    assert t.says_absent(text)


@pytest.mark.parametrize("text", [
    "Branches do not have the right to take deposits.", "A branch has no right to lend.",  # an ordinary prohibition
    # F3: what a law provides, or a condition it sets, is no claim that something does not exist
    "The supervisor has no power to remove a director.", "A person who does not have a licence may not take deposits.",
    "A director must have no criminal record.", "The Bank may act when a bank lacks capital.", "Banks lack a recovery plan.",
    "The supervisor has no authority to remove a director.", "A bank that does not have a licence under the law pays a fine.",
    "A person who does not have the funds to pay is insolvent.", "A bank does not have an insurance licence.",
    "There is a rule that no bank may lend to itself.", "There is not only a fine but also a ban.", "There are banks with no branch.",
    "ბანკს არ აქვს უფლებამოსილება, გაათავისუფლოს დირექტორი.", "პირს არ აქვს კანონით გათვალისწინებული ლიცენზია.",
    "The Bank does not have to approve it.", "The change has no effect on deposits.", "The lack of capital is a ground for withdrawal.",
    "A bank no longer pays the fee.", "ბანკს არ აქვს უფლება, გასცეს სესხი.", "ბანკს არ აქვს აქტივები უცხოეთში."])
def test_more_of_what_is_no_absence_form(text: str):
    assert not t.says_absent(text)


@pytest.mark.parametrize(("text", "stated", "english"), [
    ("Die Aufsicht kann in diesem Fall an die Bank eine Anordnung richten", "de", False),
    ("Die Aufsicht kann in diesem Fall an die Bank eine Anordnung richten", None, False),
    # F5: clear words of the text come before what the page states; the page decides only where the words do not
    ("Die Aufsicht kann in diesem Fall an die Bank eine Anordnung richten", "en", False),
    ("Banken müssen jederzeit ausreichende Eigenmittel sowie Liquidität halten", "en", False),
    ("La Banque peut retirer la licence dans les cas prévus par la loi", "en", False),
    ("La Banca puede retirar la licencia de los bancos en los casos previstos", "en", False),
    ("The bank and the authority may agree on this", "de", True), ("The bank and the authority may agree on this", "ka", True),
    ("Банк вправе отозвать лицензию", "en", False), ("ბანკს შეუძლია ლიცენზიის გაუქმება", "en", False),
    ("Capital adequacy 12.5% 14.1% 15.0%", "de", False), ("The Bank may withdraw a licence when a breach is proved", "de", True),
    ("The bank and the authority may agree on this", "en-GB", True), ("The bank and the authority may agree on this", None, True),
    ("Capital adequacy 12.5% 14.1% 15.0%", "en", True), ("Capital adequacy 12.5% 14.1% 15.0%", None, False)])
def test_what_counts_as_english(text: str, stated: str | None, english: bool):
    """C6: "in" and "an" are German words too."""
    assert t.is_english(text, stated) is english


@pytest.mark.parametrize("text", [
    "Open evil.xyz now", "See kun.news/2026", "See Cba.AM.", "See kun.news today.", "See lawbook.example/a.",  # F9
    "Open cba.am now.", "Open bddk.gov.tr now.", "See Cba.am.", "See WWW.NBG.GOV.GE", "Open lex.uz/docs", "See bank-x.co.uk.", "See банк.рф now."])
def test_every_dotted_host_is_an_address(text: str):
    """C9: a list of endings missed most countries."""
    assert not t.is_plain(text)


@pytest.mark.parametrize("text", [
    "The U.S. rule applies, i.e. the act.", "E.g. banks, see No. 5 and Art. 7.", "A rate of 3.5 or 1.250,50.", "Banco X S.A. and Y N.V. agreed.",
    "Paragraph 15.a and 3.bis apply.", "It ended at 5 p.m. on Monday.", "The breach.The bank pays.", "Under the law.In 2024 it changed.",
    "Reg.no. 12345 of the bank.", "Org.nr 556036-0793 of the bank.", "It holds a licence.Bank means a company.", "S.A./N.V. and and/or",  # F7
    "Law no.5 and art.15 apply.", "See Art.no 5 of the law.", "Dr.Smith vs.the bank", "Dated 25.dec.2024"])
def test_a_full_stop_makes_no_address(text: str):
    assert t.is_plain(text)


@pytest.mark.parametrize("text", [
    "A deposit insurance law was not found.", "The Bank may not lend to a bank.", "Notice is given within ten days.",
    "The Bank shall not exceed the limit.", "ასეთი კანონი ვერ მოიძებნა.", "კანონი არ არის სავალდებულო."])
def test_what_is_no_absence_form(text: str):
    assert not t.says_absent(text)


def test_absence_wording_leaves_the_statement_out():
    assert rules(a.answers(a.statement("p2", "A law on this does not exist."))) == ["absence wording"]


def test_half_may_be_left_out_and_not_one_more():
    """The owner's order of 2026-12-28: a bad statement costs that statement; before it, 1 in 10 refused the report."""
    good = report(a.answers(filler=24)).total
    bad = [a.statement("p2", "A law on this does not exist.")] * good
    found = report(a.answers(*bad, filler=24))
    assert (found.total, found.failed, len(found.statements)) == (2 * good, good, good)
    assert refusal(a.answers(*bad, bad[0], filler=24)) == "too_many_failed"


def test_one_bad_statement_of_each_kind_costs_that_statement_only():
    bad = [a.statement("p2", "The Bank acts.", quoted=a.Q_POWER.replace("may", "must")), {**a.power(), "documents": [9]},
           a.statement("p2", "See <b>this</b>."), a.statement("p2", "The Bank supervises 34 banks.", quoted="The Bank supervises")]
    found = report(a.answers(*bad))
    assert (found.failed, found.fields, found.lines, found.dropped_links) == (4, 0, 0, 0)
    assert found.rules == {"quotation not read": 1, "document not read": 1, "plain text": 1, "short quote": 1, "numbers": 1}  # two rules, one statement
    assert not {"s1", "s2", "s3", "s4"} & {s["id"] for s in found.statements} and len(found.statements) == found.total - 4
    assert [(s["id"], s["rules"]) for s in found.left_out] == [
        ("s1", ["quotation not read"]), ("s2", ["document not read"]), ("s3", ["plain text"]), ("s4", ["short quote", "numbers"])]


def test_fields_lines_and_links_are_counted_apart_and_are_no_part_of_the_limit():
    wrong = a.statement("p4", "A fine is due.", quoted=a.Q_FINE, row=a.row(value="2,500 lari"))
    given = a.answers(*(copy.deepcopy(wrong) for _ in range(14)), filler=2)  # far more than half of the statements
    given["law"].update(links=[1, 9, 9], not_found=["a law, which does not exist", "the 2025 report"])
    found = report(given)
    assert (found.failed, found.fields, found.lines, found.dropped_links) == (0, 14, 1, 1)
    assert found.links == [1] and found.not_found == ["the 2025 report"] and not found.left_out


def test_what_the_log_says_is_fixed_words_and_numbers():
    given = a.answers(a.statement("p2", "SECRET 98765 does not exist."), a.statement("p4", "A fine is due.", quoted=a.Q_FINE, row=a.row(value="2,500 lari")))
    given["law"]["links"] = [9]
    found = report(given)
    assert check.counted(found) == [
        f"statements given {found.total}, left out 1", "counted apart: table fields not established 1, not-found lines left out 0, links dropped 1",
        "rule broken, absence wording: 1", "rule broken, field value: 1", "rule broken, numbers: 1"]


def test_every_rule_of_the_check_has_its_plain_words():
    """A rule without them would break the closed list of the first report it stands in."""
    source = inspect.getsource(check)
    named = {check.TABLE_QUOTE, check.QUOTE_NOT_READ, check.DOCUMENT_NOT_READ, check.PLAIN_TEXT, check.BASIS, check.LENGTH, check.NOT_GEORGIAN,
             check.OTHER_QUESTION, check.OTHER_NAME, check.PRESS_NOT_SAID, check.TABLE_SHAPE, check.EXCLUSIVE, check.NO_FIGURE, check.NO_LAW, check.RANK, check.NOT_LATIN, check.NOT_SERVED, check.POINTS,
             check.ANSWER_SHAPE, check.CHECK_STOPPED}
    named |= set(re.findall(r'broken(?:\.append\(| = \[)"([^"]+)"', source)) | {"row rests on press", "field article", "field value", "field date"}
    assert set(form.RULES) == named


# ── "Left out by the check" ────────────────────────────────────────────────────────────────────────────────────────
def test_the_closed_list_holds_what_was_left_out_and_nothing_else_does():
    invented = a.Q_POWER.replace("may", "must")
    given = a.answers(a.statement("p4", "The Bank must act at once.", quoted=invented, row=a.row("Withdrawal", value="1,500 lari")), {**a.power(), "documents": [9]},
                      a.statement("p2", "See <b>this</b>."), law(date="4 May 1999"))
    found = report(given)
    stored = check.body(found, a.record())
    listed = stored["left_out"]
    assert listed["heading"] == "Left out by the check" and listed["note"].startswith("Not reliable")
    altered, unread, markup, number = listed["statements"]
    assert (altered["id"], altered["text"], altered["documents"], altered["quotes"]) == ("s1", "The Bank must act at once.", [1], [a.quote(1, invented)])
    assert altered["part"] == form.part("p4")["en"] and altered["rules"] == ["Its quotation does not stand, word for word, in what was read."]
    assert altered["fields"] == [f"{form.COLUMNS['name']['en']}: Withdrawal", f"{form.COLUMNS['value']['en']}: 1,500 lari"]
    assert unread["documents"] == [1] and unread["rules"] == ["It names a document that was not read for it."]  # 9 was never opened: it is not named
    assert markup["text"].startswith("Its words are not kept") and markup["quotes"] == [] and "<b>" not in str(stored)
    assert number["fields"] == ["Law on the National Bank · 4 May 1999"]
    rest = str({**stored, "left_out": None})
    assert "must act at once" not in rest and invented not in rest
    assert stored["check_notice"] == f"The check by code: {found.total} statements given, 4 left out."
    clean = check.body(report(a.answers(a.power())), a.record())
    assert clean["left_out"] is None and clean["check_notice"] is None


def test_markup_in_a_quotation_is_not_kept_either():
    given = a.answers(a.statement("p2", "The Bank acts.", quoted="The <b>list</b> of banks is public and is renewed every month."))
    [only] = check.body(report(given), a.record())["left_out"]["statements"]
    assert only["quotes"] == [] and only["text"].startswith("Its words are not kept")


def test_a_title_the_model_wrote_falls_with_its_row():
    """S1 and S2 of the review of 2026-12-28: the row stays in its table, and its title is the model's own words."""
    request = check.Request("comparison", standards=("good-practice",))
    for title in ("A <b>bold</b> practice", "Principle 7 rated largely compliant"):
        given = a.comparison()
        given["comparison-1"]["statements"][0]["requirement"]["title"] = title
        for n, s in enumerate(s for session in given.values() for s in session["statements"] if s["requirement"]["title"] != title):
            s["requirement"]["title"] = f"Practice {chr(97 + n)}"
        found = check.check_reading(given, a.COMPARISON_RECORD, request)
        stored = check.body(found, a.COMPARISON_RECORD)
        assert found.failed == 1 and title not in str({**stored, "left_out": None}) and "<b>" not in str(stored)


def test_a_long_invented_quotation_is_cut_in_the_list():
    given = a.answers(a.statement("p2", "The Bank acts.", quoted="invented words " * 90))
    [only] = check.body(report(given), a.record())["left_out"]["statements"]
    assert len(only["quotes"][0]["text"]) == check.MAX_LEFT_OUT_QUOTE + 1 and only["quotes"][0]["text"].endswith("…")


def test_neither_the_reviewer_nor_the_editor_is_given_what_was_left_out():
    found = report(a.answers(a.statement("p2", "The Bank must act at once.", quoted=a.Q_POWER.replace("may", "must"))))
    for given in (review.material(found, "overview"), review.editor_draft(found)):
        assert "at once" not in str(given) and "Bank must" not in str(given) and "'s1'" not in str(given)


def test_a_part_that_lost_all_its_statements_says_so():
    given = a.answers({**law(), "quotes": [a.quote(1, "The Bank supervises")]})
    parts = {p["id"]: p for p in check.body(report(given), a.record())["parts"]}
    assert not parts["p6"]["statements"] and parts["p6"]["missing"] == ["No statement of this part passed the check."] and not parts["p7"]["missing"]
    # one that passed and was removed by the reviewer makes the sentence untrue
    found = report(given)
    found.removed.append({**found.statements[0], "part": "p6"})
    assert not next(p for p in check.body(found, a.record())["parts"] if p["id"] == "p6")["missing"]


def test_a_document_only_a_left_out_statement_names_is_no_source_of_the_report():
    stored = check.body(report(a.answers(a.statement("p2", "An act is planned in 34 days.", 4, a.Q_PRESS))), a.record())
    assert {d["number"]: d["listed"] for d in stored["documents"]} == {1: True, 4: False} | {
        d["number"]: True for d in stored["documents"] if d["number"] not in (1, 4)}


def test_a_row_of_a_comparison_that_fell_stands_as_not_established_and_is_counted_once():
    found = compared(KA3=a.requirement(3, quoted=a.Q_POWER.replace("may", "must")))
    assert found.failed == 1 and len(found.statements) == 12 and [s["id"] for s in found.left_out] == ["s3"]
    assert found.statements[2]["requirement"]["mark"] == form.NOT_ESTABLISHED and found.statements[2]["text"] == ""


# ── the tables ─────────────────────────────────────────────────────────────────────────────────────────────────────
def field(part: str, quoted: str, document: int = 1, **fields: str) -> tuple[dict[str, Any], check.Report]:
    s = a.statement(part, "The rule is stated in the source.", document, quoted, row=a.row(**fields))
    sessions = {"law": lambda: a.answers(s), "sector": lambda: a.answers(sector=(s,)), "assessments": lambda: a.answers(assessments=(s,))}
    found = report(sessions[form.part(part)["writer"]]())
    return next(x for x in found.statements if x["row"]), found


@pytest.mark.parametrize(("value", "stands"), [
    ("1,500 lari", True), ("up to 1,500 lari", True), ("500 lari", False), ("1,500", False), ("2,500 lari", False), ("1,500 USD", False)])
def test_amount_not_in_quote(value: str, stands: bool):
    row, found = field("p4", a.Q_FINE, value=value)
    assert (row["row"]["value"] == value) is stands and (found.failed, found.fields) == (0, 0 if stands else 1)


def test_5_in_15():
    assert field("p5", a.Q_RATIO, value="15%")[0]["row"]["value"] == "15%"
    assert field("p5", a.Q_RATIO, value="5%")[0]["row"]["value"] is None


@pytest.mark.parametrize(("value", "quote", "stands"), [
    ("$500", "a fine of $500 million is due", False), ("$500 million", "a fine of $500 million is due", True),
    ("500 lari", "a fine of 1 500 lari is due", False), ("5 lari", "the result was -5 lari", False),
    ("5 banks", "there are 5 banks here", True), ("0.5%", "a fee of 10.5% is due", False)])
def test_a_field_stands_whole(value: str, quote: str, stands: bool):
    assert t.field_stands(value, quote) is stands


def test_a_figure_needs_its_date():
    good = field("p8", a.Q_FIGURE, 3, value="250 billion lari", date="December 2025")[0]["row"]
    assert (good["value"], good["date"]) == ("250 billion lari", "December 2025")
    bad, found = field("p8", a.Q_FIGURE, 3, value="250 billion lari", date="December 2024")
    assert bad["row"]["date"] is None and (found.failed, found.fields) == (0, 1)


def test_an_honest_empty_field_is_no_failure():
    row, found = field("p4", a.Q_FINE, value="could not be established")
    assert row["row"]["value"] is None and found.failed == 0


@pytest.mark.parametrize(("article", "quoted", "stands"), [
    ("Article 15", a.Q_POWER, True), ("15", a.Q_POWER, True), ("15(2)", a.Q_POWER.replace("(2)", ""), True),
    ("Article 14", a.Q_POWER, False),  # "article far from quote"
    ("Article 40", a.Q_POWER + ", as Article 40 provides.", False),  # "article only cross-referenced"
    ("Article 15-1", a.Q_POWER, False), ("Article 15", "A decision under this law may be appealed to the court within 30 days", False),
    ("Article 15-1", "A decision under this law may be appealed to the court within 30 days", True)])
def test_article_far_from_quote(article: str, quoted: str, stands: bool):
    row, found = field("p3", quoted, article=article)
    assert (row["row"]["article"] == article) is stands and (found.failed, found.fields) == (0, 0 if stands else 1)


def test_headings_in_other_languages_and_references_at_a_line_start():
    folded = t.fold("Статья 7. Капитал\nმუხლი 12¹. საჯარიმო\n15-modda. Litsenziya\nArticle 9 of the Law applies.\nArticle 10\nText")
    assert [n for _, n in t.headings(folded)] == ["7", "12-1", "15", "10"]


@pytest.mark.parametrize(("lines", "found"), [
    ("Article 10\n(1) The Bank may act.", ["10"]), ("§ 10\n(1) The Bank may act.", ["10"]), ("Article 10\nIn the event of a breach", ["10"]),
    ("Article 15-1\n(1) An appeal is open.", ["15-1"]), ("Article 15a\n(1) An appeal is open.", ["15a"]), ("Article 15a. Appeals", ["15a"]),
    ("Article 15.\n1. The Bank acts.", ["15"]), ("მუხლი 12¹\n1. ბანკი", ["12-1"]),
    # references, also when the line ends inside one
    ("as said in\nArticle 10\nof this Law and in", []), ("Article 10 (1) of the Law", []), ("Article 15-1, 16 and 17 apply", []),
    ("Article 15a of the Law", [])])
def test_a_heading_stands_alone_on_its_line(lines: str, found: list[str]):
    """F1: the text on the next line hid the heading, and "Article 15-1" was read as 15."""
    assert [n for _, n in t.headings(t.fold(lines))] == found


def test_the_article_whose_text_begins_on_the_next_line():
    law = "Article 9. Tasks\nThe Bank supervises banks.\nArticle 10\n(1) The Bank may withdraw the licence of a bank that breaches this law.\n"
    documents = {**a.record().documents, 5: check.Document(5, "https://law.example/5", "Law", "official", len(law), "en")}
    rec = Record(documents, [*a.record().parts, Part("law", 5, 0, law)])
    for article, stands in (("Article 10", True), ("Article 9", False)):
        s = a.statement("p3", "The Bank may withdraw a licence.", 5, "The Bank may withdraw the licence of a bank that breaches this law.",
                        row=a.row(article=article))
        assert (report(a.answers(s), rec).statements[0]["row"]["article"] == article) is stands


def own_text(text: str, language: str, statement: str, translation: str | None = None, **more: Any) -> check.Report:
    """One statement that quotes the whole of one document of its own."""
    documents = {**a.record().documents, 5: check.Document(5, "https://law.example/5", "Law", "official", len(text), language)}
    s = a.statement("p2", statement, 5, quotes=[a.quote(5, text, translation)], **more)
    return check.check_reading(a.answers(s), Record(documents, [*a.record().parts, Part("law", 5, 0, text)]), a.OVERVIEW)


@pytest.mark.parametrize(("text", "language", "translation"), [
    ("Die Aufsicht hat keine Befugnis, ein Mitglied des Vorstands abzuberufen.", "de", "The supervisor has no power to remove a member of the board."),
    ("Банк не имеет полномочий отстранять директора банка от должности.", "ru", "The Bank has no power to remove a director of a bank."),
    ("Das Land hat kein System der Einlagensicherung für Banken.", "de", "The country has no system of deposit insurance for banks."),
    ("Страна не имеет системы страхования вкладов в банках.", "ru", "The country has no system of deposit insurance in banks."),
    ("Le pays n'a pas de système de garantie des dépôts bancaires.", "fr", "The country does not have a system of bank deposit insurance."),
    ("El país no tiene un sistema de seguro de depósitos bancarios.", "es", "The country does not have a system of bank deposit insurance."),
    ("Il paese non ha un sistema di garanzia dei depositi bancari.", "it", "The country does not have a system of bank deposit insurance."),
    ("Statul nu are un sistem de garantare a depozitelor bancare.", "ro", "The state does not have a system of bank deposit insurance."),
    ("ქვეყანას არ აქვს დეპოზიტების დაზღვევის სისტემა ბანკებისთვის.", "ka", "The country has no deposit insurance system for banks.")])
def test_a_translation_may_say_what_the_original_says(text: str, language: str, translation: str):
    """F2: the originals' forms were fewer than the English ones. The statement may say it too: it is what the source says."""
    assert own_text(text, language, translation, translation).problems == []


@pytest.mark.parametrize("said", [
    "The supervisor has no power to remove a director of a commercial bank.", "A person who does not have a licence may not take deposits.",
    "A director of a commercial bank must have no criminal record.", "The Bank may act when a commercial bank lacks capital."])
def test_what_a_law_provides_passes_with_its_quote(said: str):
    assert own_text(said, "en", said).problems == []


def test_an_absence_needs_a_quote_that_says_the_same():
    claim = "The country does not have a deposit insurance law."
    assert own_text("The country does not have a deposit insurance law today.", "en", claim).problems == []
    assert rules(a.answers(a.statement("p2", claim))) == ["absence wording"]
    # nor is a translation that says more than its original
    assert not t.absence_is_quoted(claim, [("Das Land regelt die Einlagensicherung.", "The country has no deposit insurance law.")])
    # a quote that denies something else is no ground for it
    assert own_text("There is no fee for an appeal against a decision of the Bank.", "en", claim).problems == ["s1: absence wording"]
    german = "Die Aufsicht hat keine Befugnis, ein Mitglied des Vorstands abzuberufen."
    assert own_text(german, "de", claim, "The supervisor has no power to remove a member of the board.").problems == ["s1: absence wording"]


def test_what_a_quote_denied_may_be_repeated_in_the_conclusions_and_in_georgian():
    said = "The country has no deposit insurance system for the clients of banks."
    found = own_text(said, "en", said)
    given = [s["id"] for s in found.statements]
    concluded = check.check_conclusions({"sentences": [{"text": said, "rests_on": ["s1"]}, {"text": said, "rests_on": ["s2"]}]}, found, given)
    assert [k["id"] for k in concluded.conclusions] == ["k1"]
    texts = [{"id": i, "text": "ქვეყანას არ აქვს დეპოზიტების დაზღვევის (deposit insurance) სისტემა." if i in ("s1", "k1") else "ბანკი მოქმედებს.", "gap": None}
             for i in check.to_translate(concluded)]
    after = check.check_georgian({"texts": texts}, concluded)
    assert "ქვეყანას" in after.statements[0]["text"] and not [p for p in after.problems if p.startswith("s1")]


# ── a web address inside a quote (F7) ──────────────────────────────────────────────────────────────────────────────
def test_a_host_in_a_quote_costs_its_statement_only():
    quoted = "The list of banks stands at nbg.gov.ge and is renewed every month."
    assert own_text(quoted, "en", "The list is public.").problems == ["s1: web address in a quote"]
    # the model's own words
    assert own_text("The list of banks is public and is renewed every month.", "en", "The list stands at nbg.gov.ge.").problems == ["s1: plain text"]
    for worse in ("The list of banks stands at https://nbg.gov.ge and is renewed.", "The list of banks stands at www.nbg.ge and is renewed.",
                  "The <b>list</b> of banks is public and is renewed every month."):
        assert own_text(worse, "en", "The list is public.").problems == ["s1: plain text"]
    german = "Die Liste der Banken wird jeden Monat erneuert und ist öffentlich."
    # a translation brings in no address of its own
    assert own_text(german, "de", "The list is public.", "The list of banks at evil.xyz is renewed every month and is public.").problems == ["s1: plain text"]


def test_a_quote_with_a_number_of_a_register_stands():
    assert own_text("The bank (Reg.no. 12345) holds a licence.Bank means a company.", "en", "The bank holds a licence.").problems == []


# ── a field at its quote's place (F10) ─────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize(("source", "stop", "value", "stands"), [
    ("For each breach of this article a fine of $500 million is due.", "$500", "$500", False),
    ("For each breach of this article a fine of $500 is due at once.", "$500", "$500", True),
    ("For each breach of this article the bank pays a rate of USD 15 per cent.", "USD 15", "USD 15", False),
    ("For each breach of this article a fine of $500 million is due.", "million", "$500 million", True)])
def test_a_field_is_read_with_the_words_after_its_quote(source: str, stop: str, value: str, stands: bool):
    quoted = source[:source.index(stop) + len(stop)]
    documents = {**a.record().documents, 5: check.Document(5, "https://law.example/5", "Law", "official", len(source), "en")}
    s = a.statement("p4", "A breach is punished with a fine.", 5, quoted, row=a.row(value=value))
    found = report(a.answers(s), Record(documents, [*a.record().parts, Part("law", 5, 0, source)]))
    assert (found.statements[0]["row"]["value"] == value) is stands and (found.failed, found.fields) == (0, 0 if stands else 1)


# ── grades ─────────────────────────────────────────────────────────────────────────────────────────────────────────
def graded(**row: str | None) -> tuple[dict[str, Any], check.Report]:
    s = a.grade()
    s["row"].update(row)
    found = report(a.answers(assessments=(s,)))
    return next(x for x in found.statements if x["part"] == "p9")["row"], found


def test_an_official_grade_carries_its_assessment():
    row, found = graded(grade="MNC")
    assert (row["grade"], row["assessment"], found.failed) == ("Materially non-compliant", "Document 3", 0)


@pytest.mark.parametrize("wrong", [
    {"grade": "Largely compliant"},  # "largely claimed, materially non-compliant quoted"
    {"date": None}, {"edition": None},  # "grade without assessment date or edition"
    {"edition": "April 2024"}, {"date": "June"},  # "edition not in the document"
    {"principle": "8"}, {"grade": "Good"}])
def test_a_grade_that_does_not_hold_is_not_shown(wrong: dict[str, str | None]):
    row, found = graded(**wrong)
    assert row["grade"] is None and "assessment" not in row and found.failed == 0
    assert found.fields == 3 - list(wrong.values()).count(None)  # the grade, its date and its edition, those that were given


def test_no_free_text_stands_in_the_official_table():
    """C1: with no grade given, the model's own grade stood in the principle's cell, with a date and an edition."""
    row, found = graded(grade=None, principle="7 - Largely compliant", date="June 2025", edition="any")
    assert [row[f] for f in ("grade", "principle", "date", "edition")] == [None] * 4 and (found.failed, found.fields) == (0, 3)
    row, found = graded(grade=None)
    assert [row[f] for f in ("grade", "principle", "date", "edition")] == [None, "7", None, None] and found.failed == 0
    row, _ = graded(principle="7 - Largely compliant")
    assert row["principle"] is None and row["grade"] is None
    assert graded(principle="Principle 7")[0]["grade"] == "Materially non-compliant"


@pytest.mark.parametrize(("article", "stands"), [
    ("Article 15, rated largely compliant", False), ("Article 15 does not exist", False), ("compliant 15", False),
    ("Article 15(2)", True), ("Article 15, paragraph 2", True), ("Art. 15", True), ("§ 15", True), ("15", True)])
def test_an_article_is_a_number_and_nothing_else(article: str, stands: bool):
    assert (field("p3", a.Q_POWER, article=article)[0]["row"]["article"] == article) is stands


@pytest.mark.parametrize("fields", [
    {"title": "Law on the National Bank, rated largely compliant"}, {"version": "there is no newer version"},
    {"text_date": "graded LC"}])
def test_the_word_rules_hold_for_a_laws_fields(fields: dict[str, str]):
    assert report(a.answers(law(**fields))).failed == 1


def test_grade_from_press_or_an_official_site_is_not_a_grade():
    for label in ("press", "official"):
        rec = a.record()
        documents = {**rec.documents, 3: dataclasses.replace(rec.documents[3], label=label)}
        found = report(a.answers(assessments=(a.grade(),)), dataclasses.replace(rec, documents=documents))
        assert next(x for x in found.statements if x["row"])["row"]["grade"] is None


@pytest.mark.parametrize(("quote", "grade"), [
    ("Assessment of Principle 7 Materially Non- Compliant", (7, "Materially non-compliant")),
    ("7 MNC", (7, "Materially non-compliant")), ("7. Major acquisitions MNC", None),
    ("Principle 8 Largely Compliant, Principle 9 Compliant", None),  # "two principles in one quote"
    ("Principle 8 Largely Compliant or Compliant", None), ("Principles 7 and 8 Compliant", None),
    ("Principle 16 is important", None), ("Principle 3 Non-Compliant", (3, "Non-compliant"))])
def test_two_principles_in_one_quote(quote: str, grade: tuple[int, str] | None):
    assert t.quoted_grade(quote) == grade


@pytest.mark.parametrize("before", ["not", "not fully", "not yet", "never", "isn't", "partly not", "hardly", "cannot be called"])
@pytest.mark.parametrize("name", ["compliant", "largely compliant", "materially non-compliant", "non-compliant", "not applicable"])
def test_a_negated_grade_is_no_grade(before: str, name: str):
    """C4: "not compliant" was read as "Compliant"."""
    assert t.quoted_grade(f"Principle 7: the authority is {name}.") is not None
    assert t.quoted_grade(f"Principle 7: the authority is {before} {name}.") is None


@pytest.mark.parametrize("said", [
    "partly compliant", "partially compliant", "nearly compliant", "less than compliant", "compliant with the essential criteria",
    "not compliant with the essential criteria", "neither compliant nor sound",
    # F4: a negation farther back in the clause, and a weakened "non-compliant"
    "said to have not been found to be compliant", "not, in the view of the assessors, compliant", "no longer compliant", "far from compliant",
    "largely non-compliant", "partly non-compliant", "largely (or partly) non-compliant", "almost entirely non-compliant",
    "materially compliant", "almost largely compliant"])
def test_what_only_sounds_like_the_grade_compliant(said: str):
    assert t.quoted_grade(f"Principle 7: the authority is {said}.") is None


@pytest.mark.parametrize(("quote", "grade"), [
    ("Principle 7: the authority has not been found to be compliant", None), ("Principle 7 is largely (or partly) non-compliant", None),
    ("Principle 7 is materially non-compliant", "Materially non-compliant"), ("Principle 7 is non-compliant", "Non-compliant"),
    ("The rules did not change. Principle 7 is compliant", "Compliant"), ("Principle 7 was not met in 2008 but is now compliant", "Compliant")])
def test_a_negation_reaches_through_its_clause_and_no_farther(quote: str, grade: str | None):
    assert t.quoted_grade(quote) == (grade and (7, grade))


@pytest.mark.parametrize("text", [
    "Principle 7 received MNC.", "The grade for Principle 7 is MNC.", "Principle 7 got a C.", "Principle 7: NC", "Principle 7 is N/A.",
    "The IMF found Principle 7 non-compliant.", "The IMF found the supervisor non-compliant.", "Assessors rated the system compliant.",
    "The World Bank calls the regime not compliant."])
def test_a_grade_in_prose_is_seen_in_every_part(text: str):
    """C2: short forms and "found Principle 7 non-compliant" went unseen."""
    assert t.grade_words(text, strict=False) and t.grade_words(text, strict=True)


@pytest.mark.parametrize("text", [
    "Banks issue letters of credit (LC).", "Non-compliant banks pay a fine.", "A bank must stay compliant.", "The rule is not applicable to branches.",
    "Tier 1 capital, class C, was raised.", "Citibank NA opened a branch.", "Annex C lists the limits."])
def test_ordinary_words_are_no_grade(text: str):
    assert not t.grade_words(text, strict=False)


@pytest.mark.parametrize("text", ["Principle 7 rests on Annex C.", "Principle 7 speaks of vitamin C and Tier C capital.", "The C class of Principle 7."])
def test_a_lone_c_counts_only_where_it_is_a_grade(text: str):
    assert not t.grade_words(text, strict=True)


def test_grade_in_prose_and_own_finding_with_grade_word():
    claimed = a.statement("p10", "The country is largely compliant.", 3, a.Q_FIGURE)
    assert report(a.answers(assessments=(claimed,))).failed == 1
    said = {**a.grade(), "text": "Principle 7 was graded materially non-compliant."}
    assert report(a.answers(assessments=(said,))).failed == 0
    for text in ("Principle 8 was graded materially non-compliant.", "The country is materially non-compliant.",
                 "Principles 7 and 8 were graded materially non-compliant.", "Principle 7 was graded largely compliant.",
                 "Principle 7 is not materially non-compliant."):  # C3: the principle's number was not compared
        found = report(a.answers(assessments=({**said, "text": text},)))
        assert found.failed == 1 and not [s for s in found.statements if s["part"] == "p9"]
    # only the statement whose own row passed may say it: not another part, not a row without its date
    elsewhere = a.statement("p10", "Principle 7 was graded materially non-compliant.", 3, a.Q_GRADE)
    assert report(a.answers(assessments=(elsewhere,))).failed == 1
    undated = {**copy.deepcopy(said), "row": {**said["row"], "date": None}}
    assert not [s for s in report(a.answers(assessments=(undated,))).statements if s["part"] == "p9"]
    assert not t.grade_words("Banks that are non-compliant pay a fine.", strict=False)
    assert t.grade_words("The system was rated LC.", strict=False) == {"Largely compliant"}


# ── press, laws, plain text ────────────────────────────────────────────────────────────────────────────────────────
def test_press_part_and_press_marked():
    in_part = a.statement("p12", "A new act is planned.", 4, a.Q_PRESS)
    assert report(a.answers(sector=(in_part,))).failed == 0
    assert report(a.answers(sector=(a.statement("p12", "The Bank acts."),))).failed == 1
    assert first(a.answers(a.statement("p2", "A new act is planned.", 4, a.Q_PRESS)))["press"] is True


def test_a_row_resting_only_on_press_has_no_field():
    row, found = field("p5", a.Q_PRESS, 4, value="act in 2027")
    assert row["row"]["value"] is None and (found.failed, found.fields) == (0, 1)


def test_a_row_is_judged_by_what_it_quotes():
    """C8: naming an official document beside a press quote kept the figure and showed no press mark."""
    s = a.statement("p5", "An act is planned.", 4, a.Q_PRESS, documents=[1, 4], row=a.row(value="act in 2027"))
    found = report(a.answers(sector=(s,)))
    row = next(x for x in found.statements if x["row"])
    assert row["row"]["value"] is None and row["press"] is True and (found.failed, found.fields) == (0, 1)
    # an official quote beside it does not lend its weight to a figure that only the press quote holds
    both = {**copy.deepcopy(s), "quotes": [a.quote(1, a.Q_LAW), a.quote(4, a.Q_PRESS)]}
    found = report(a.answers(sector=(both,)))
    row = next(x for x in found.statements if x["row"])
    assert row["row"]["value"] is None and row["press"] is False and (found.failed, found.fields) == (0, 1)


def test_a_principle_resting_only_on_press_does_not_stand_in_the_official_table():
    s = a.statement("p9", "A new act is planned.", 4, a.Q_PRESS, row=a.row(principle="7"))
    found = report(a.answers(assessments=(s,)))
    row = next(x for x in found.statements if x["row"])["row"]
    assert row["principle"] is None and (found.failed, found.fields, found.problems) == (0, 1, ["s22: row rests on press"])


def test_a_not_found_entry_holds_no_grade_and_no_claim():
    """F8: these lines are printed too."""
    given = a.answers()
    given["assessments"]["not_found"] = ["the 2025 report", "the reason why Principle 8 was graded Largely compliant", "a law, which does not exist"]
    found = report(given)
    assert found.not_found == ["the 2025 report"] and (found.failed, found.lines) == (0, 2)
    given["assessments"]["not_found"] = ["the list at evil.xyz"]
    assert (report(given).not_found, report(given).lines) == ([], 1)


def law(**fields: str | None) -> dict[str, Any]:
    entry = {"title": "Law on the National Bank", "date": None, "version": None, "read": "original", "text_date": None, **fields}
    return a.statement("p6", "The law sets up the Bank.", law=entry)


def test_a_law_read_only_as_a_translation_carries_a_warning():
    assert first(a.answers(law()))["law"]["warning"] is False
    assert first(a.answers(law(read="official translation")))["law"]["warning"] is True
    assert rules(a.answers(law(date="4 May 1999"))) == ["numbers"]
    assert rules(a.answers({**law(), "law": None})) == ["no law named"]


@pytest.mark.parametrize("text", [
    "See <b>this</b>.", "See [the law](x).", "**Strong** words.", "Open https://example.org/x now.", "Open www.example.org now.",
    "Open nbg.gov.ge now.", "Hidden\u200bmark.", "An &lt;b&gt; mark.", "![x] picture", "Write to a@b.org."])
def test_markup_and_addresses_leave_the_statement_out(text: str):
    assert rules(a.answers(a.statement("p2", text))) == ["plain text"]


@pytest.mark.parametrize("text", [
    "What a bank keeps on file: names and dates.", "The data: capital and liquidity.", "A ratio of < 5% and/or a fine.",
    "Banks & insurers; see Art. 5.", "The U.S. rule, i.e. the act."])
def test_ordinary_sentences_are_plain(text: str):
    assert t.is_plain(text)


def test_an_answer_of_another_shape_or_none_refuses():
    given = a.answers()
    assert refusal({**given, "sector": None}) == "no_answer"
    assert refusal({k: v for k, v in given.items() if k != "sector"}) == "no_answer"
    assert refusal({**given, "sector": {**given["sector"], "more": 1}}) == "shape"
    assert refusal({**given, "law": a.answer({**a.power(), "part": "p8"})}) == "shape"


# ── the comparison ─────────────────────────────────────────────────────────────────────────────────────────────────
def compared(**changed: dict[str, Any]) -> check.Report:
    return check.check_reading(a.comparison(**changed), a.COMPARISON_RECORD, a.STANDARD)


def test_twelve_rows_each_with_one_mark():
    found = compared()
    assert [s["requirement"]["id"] for s in found.statements] == [f"KA{n}" for n in range(1, 13)]
    assert found.statements[2]["requirement"]["title"] == "Requirement 3" and found.failed == 0
    assert found.statements[2]["row"]["article"] == "Article 15"


@pytest.mark.parametrize("wrong", [2, 13])
def test_a_requirement_twice_or_unknown_refuses(wrong: int):
    assert refusal(a.comparison(KA3=a.requirement(wrong)), a.COMPARISON_RECORD, a.STANDARD) == "comparison_rows"


def test_a_mark_without_an_official_quote_is_not_established():
    for weak in (a.requirement(3, quotes=[]), a.requirement(3, document=4, quoted=a.Q_PRESS, row=None)):
        found = compared(KA3=weak)
        assert found.statements[2]["requirement"]["mark"] == form.NOT_ESTABLISHED
    assert compared(KA3=a.requirement(3, form.NOT_ESTABLISHED)).statements[2]["requirement"]["mark"] == form.NOT_ESTABLISHED


def test_a_failed_comparison_row_stays_in_its_table():
    found = compared(KA3=a.requirement(3, text="The country is largely compliant."))
    assert len(found.statements) == 12 and found.failed == 1
    assert found.statements[2]["text"] == "" and found.statements[2]["requirement"]["mark"] == form.NOT_ESTABLISHED


def test_a_comparison_has_one_table_for_each_standard_with_its_columns():
    """C12: the stored table had no headings, and two standards would have shared one."""
    sessions = tuple(f"comparison-{n}" for n in range(1, 7))
    rows = a.STANDARD.requirements["fsb-key-attributes"]
    request = check.Request("comparison", "ka", ("fsb-key-attributes", "basel-core-principles"),
                            {"fsb-key-attributes": rows, "basel-core-principles": rows})
    once = a.comparison()
    given = {s: copy.deepcopy(once[f"comparison-{n % 3 + 1}"]) for n, s in enumerate(sessions)}
    rec = a.record(sessions)
    stored = check.body(check.check_reading(given, rec, request), rec)
    assert [p["id"] for p in stored["parts"]] == ["c1", "c2", "c2", "c3", "c4"]
    first, second = stored["parts"][1:3]
    assert (first["standard"], second["standard"]) == request.standards
    assert first["heading"].endswith(form.STANDARDS["fsb-key-attributes"]["ka"]) and first["heading"] != second["heading"]
    assert [s["id"] for s in first["statements"]] == [f"s{n}" for n in range(1, 13)] and len(second["statements"]) == 12
    assert first["columns"] == [form.COLUMNS[c]["ka"] for c in ("requirement", "law_says", "article", "mark", "gap", "source")]
    assert stored["marks"]["partly"] == form.MARKS["partly"]["ka"]


def test_general_good_practice_is_marked_chosen_by_the_ai():
    request = check.Request("comparison", standards=(check.GOOD_PRACTICE,))
    given = a.comparison()
    for n, s in enumerate(s for x in given.values() for s in x["statements"]):
        s["requirement"].update(id=None, title=f"Practice {'x' * (n + 1)}")
    found = check.check_reading(given, a.COMPARISON_RECORD, request)
    assert {s["requirement"]["chosen_by_ai"] for s in found.statements} == {True}
    assert found.statements[0]["requirement"]["id"] == "gp-1"
    given["comparison-1"]["statements"][0]["requirement"]["title"] = None
    assert refusal(given, a.COMPARISON_RECORD, request) == "comparison_rows"


# ── conclusions ────────────────────────────────────────────────────────────────────────────────────────────────────
def conclude(*sentences: tuple[str, list[str]], given: list[str] | None = None) -> check.Report:
    found = report(a.answers(a.power(), assessments=(a.grade(),)))
    answer = {"sentences": [{"text": text, "rests_on": ids} for text, ids in sentences]}
    return check.check_conclusions(answer, found, given if given is not None else [s["id"] for s in found.statements])


def why_not(*sentences: tuple[str, list[str]], given: list[str] | None = None) -> list[str]:
    """The rules the last sentence broke. It costs that sentence, never the report."""
    found = conclude(*sentences, given=given)
    last = f"k{len(sentences)}"
    assert last not in [k["id"] for k in found.conclusions] and found.failed == 0 and found.sentences_out >= 1
    return [p.removeprefix(f"{last}: ") for p in found.problems if p.startswith(f"{last}: ")]


def test_a_conclusion_rests_on_statements_it_was_given():
    assert conclude(("The Bank may withdraw a licence.", ["s1"])).conclusions == [
        {"id": "k1", "text": "The Bank may withdraw a licence.", "rests_on": ["s1"]}]
    assert why_not(("The Bank acts.", ["s99"])) == ["basis of a conclusion"]
    assert why_not(("The Bank acts.", ["s2"]), given=["s1"]) == ["basis of a conclusion"]  # "dropped statement in a conclusion"


def test_a_conclusion_adds_no_number_no_absence_and_no_grade():
    good = ("The Bank may withdraw a licence.", ["s1"])
    for text, rule in (("The Bank withdrew 34 licences.", "numbers"), ("A law does not exist.", "absence wording"),
                       ("The country is largely compliant.", "grade in prose"), ("See <b>this</b>.", "plain text")):
        assert [k["id"] for k in conclude(good, (text, ["s1"])).conclusions] == ["k1"]
        assert why_not((text, ["s1"])) == [rule]


def test_a_conclusion_repeats_a_grade_with_its_own_principle():
    found = report(a.answers(a.power(), assessments=(a.grade(),)))
    row = next(s["id"] for s in found.statements if s["part"] == "p9")
    good = ("The Bank may withdraw a licence.", ["s1"])
    assert len(conclude(good, ("Principle 7 was graded materially non-compliant.", [row])).conclusions) == 2
    for text in ("Principle 8 was graded materially non-compliant.", "The country is materially non-compliant."):
        assert len(conclude(good, (text, [row])).conclusions) == 1


def test_conclusion_too_long():
    assert conclude(("word " * 125, ["s1"]), ("word " * 125, ["s1"]))
    assert why_not(("word " * 125, ["s1"]), ("word " * 126, ["s1"])) == ["length of the conclusions"]
    # what follows and fits still stands
    assert [k["id"] for k in conclude(("word " * 125, ["s1"]), ("word " * 126, ["s1"]), ("word " * 125, ["s1"])).conclusions] == ["k1", "k3"]


def test_a_report_without_one_good_conclusion_is_stored_and_says_so():
    stored = check.body(conclude(("The Bank withdrew 34 licences.", ["s1"])), a.record())
    assert stored["parts"][0]["sentences"] == [] and stored["parts"][0]["missing"] == ["No sentence of the conclusions passed the check."]
    assert stored["check_notice"] == "Sentences of the conclusions: 1 given, 1 left out."
    [only] = stored["left_out"]["statements"]
    assert only["id"] == "k1" and only["part"] == stored["parts"][0]["heading"] and only["text"] == "The Bank withdrew 34 licences."


# ── Georgian ───────────────────────────────────────────────────────────────────────────────────────────────────────
def georgian(changes: dict[str, str], drop: str | None = None) -> check.Report:
    found = conclude(("The Bank may withdraw a licence.", ["s1"]))
    texts = [{"id": i, "text": changes.get(i, "ბანკი ზედამხედველობს კომერციულ ბანკებს."), "gap": None}
             for i in check.to_translate(found) if i != drop]
    return check.check_georgian({"texts": texts}, found)


def test_georgian_prose_replaces_the_english_and_nothing_else():
    found = georgian({"s1": "ბანკს შეუძლია ლიცენზიის გაუქმება."})
    assert found.statements[0]["text"] == "ბანკს შეუძლია ლიცენზიის გაუქმება."
    assert found.statements[0]["quotes"][0]["text"] == a.Q_POWER and found.statements[0]["row"]["article"] == "Article 15"


def test_a_mostly_non_georgian_statement_is_left_out_and_a_missing_one_refuses():
    after = georgian({"s2": "The Bank may withdraw the ლიცენზია."})
    assert after.problems == ["s2: not Georgian"] and after.failed == 1
    with pytest.raises(Refused) as caught:
        georgian({}, drop="s1")
    assert caught.value.reason == "georgian"
    assert georgian({"s2": "იხილეთ <b>ეს</b>."}).problems == ["s2: plain text"]


def test_a_glossary_term_carries_its_english():
    assert georgian({"s2": "დროებით ბანკს (bridge bank) ზედამხედველობს ბანკი."}).failed == 0
    assert georgian({"s2": "დროებით ბანკს ზედამხედველობს ბანკი."}).problems == ["s2: term without its English"]


def test_georgian_keeps_the_numbers_and_the_absence_rule():
    assert georgian({"s2": "ბანკი ზედამხედველობს 34 ბანკს."}).problems == ["s2: numbers of a translation"]
    assert georgian({"s2": "ასეთი კანონი არ არსებობს."}).problems == ["s2: absence wording"]


def broken_georgian(found: check.Report, changes: dict[str, str]) -> list[str]:
    texts = [{"id": i, "text": changes.get(i, "ბანკი ზედამხედველობს კომერციულ ბანკებს."), "gap": None} for i in check.to_translate(found)]
    after = check.check_georgian({"texts": texts}, found)
    assert not set(changes) & {x["id"] for x in (*after.statements, *after.conclusions)}
    return after.problems


def test_the_georgian_pass_adds_no_grade():
    """C10: a grade the English statement did not hold came in with the Georgian text."""
    found = conclude(("The Bank may withdraw a licence.", ["s1"]))
    assert "s2: grade in prose" in broken_georgian(found, {"s2": "ქვეყანა შეფასდა როგორც largely compliant."})
    assert "k1: grade in prose" in broken_georgian(found, {"k1": "პრინციპმა 7 მიიღო MNC."})


def test_a_georgian_conclusion_is_counted_again():
    found = conclude(("The Bank may withdraw a licence.", ["s1"]))
    assert broken_georgian(found, {"k1": "სიტყვა " * 251}) == ["k1: length of the conclusions"]
    assert georgian({"k1": "სიტყვა " * 250}).conclusions


# ── the stored body ────────────────────────────────────────────────────────────────────────────────────────────────
def test_the_fourteen_parts_stand_in_order_with_the_notes():
    given = a.answers(a.power(), a.statement("p2", "A new act is planned.", 4, a.Q_PRESS),
                      a.statement("p2", "The least capital is set by law.", 2,
                                  quotes=[a.quote(2, a.Q_RUSSIAN, "The least capital of a bank is 100 billion soums from 1 April 2024.")]))
    given["law"].update(links=[4, 1], not_found=["The 2025 report", "It does not exist"])
    found = report(given)
    stored = check.body(found, a.record())
    assert [p["heading"] for p in stored["parts"]] == [p["en"] for p in form.parts("overview")]
    assert stored["notes"][0] == "This is an analysis, not a legal opinion."
    assert "the aim is 3,000 to 4,000" in stored["notes"][-1]  # "word note"
    assert stored["parts"][1]["statements"][-1]["press"] is True  # official sources first
    assert stored["parts"][12]["documents"] == [1, 4]
    last = " ".join(stored["parts"][13]["sentences"])
    assert "The 2025 report" in last and "A scanned decree" in last and "https://bank.example/2 refused" in last
    assert "exist" not in last
    assert [d["label_text"] for d in stored["documents"]] == ["Official", "Official", "International body", "Press, blog or other"]


# ── cases the review of pull request 232 asked for (C13) ──────────────────────────────────────────────────────────
def test_a_comparisons_conclusion_has_at_most_500_words():
    found = compared()
    ids = [s["id"] for s in found.statements]

    def conclusion(words: int) -> check.Report:
        texts = ["word " * 100] * (words // 100) + (["word " * (words % 100)] if words % 100 else [])
        return check.check_conclusions({"sentences": [{"text": x, "rests_on": ["s1"]} for x in texts]}, found, ids)

    assert len(conclusion(500).conclusions) == 5
    assert (len(conclusion(501).conclusions), conclusion(501).sentences_out) == (5, 1)


def test_a_georgian_body_has_the_forms_georgian_headings():
    request = check.Request("overview", "ka")
    stored = check.body(check.check_reading(a.answers(a.power()), a.record(), request), a.record())
    assert [p["heading"] for p in stored["parts"]] == [p["ka"] for p in form.parts("overview")]
    assert stored["notes"][0] == form.TEXTS["not_an_opinion"]["ka"]
    assert stored["parts"][2]["columns"] == [form.COLUMNS["name"]["ka"], form.COLUMNS["article"]["ka"]]


def test_the_note_on_length_stands_outside_3000_to_4000_words_only():
    def notes(words: int) -> list[str]:
        found = report(a.answers())
        found.conclusions = [{"id": "k1", "text": "word " * (words - check._word_count(found)), "rests_on": ["s1"]}]
        return [n for n in check.body(found, a.record())["notes"] if "the aim is" in n]

    assert [len(notes(n)) for n in (2_999, 3_000, 4_000, 4_001)] == [1, 0, 0, 1]
    assert "4001 words" in notes(4_001)[0]


def test_a_translation_keeps_the_month():
    dated = "Указ вступает в силу 25.04.2024 и действует до 31.12.2025 во всех банках."
    documents = {**a.record().documents, 5: check.Document(5, "https://law.example/5", "Decree", "official", len(dated), "ru")}
    rec = Record(documents, [*a.record().parts, Part("law", 5, 0, dated)])

    def broken(translation: str) -> list[str]:
        s = a.statement("p2", "The decree is in force.", 5, quotes=[a.quote(5, dated, translation)])
        return check.check_reading(a.answers(s), rec, a.OVERVIEW).problems

    assert broken("The decree enters into force on 25 April 2024 and holds until 31 December 2025 in all banks.") == []
    assert broken("The decree enters into force on 25 May 2024 and holds until 31 December 2025 in all banks.") == [
        "s1: numbers of a translation"]


def test_a_table_part_needs_a_row_and_prose_stands_only_beside_the_grades():
    assert rules(a.answers({**a.power(), "row": None})) == ["no row"]
    after = a.statement("p9", "The sector grew after the assessment.", 3, a.Q_FIGURE)
    assert report(a.answers(assessments=(after,))).failed == 0


def test_a_link_to_a_document_the_session_did_not_read_is_dropped():
    given = a.answers()
    given["law"]["links"] = [3]
    rec = a.record()
    unread = dataclasses.replace(rec, parts=[p for p in rec.parts if not (p.session == "law" and p.document == 3)])
    after = report(given, unread)
    assert report(given).links == [3] and after.links == [] and (after.dropped_links, after.failed) == (1, 0)


def test_the_georgian_pass_returns_a_gap_exactly_where_one_was():
    s = a.requirement(3)
    s["requirement"]["gap"] = "No term is set for the decision."
    found = compared(KA3=s)
    found = check.check_conclusions({"sentences": [{"text": "The Bank acts.", "rests_on": ["s1"]}]}, found, ["s1"])

    def translate(gaps: dict[str, str]) -> check.Report:
        return check.check_georgian({"texts": [{"id": i, "text": "ბანკი მოქმედებს კანონით.", "gap": gaps.get(i)}
                                               for i in check.to_translate(found)]}, found)

    assert translate({"s3": "ვადა დადგენილი არ არის."}).statements[2]["requirement"]["gap"] == "ვადა დადგენილი არ არის."
    for gaps in ({}, {"s3": "ვადა დადგენილი არ არის.", "s4": "ვადა დადგენილი არ არის."}):
        with pytest.raises(Refused) as caught:
            translate(gaps)
        assert caught.value.reason == "georgian"


def test_a_conclusion_falls_with_its_georgian_statement():
    found = conclude(("The Bank may withdraw a licence.", ["s1"]), ("The Bank supervises banks.", ["s2"]))
    texts = [{"id": i, "text": "ბანკი ზედამხედველობს 34 ბანკს." if i == "s2" else "ბანკი მოქმედებს კანონით.", "gap": None}
             for i in check.to_translate(found)]
    after = check.check_georgian({"texts": texts}, found)
    assert [k["id"] for k in after.conclusions] == ["k1"] and "s2" not in [s["id"] for s in after.statements]
    assert after.problems == ["s2: numbers of a translation", "k2: basis of a conclusion"] and (after.failed, after.sentences_out) == (1, 1)


def test_a_problem_never_repeats_the_answer():
    found = report(a.answers(a.statement("p2", "SECRET 98765 does not exist.")))
    assert found.failed == 1 and "SECRET" not in str(found.problems) and "98765" not in str(found.problems)
