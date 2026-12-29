"""PLAN-0017 T6, first half (SPEC-0026 REQ-2609 to REQ-2611, REQ-2622; AC-2610 to AC-2612): the five playbooks, their loader, the
sentence code puts together, and the proposal of a playbook. Every company and figure here is invented; the rules are broken on
purpose in a copy of the files. The formulas themselves are worked by hand in test_companies_measures.py."""

from __future__ import annotations

import json
import re
import shutil
from collections.abc import Callable
from decimal import Decimal
from pathlib import Path
from typing import Any

import pytest

from ingest.companies import industries, job, measures, playbooks, registry, sentences
from ingest.companies.figures import Figures
from ingest.companies.playbooks import CALCULATED, FOLDER, STATED, PlaybookError
from ingest.companies.registry import RegistryError
from tests.companies_made_up import REGISTRY, Y2024, Y2025, company, document, figures, five_years, year
from tests.companies_stand_ins import NAMES, NOW, Memory, Sec

FIXTURES = Path(__file__).parent / "fixtures"
SEEN = FIXTURES / "companies_playbooks.json"  # "playbook@version" → the fingerprint of its content
BOOKS = playbooks.load(REGISTRY)
INDUSTRIES = industries.load(REGISTRY)
FIVE = {"software", "retail", "semiconductors-and-hardware", "industrials-and-aerospace", "consumer-staples"}
Change = Callable[[dict[str, Any]], None]


def files(tmp_path: Path, change: Change, name: str = "software") -> Path:
    """A copy of the five files, one of them changed."""
    folder = tmp_path / "playbooks"
    shutil.copytree(FOLDER, folder)
    found = json.loads((folder / f"{name}.json").read_text(encoding="utf-8"))
    change(found)
    (folder / f"{name}.json").write_text(json.dumps(found), encoding="utf-8")
    return folder


def row(found: dict[str, Any], wanted: str) -> dict[str, Any]:
    [one] = [row for row in found["measures"] if row["id"] == wanted]
    return one


# ── the five files ─────────────────────────────────────────────────────────────────────────────────────────────────
def test_the_five_load_and_are_drafts() -> None:
    """The owner's word makes a file final: he has read it, and its day goes into read_by_owner. Then, and only then, it leaves this list."""
    assert set(BOOKS) == FIVE and {book.status for book in BOOKS.values()} == {"draft"}
    assert {book.mark for book in BOOKS.values()} == {"draft"}


def test_each_has_three_to_five_calculated_measures_and_says_which_wait() -> None:
    for book in BOOKS.values():
        assert 3 <= len(book.calculated) <= 5
        stated = [measure for measure in book.measures if measure.kind == STATED]
        assert stated and all("second half" in measure.waits and not measure.sentence for measure in stated)


def test_software_has_the_rule_of_40_plain_and_after_share_based_pay() -> None:
    first, second = BOOKS["software"].calculated[:2]
    assert (first.formula, second.id) == ("Revenue growth over one year plus free cash flow margin.", "rule_of_40_after_share_pay")
    assert REGISTRY.measures[first.id].expression == "revenue_growth + free_cash_flow_margin"


def test_there_is_no_level_until_the_owner_gives_one() -> None:
    """The source publishes totals of groups; that a span of them is "normal" would be our reading (review of 2026-12-29, C1)."""
    for measure in (measure for book in BOOKS.values() for measure in book.measures):
        assert measure.levels == () and measure.no_level == "no level: no source gives one, and the owner has set none"


def test_every_reference_names_its_source_and_the_others_say_that_none_was_found() -> None:
    for measure in (measure for book in BOOKS.values() for measure in book.calculated):
        if measure.reference is None:
            assert measure.no_reference.startswith("no reference: no published figure found")
        else:
            assert measure.reference.link.startswith("https://pages.stern.nyu.edu/~adamodar/") and measure.reference.date == "2026-12-29"
            assert measure.reference.as_of == "January 2026" and measure.reference.groups


def test_no_file_holds_the_word_of_a_level() -> None:
    for path in FOLDER.glob("*.json"):
        text = re.sub(r'"no_level": "[^"]*"', "", path.read_text(encoding="utf-8"))
        assert not sentences.VERDICT.search(text), path.name


