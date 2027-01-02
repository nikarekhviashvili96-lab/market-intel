"""SPEC-0028 REQ-2831, AC-2830: one door for every source. A new source is one new file; the order and the rule of one source for a company hold."""

from __future__ import annotations

import datetime as dt
from dataclasses import replace
from decimal import Decimal
from pathlib import Path

import pytest

from ingest.companies import door, job, peers
from ingest.companies import sources as folder
from ingest.companies.door import Company, Year
from ingest.companies.figures import Document, Figure
from tests.companies_foreign_made_up import collected, cover, data_file, page, put, year_facts
from tests.companies_made_up import REGISTRY, day
from tests.companies_stand_ins import NAMES, Memory, Sec

NEW = '''"""A made-up source."""
import datetime as dt
from decimal import Decimal

from ingest.companies.door import Year
from ingest.companies.figures import Document, Figure


class Made:
    place, way, words = 9, "saras", "the made-up register"

    def knows(self, company):
        return company.cik == 11

    def years(self, company):
        return [dt.date(2024, 12, 31), dt.date(2025, 12, 31)]

    def year(self, company, end):
        of = Document(f"made-{end.year}", "annual", dt.date(end.year + 1, 3, 1), "https://invented.example/", way="saras", form="annual report")
        start = dt.date(end.year, 1, 1)
        rows = [Figure(line, Decimal(value), end, of, "row 1", start) for line, value in (("revenue", 700), ("net_income", 70), ("operating_cash_flow", 90))]
        return Year(end, "ifrs", "EUR", tuple(rows))

    def last_read(self, company):
        return company.last_read.get(self.way)


SOURCE = Made()
'''


@pytest.fixture()
def asked() -> Company:
    return Company(11, "Invented", 12, "ifrs", "EUR", collected(year_facts()), REGISTRY.lines, job.Job(Memory(), Sec().reader(), REGISTRY, NAMES).ifrs_names, dt.date.min)


def test_a_made_up_source_added_by_one_new_file_shows_its_year_with_no_other_file_changed(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, asked: Company) -> None:
    (tmp_path / "made_up_register.py").write_text(NEW, encoding="utf-8")
    monkeypatch.setattr(folder, "__path__", [*folder.__path__, str(tmp_path)])
    assert [one.place for one in door.sources()] == [1, 9]
    found = door.read(asked)
    years = {year.end.year: found.get("revenue", year.start, year.end).last for year in found.years}
    assert years[2025].value == 1_000_000_000 and "the made-up register gives 700" in years[2025].note  # the first source stands, the other is said
    assert years[2024].value == 700 and years[2024].note == "from the made-up register"
    alone = door.read(replace(asked, collected={"facts": {}}))
    assert [year.end.year for year in alone.years] == [2024, 2025] and {figure.note for figure in alone.all} == {""}  # its only source: nothing to be told apart from
    assert door.read(asked, [one for one in door.sources() if one.place == 1]).years[-1].end == day("2025-12-31")


class Source:
    words = "the second"

    def __init__(self, place: int, rules: str = "ifrs", currency: str = "EUR", value: int = 5, ends: tuple[int, ...] = (2024, 2025)) -> None:
        self.place, self.way, self.rules, self.currency, self.value, self.ends = place, "xbrl_org", rules, currency, value, ends

    def knows(self, company: Company) -> bool:
        return True

    def years(self, company: Company) -> list[dt.date]:
        return [dt.date(year, 12, 31) for year in self.ends]

    def year(self, company: Company, end: dt.date) -> Year:
        of = Document(f"{self.place}-{end.year}", "annual", dt.date(end.year + 1, 3, 1), "https://invented.example/")
        return Year(end, self.rules, self.currency, (Figure("revenue", Decimal(self.value), end, of, "x", dt.date(end.year, 1, 1)),))

    def last_read(self, company: Company) -> dt.datetime | None:
        return company.last_read.get(self.way)


@pytest.mark.parametrize("rules, currency, years", [("ifrs", "EUR", [2024, 2025]), ("us_gaap", "EUR", [2025]), ("ifrs", "USD", [2025])])
def test_another_source_fills_a_year_only_under_the_same_rules_and_in_the_same_currency(asked: Company, rules: str, currency: str, years: list[int]) -> None:
    found = door.read(asked, [Source(1, ends=(2025,)), Source(2, rules, currency)])
    assert [year.end.year for year in found.years] == years


def test_two_sources_that_agree_say_nothing_and_two_at_one_place_stop_the_run(asked: Company, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    found = door.read(asked, [Source(1), Source(2)])
    assert {figure.note for figure in found.all} == {""} and len(found.all) == 2
    (tmp_path / "another.py").write_text(NEW.replace("= 9,", "= 1,"), encoding="utf-8")
    monkeypatch.setattr(folder, "__path__", [*folder.__path__, str(tmp_path)])
    with pytest.raises(ValueError, match="one place"):
        door.sources()


def test_two_companies_whose_objects_share_an_id_get_their_own_figures(asked: Company, monkeypatch: pytest.MonkeyPatch) -> None:
    """A freed object's id comes back, so an id says nothing of whose figures are asked for."""
    from ingest.companies.sources import sec_reports

    monkeypatch.setattr(sec_reports, "id", lambda _: 1, raising=False)
    other = replace(asked, cik=12, name="Another", collected=collected(year_facts(revenue="77")))
    [first] = door.sources()
    given = [next(figure.value for figure in door.read(one, [first]).all if figure.line == "revenue") for one in (asked, other, asked)]
    assert given == [1_000_000_000, 77_000_000, 1_000_000_000]
    assert {figure.document.link for figure in door.read(replace(asked, cik=12), [first]).all} != {figure.document.link for figure in door.read(asked, [first]).all}


def test_when_a_source_was_last_read(asked: Company) -> None:
    [first] = door.sources()
    moment = dt.datetime(2026, 3, 1, tzinfo=dt.UTC)
    assert first.last_read(asked) is None and first.last_read(replace(asked, last_read={"sec": moment})) == moment
    assert (first.way, first.words) == ("sec", "the SEC")


def test_nothing_outside_the_sources_names_one_of_them() -> None:
    names = [path.stem for path in Path(folder.__file__).parent.glob("*.py") if path.stem != "__init__"]
    assert names == ["sec_reports"]
    code = [path.read_text(encoding="utf-8") for path in Path(door.__file__).parent.glob("*.py")]
    assert not any(name in text for name in names for text in code)


def test_the_job_reads_a_foreign_company_through_the_door(monkeypatch: pytest.MonkeyPatch) -> None:
    told: list[Company] = []
    whole = door.read
    monkeypatch.setattr(door, "read", lambda company: told.append(company) or whole(company))
    web, db = Sec(), Memory()
    put(web, data=data_file([*cover(), *year_facts()]), text=page(), facts=collected(year_facts()))
    web.company(12, "USA")
    db.ask("INV", "USA")
    assert job.Job(db, web.reader(peers.REPORT), REGISTRY, NAMES, lambda: dt.datetime(2026, 12, 29, tzinfo=dt.UTC)).run(False) == 0
    assert [(one.cik, one.rules, one.currency, one.year_end_month) for one in told] == [(11, "ifrs", "EUR", 12)]