@pytest.mark.parametrize("book, measure, said", [
    ("retail", "gross_margin", "Revenue from services that need no goods, such as membership fees, advertising or web services, lifts it."),
    ("retail", "inventory_share", "Revenue from services that need no goods, such as membership fees, advertising or web services, lowers the share."),
    ("industrials-and-aerospace", "customer_advances_share",
     "Only what the company lists as current is in it; a maker with long orders lists advances for later years there too."),
])
def test_when_it_misleads_says_what_the_review_asked_for(book: str, measure: str, said: str) -> None:
    assert said in next(one for one in BOOKS[book].measures if one.id == measure).misleads


def test_no_file_names_a_host_of_the_sec_as_a_source() -> None:
    assert not any("sec.gov" in path.read_text(encoding="utf-8") for path in FOLDER.glob("*.json"))


def test_a_changed_file_has_a_new_version() -> None:
    """REQ-2610. When this fails, raise the file's version and add its new line to the fixture; the old lines stay."""
    seen = json.loads(SEEN.read_text(encoding="utf-8"))
    now = {f"{book.name}@{book.version}": book.fingerprint for book in BOOKS.values()}
    assert {name: seen.get(name) for name in now} == now
    for name in seen:
        book, _, version = name.partition("@")
        assert book not in BOOKS or int(version) <= BOOKS[book].version


def test_the_fingerprint_sees_every_word_but_not_the_owners(tmp_path: Path) -> None:
    changed = playbooks.load(REGISTRY, files(tmp_path, lambda found: row(found, "gross_margin").update(misleads="Something else.")))
    assert {name for name in FIVE if changed[name].fingerprint != BOOKS[name].fingerprint} == {"software"}
    read = playbooks.load(REGISTRY, files(tmp_path / "read", lambda found: found.update(status="final", read_by_owner="2027-01-05")))
    assert read["software"].fingerprint == BOOKS["software"].fingerprint and read["software"].mark == "" and read["retail"].mark == "draft"


# ── a file that is not whole ───────────────────────────────────────────────────────────────────────────────────────
def put(wanted: str, field: str, said: Any) -> Change:
    return lambda found: row(found, wanted).__setitem__(field, said)


def drop(wanted: str, field: str) -> Change:
    return lambda found: row(found, wanted).pop(field)


def in_reference(field: str, said: Any) -> Change:
    return lambda found: row(found, "gross_margin")["reference"].__setitem__(field, said)


def in_group(field: str, said: Any) -> Change:
    return lambda found: row(found, "gross_margin")["reference"]["groups"][0].__setitem__(field, said)


def levels(*rows: dict[str, Any]) -> Change:
    judged = {"kind": playbooks.JUDGEMENT, "date": "2027-01-05"}

    def change(found: dict[str, Any]) -> None:
        row(found, "gross_margin").pop("no_level")
        row(found, "gross_margin")["levels"] = [{"whom": "invented makers", "source": judged, **one} for one in rows]

    return change


@pytest.mark.parametrize("change, said", [
    *((drop("gross_margin", field), f"lacks {field}") for field in ("formula", "comes_from", "misleads", "next", "lines", "sentence", "kind")),
    *((drop("net_revenue_retention", field), f"lacks {field}") for field in ("formula", "label", "unit", "waits", "misleads", "next")),
    (put("gross_margin", "misleads", "  "), "lacks misleads"),
    (put("gross_margin", "misleads", 5), "lacks misleads"),
    (put("gross_margin", "good", "above 70"), "unknown fields: good"),
    (lambda found: found.pop("companies"), "software lacks companies"),
    (lambda found: found.pop("version"), "has no version"),
    # an unknown line, an unknown measure, lines that are not the formula's
    (lambda found: row(found, "gross_margin")["lines"].append("turnover"), "names an unknown line: turnover"),
    (lambda found: row(found, "gross_margin")["lines"].append("net_income"), "its lines are not those its formula uses"),
    (put("gross_margin", "id", "gross_profitability"), "is not in measures.json"),
    # a reference
    (drop("gross_margin", "reference"), "needs a reference, or no_reference"),
    (put("gross_margin", "no_reference", "no reference: none"), "and not both"),
    (put("rule_of_40", "no_reference", "40% is the rule"), "no_reference does not say why"),
    *((in_reference(field, ""), f"its reference lacks {field}") for field in ("name", "link", "date", "as_of", "column", "groups")),
    (in_reference("date", "yesterday"), "has no proper date"),
    (in_reference("link", "a book"), "link is no address"),
    (in_reference("level", "normal"), "unknown fields: level"),
    (in_reference("as_of", "a normal year"), "its sentence holds a verdict"),
    (in_group("cell", "0.6645"), "is not as a table prints it"), (in_group("cell", ""), "a group lacks cell"), (in_group("firms", "77"), "is not as a table prints it"),
    (in_group("group", "Software (Internet)"), "or stands twice"),
    # a level, and a reference presented as one
    (drop("gross_margin", "no_level"), "needs levels with their source, or no_level"),
    (put("gross_margin", "no_level", "70% is usual"), "no_level does not say why"),
    (levels({"level": "normal", "from": "0.6258", "to": "0.7172", "source": {"kind": "published", "date": "2026-12-29", "name": "x", "link": "https://x"}}),
     "a published figure is a reference, never a level"),
    (levels({"level": "normal", "from": "0.6258", "to": "0.7172", "source": {"kind": playbooks.JUDGEMENT}}), "its source lacks date"),
    (levels({"level": "normal", "from": "0.6258", "to": "0.7172", "source": {}}), "a level lacks source"),
    (levels({"level": "great", "from": "0.7"}), "the level 'great' is not one of"),
    (levels({"level": "good", "from": 0.7}), "from is no number written as text"),
    (levels({"level": "normal", "from": "0.9", "to": "0.8"}), "from is above to"),
    (levels({"level": "normal", "from": "0.2"}), "lacks from or to"),
    (levels({"level": "good"}), "lacks from or to"),
    (levels({"level": "good", "from": "0.2"}, {"level": "good", "from": "0.3"}), "has one level twice"),
    (levels({"level": "good", "from": "0.2"}, {"level": "weak", "to": "0.3"}), "overlap"),
    (levels({"level": "good", "from": "0.2", "source": {"kind": playbooks.OURS, "date": "2027-01-05"}}), "its source lacks companies"),
    # two definitions of one name
    (put("gross_margin", "formula", "Gross profit divided by revenue."), "has a second definition"),
    (lambda found: found["measures"].append(row(found, "gross_margin")), "one measure stands twice"),
    (put("net_revenue_retention", "id", "cover"), "has a second definition"),
    (put("net_revenue_retention", "label", "Gross margin"), "has a second definition"),
    (lambda found: found["measures"].append({**row(found, "contracted_revenue"), "id": "order_backlog"}), "one measure stands twice"),
    # a draft presented as final
    (lambda found: found.update(status="final"), "a file is final when the owner has read it"),
    (lambda found: found.update(read_by_owner="2027-01-05"), "a file is final when the owner has read it"),
    (lambda found: found.update(status="final", read_by_owner="soon"), "has no proper date"),
    (lambda found: found.update(status="read"), "status 'read' is not draft or final"),
    # the sentence
    (put("gross_margin", "sentence", "Something was left in {year}"), "does not hold {value} and {year} once each"),
    (put("gross_margin", "sentence", "{value} was left in {year} of {revenue}"), "does not hold {value} and {year} once each"),
    (put("gross_margin", "sentence", "{value} was left in {year}, so buy"), "its sentence holds a word of a view on the price"),
    (put("gross_margin", "sentence", "{value} was left in {year}. More follows"), "more or less than one sentence"),
    (put("gross_margin", "sentence", "A good {value} was left in {year}"), "its sentence holds a verdict"),
    (put("gross_margin", "misleads", "A high share is normal here."), "misleads holds the word of a level, 'normal'"),
    (put("net_revenue_retention", "next", "Whether it is above 100%."), "next holds the word of a level, 'above'"),
    # how many
    (lambda found: found.update(measures=found["measures"][3:]), "has 3 to 5 calculated measures"),
    (lambda found: found.update(playbook="hardware"), "have different names"),
])
def test_a_file_that_breaks_a_rule_does_not_load(tmp_path: Path, change: Change, said: str) -> None:
    with pytest.raises(PlaybookError if "no version" not in said else RegistryError, match=re.escape(said)):
        playbooks.load(REGISTRY, files(tmp_path, change))


def test_one_name_means_one_thing_in_all_files(tmp_path: Path) -> None:
    backlog = {**json.loads((FOLDER / "industrials-and-aerospace.json").read_text(encoding="utf-8"))["measures"][4], "formula": "Something else."}
    assert backlog["id"] == "order_backlog"
    with pytest.raises(PlaybookError, match="'order_backlog' has a second definition in another playbook"):
        playbooks.load(REGISTRY, files(tmp_path, lambda found: found["measures"].append(backlog)))


def test_no_playbook_may_be_named_none(tmp_path: Path) -> None:
    folder = files(tmp_path, lambda found: found.update(playbook="none", title="None"))
    (folder / "software.json").rename(folder / "none.json")
    with pytest.raises(PlaybookError, match="have different names"):
        playbooks.load(REGISTRY, folder)


def test_an_industry_measure_without_a_playbook_is_seen(tmp_path: Path) -> None:
    def without(found: dict[str, Any]) -> None:
        found["measures"].remove(row(found, "advertising_share"))

    with pytest.raises(PlaybookError, match="industry measures without a playbook: advertising_share"):
        playbooks.load(REGISTRY, files(tmp_path, without, "consumer-staples"))


def test_the_owners_judgement_and_our_own_calculation_are_sources_too(tmp_path: Path) -> None:
    ours = {"kind": playbooks.OURS, "date": "2027-01-05", "companies": 12}
    books = playbooks.load(REGISTRY, files(tmp_path, levels({"level": "good", "from": "0.7"}, {"level": "weak", "to": "0.5", "source": ours})))
    good, weak = next(measure for measure in books["software"].measures if measure.id == "gross_margin").levels
    assert (good.low, good.high, weak.low, weak.high) == (Decimal("0.7"), None, None, Decimal("0.5"))


# ── the sentence ───────────────────────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("case", json.loads((FIXTURES / "companies_sentences.json").read_text(encoding="utf-8")), ids=lambda case: case["about"])
def test_the_sentence(case: dict[str, Any]) -> None:
    points = [(year, None if value is None else Decimal(value)) for year, value in case["points"]]
    assert sentences.sentence(case["form"], points, case["reference"]) == case["sentence"]


@pytest.mark.parametrize("text, why", [
    ("Margin was 40.0% in fiscal 2025.", None),
    ("The share is cheap.", "a word of a view on the price"), ("It is undervalued.", "a word of a view on the price"), ("Hold on.", "a word of a view on the price"),
    ("The price fell.", "a price or a value"), ("Its valuation rose.", "a price or a value"), ("It stands at 12× earnings.", "a multiple"),
    ("It is at 12 times.", "a multiple"), ("EV/EBITDA fell.", "a multiple"), ("It earned $5 million.", "an amount of money"),
    ("It is within the range.", "a verdict"), ("It stands above others.", "a verdict"), ("A normal year.", "a verdict"), ("A good year.", "a verdict"),
    ("The group “Telecom. Equipment” was 1.0%.", None),
    ("One should wait.", "advice"), ("We recommend it.", "advice"),
    ("One. Two.", "more or less than one sentence"), ("No end", "more or less than one sentence"),
])
def test_the_check_of_a_sentence(text: str, why: str | None) -> None:
    assert sentences.refused(text) == why


def said(book: str, found: list[Any], code: str = "") -> dict[str, tuple[str | None, str]]:
    """Each calculated measure of a playbook for the invented company: its sentence, and the reason of the last year's cell."""
    about, out = company(found), {}
    for measure in BOOKS[book].calculated:
        results = [measures.calculate(REGISTRY, about, measure.id, column) for column in about.figures.years[-5:]]
        points = [(result.column.fiscal_year, result.value) for result in results if result.column]
        out[measure.id] = sentences.sentence(measure.sentence, points, INDUSTRIES.reference(code, measure)[0]), results[-1].reason
    return out


def test_the_sentences_of_the_invented_company() -> None:
    """2021 has no year before it, so growth begins in 2022: 500 / 409.6 - 1 = 22.07 %; free cash flow 100 / 500 = 20 %; pay 40 / 500 = 8 %."""
    software = {name: sentence for name, (sentence, _) in said("software", five_years(), "7370").items()}
    assert software["rule_of_40"] == "Growth and free cash flow margin added together came to 37.0% in fiscal 2025, down from 42.1% in fiscal 2022."
    assert software["rule_of_40_after_share_pay"] == (
        "Growth and free cash flow margin after share-based pay, added together, came to 33.0% in fiscal 2025, down from 34.1% in fiscal 2022.")
    assert software["share_based_pay_share"] == (  # 40 / 409.6 = 9.77 %
        "Pay in shares took 4.0% of revenue in fiscal 2025, down from 9.8% in fiscal 2021; for comparison: the totals of the 3 US groups “Software"
        " (Entertainment)”, “Software (Internet)” and “Software (System & Application)” ran from 7.5% to 14.9% (January 2026).")


# ── which reference may stand beside a company ─────────────────────────────────────────────────────────────────────
def found_in(book: str, measure: str) -> playbooks.PlaybookMeasure:
    return next(one for one in BOOKS[book].measures if one.id == measure)


@pytest.mark.parametrize("code, book, measure, reference", [
    ("7372", "software", "gross_margin", "the total of the US group “Software (System & Application)” was 71.7%"),
    ("5331", "retail", "gross_margin", "the total of the US group “Retail (General)” was 33.2%"),
    ("5411", "retail", "inventory_share", "the total of the US group “Retail (Grocery and Food)” was 5.5%"),
    ("3711", "industrials-and-aerospace", "research_share", "the total of the US group “Auto & Truck” was"),  # never aircraft and machines
    ("3714", "industrials-and-aerospace", "inventory_share", "the total of the US group “Auto Parts” was 12.5%"),
    ("3721", "industrials-and-aerospace", "inventory_share", "the total of the US group “Aerospace/Defense” was 28.9%"),
    ("3576", "semiconductors-and-hardware", "gross_margin", "the total of the US group “Telecom. Equipment” was 58.1%"),
])
def test_the_reference_is_that_of_the_companys_own_group(code: str, book: str, measure: str, reference: str) -> None:
    text, reason = INDUSTRIES.reference(code, found_in(book, measure))
    assert text.startswith(f"for comparison: {reference}") and text.endswith("(January 2026)") and reason == ""


@pytest.mark.parametrize("code, book, measure, reason", [
    ("3559", "semiconductors-and-hardware", "gross_margin", industries.OUTSIDE),  # the row names no group
    ("4911", "software", "gross_margin", industries.OUTSIDE),  # no row at all, the owner chose the playbook
    ("3711", "retail", "gross_margin", industries.OUTSIDE),  # the owner chose another playbook than the code's
    ("7372", "software", "rule_of_40", "no reference: no published figure found that is counted as ours is"),
])
def test_outside_the_quoted_groups_there_is_no_reference_and_the_reason_is_said(code: str, book: str, measure: str, reason: str) -> None:
    assert INDUSTRIES.reference(code, found_in(book, measure)) == ("", reason)


def test_every_reference_that_can_be_shown_passes_the_check() -> None:
    for row_ in INDUSTRIES.codes:
        for measure in BOOKS[row_.playbook].calculated if row_.playbook else ():
            text, reason = INDUSTRIES.reference(row_.first, measure)
            assert bool(text) != bool(reason)
            assert not text or sentences.refused(f"It was 1.0%; {text}.") is None


def test_every_sentence_of_every_playbook_passes_the_check() -> None:
    for book in BOOKS:
        for sentence, reason in said(book, five_years()).values():
            assert sentence and not reason and sentences.refused(sentence) is None


@pytest.mark.parametrize("line, emptied", [
    ("inventory", {"inventory_share", "inventory_against_revenue"}), ("cost_of_revenue", {"gross_margin"}),
    ("operating_lease_cost", {"operating_lease_cost_share"}), ("capital_expenditure", {"capital_expenditure_share"}),
])
def test_a_missing_line_empties_its_measures_with_the_reason_and_no_sentence(line: str, emptied: set[str]) -> None:
    found = said("retail", five_years({line: None}))
    assert {name for name, (sentence, _) in found.items() if sentence is None} == emptied
    assert {reason for name, (_, reason) in found.items() if name in emptied} == {measures.NOT_REPORTED}


def test_no_dividend_share_of_a_negative_free_cash_flow() -> None:
    assert said("consumer-staples", five_years({"capital_expenditure": 300}))["dividends_to_free_cash_flow"] == (None, measures.NO_MEANING)


def test_no_industry_measure_uses_a_price() -> None:
    """The sentences carry no view on the price, so nothing in a playbook may rest on the stored close."""
    def uses(name: str) -> bool:
        tree = REGISTRY.measures[name].tree
        return registry.calls(tree, "close") or any(uses(inner) for inner in registry.names_in(tree) if inner in REGISTRY.measures)

    assert not any(uses(measure.id) for book in BOOKS.values() for measure in book.calculated)


# ── the proposal ───────────────────────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("code, playbook", [
    ("7372", "software"), ("7370", "software"), ("5331", "retail"), ("5961", "retail"), ("3571", "semiconductors-and-hardware"),
    ("3674", "semiconductors-and-hardware"), ("3721", "industrials-and-aerospace"), ("3711", "industrials-and-aerospace"),
    ("2840", "consumer-staples"), ("2086", "consumer-staples"),
    ("3559", "semiconductors-and-hardware"), ("3825", "semiconductors-and-hardware"), ("3569", "industrials-and-aerospace"), ("7375", "software"),
    ("5812", None), ("4911", None), ("2834", None), ("100", None), ("7389", None), ("3411", None),
])
def test_the_code_leads_to_a_playbook_or_to_none(code: str, playbook: str | None) -> None:
    found = INDUSTRIES.propose(code, None)
    assert (found.playbook, found.second) == (playbook or "none", None) and code.zfill(4) in found.reason
    assert found.reason.count(".") == 1 and (BOOKS[playbook].title in found.reason if playbook else "none of the five playbooks fits" in found.reason)


def test_the_codes_say_which_of_them_are_proven() -> None:
    assert json.loads(industries.FILE.read_text(encoding="utf-8"))["proof"] == "from memory, except 3721, 5331 and 7372, seen in T0's run of 2026-12-29"


def with_segments(**revenue: Any) -> Figures:
    found = [*year(2024, Y2024), *year(2025, Y2025)]
    for name, amount in revenue.items():
        found += figures(document("annual-2025", "2026-02-01"), "2025-01-01", "2025-12-31", {"revenue": amount}, name.replace("_", " "))
    return Figures(found)


@pytest.mark.parametrize("segments, second", [
    ({"Shops": 750, "Cloud_services": 250}, "software"),  # a quarter of 1000 exactly
    ({"Shops": 751, "Cloud_services": 249}, None),
    ({"Stores": 700, "Other": 300}, None),  # its name tells no industry
    ({"Retail_stores": 1000}, None),  # the first playbook itself
    ({"Cloud": 300, "Aerospace": 400}, "industrials-and-aerospace"),  # the larger one
    ({"Cloud_devices": 400}, None),  # two industries in one name
    ({"Cloudy_foodstuffs": 400}, None),  # a word inside another word is none
])
def test_a_second_playbook_for_a_segment_of_a_quarter_of_revenue(segments: dict[str, Any], second: str | None) -> None:
    found = INDUSTRIES.propose("5331", with_segments(**segments))
    assert found and (found.playbook, found.second) == ("retail", second)


def test_the_reason_names_the_segment_and_its_share() -> None:
    found = INDUSTRIES.propose("5331", with_segments(Shops=700, Cloud_services=300))
    assert found and found.reason == (
        "The SEC lists the company under industry code 5331 (general merchandise shops), which fits the playbook “Retail”, and its segment “Cloud services” made 30.0%"
        " of the revenue of fiscal 2025, which fits “Software”.")


def test_a_name_from_outside_is_shown_plain_and_short() -> None:
    found = INDUSTRIES.propose("5331", with_segments(**{"Cloud <b>x</b>\n" + "y" * 400: 300}))
    assert found and "<" not in found.reason and "\n" not in found.reason and len(found.reason) < 400


@pytest.mark.parametrize("change, said", [
    (lambda found: found.pop("proof"), "does not say whether its codes are proven"),
    (lambda found: found["codes"][0].update(playbook="banks"), "there is no playbook 'banks'"),
    (lambda found: found["codes"][0].update({"from": "73"}), "are not whole"),
    (lambda found: found["codes"].append({"from": "5411", "to": "5411", "name": "grocers", "playbook": "consumer-staples", "groups": []}), "can never count"),
    (lambda found: found["codes"][0].pop("groups"), "are not whole"),
    (lambda found: found["codes"][0].update(groups=["Machinery"]), "name a group its playbook does not quote"),
    (lambda found: found.update(codes=found["codes"][3:]), "no code leads to software"),
    (lambda found: found["segment_words"]["retail"].append("cloud"), "belong to no playbook, or to two"),
])
def test_a_broken_table_of_codes_does_not_load(tmp_path: Path, change: Change, said: str) -> None:
    found = json.loads(industries.FILE.read_text(encoding="utf-8"))
    change(found)
    path = tmp_path / "industries.json"
    path.write_text(json.dumps(found), encoding="utf-8")
    with pytest.raises(RegistryError, match=re.escape(said)):
        industries.load(REGISTRY, path)


# ── the job stores it ──────────────────────────────────────────────────────────────────────────────────────────────
def run(sec: Sec, memory: Memory, refresh: bool = False) -> None:
    assert job.Job(memory, sec.reader(), REGISTRY, NAMES, lambda: NOW).run(refresh) == 0


def world(**more: Any) -> tuple[Sec, Memory]:
    sec, memory = Sec(), Memory()
    sec.company(11, **more)
    memory.ask("INV")
    return sec, memory


def test_the_job_stores_the_proposal_once_and_a_new_one_when_it_changes() -> None:
    sec, memory = world()
    run(sec, memory)
    run(sec, memory, refresh=True)
    [first] = memory.tables["industries"]
    assert (first["playbook"], first["second_playbook"]) == ("software", None) and "7372" in first["reason"] and "created_by" not in first
    sec.company(11, sic="5331")
    run(sec, memory, refresh=True)
    assert [row["playbook"] for row in memory.tables["industries"]] == ["software", "retail"]


def test_the_owners_choice_wins_and_the_job_writes_nothing_beside_it() -> None:
    sec, memory = world()
    run(sec, memory)
    company_id = memory.tables["companies"][0]["id"]
    memory.add("industries", [{"company_id": company_id, "playbook": "retail", "second_playbook": None, "created_by": "the owner"}])
    for code in ("5331", "2840", "4911", "6021"):
        sec.company(11, sic=code)
        run(sec, memory, refresh=True)
    assert [row["playbook"] for row in memory.tables["industries"]] == ["software", "retail"]
    there = memory.industry(company_id)
    assert there and (there.playbook, there.by_owner) == ("retail", True)


def test_no_playbook_fits_is_a_row_of_its_own_with_the_reason() -> None:
    sec, memory = world(sic="4911")
    run(sec, memory)
    run(sec, memory, refresh=True)
    [only] = memory.tables["industries"]
    assert (only["playbook"], only["reason"]) == ("none", "The SEC lists the company under industry code 4911, which none of the five playbooks fits.")


@pytest.mark.parametrize("code, reason", [("4911", "industry code 4911"), ("6021", industries.BANKS)])
def test_a_code_that_no_playbook_fits_any_more_takes_the_old_proposal_back(code: str, reason: str) -> None:
    sec, memory = world()
    run(sec, memory)
    sec.company(11, sic=code)
    for _ in range(2):
        run(sec, memory, refresh=True)
    assert [row["playbook"] for row in memory.tables["industries"]] == ["software", "none"]  # nothing deleted, and said once
    there = memory.industry(memory.tables["companies"][0]["id"])
    assert there and there.playbook == "none" and reason in (there.reason or "")
    sec.company(11)
    run(sec, memory, refresh=True)
    assert [row["playbook"] for row in memory.tables["industries"]] == ["software", "none", "software"]


def test_a_financial_company_gets_none_and_no_row() -> None:
    sec, memory = world(sic="6021")
    run(sec, memory)
    assert memory.tables["industries"] == [] and memory.ends() == [("stored", job.BANKS)]


def test_every_calculated_measure_is_stored_for_the_company() -> None:
    sec, memory = world()
    run(sec, memory)
    stored = {row["measure_id"] for row in memory.tables["measures"]}
    assert {measure.id for book in BOOKS.values() for measure in book.measures if measure.kind == CALCULATED} <= stored
    assert not {measure.id for book in BOOKS.values() for measure in book.measures if measure.kind == STATED} & stored


def test_a_playbook_that_is_not_whole_stops_the_run_before_the_sec_is_asked(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    folder = files(tmp_path, drop("gross_margin", "misleads"))
    monkeypatch.setattr(industries.load, "__defaults__", (industries.FILE, folder))
    sec, memory = world()
    with pytest.raises(PlaybookError, match="lacks misleads"):
        run(sec, memory)
    assert sec.asked == [] and memory.tables["readings"] == []
