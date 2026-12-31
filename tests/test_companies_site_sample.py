"""PLAN-0017 T5: the invented companies the site's tests show are what the job makes of them today."""

from __future__ import annotations

from tests import companies_site_sample as sample


def test_the_sites_sample_is_up_to_date() -> None:
    stored = sample.OUT.read_text(encoding="utf-8")
    assert stored == sample.made(), "out of date: run  python -m tests.companies_site_sample  and look at what changed on the pages"


def test_the_companies_beside_them_in_compare_are_up_to_date() -> None:
    stored = sample.BESIDE.read_text(encoding="utf-8")
    assert stored == sample.made_beside(), "out of date: run  python -m tests.companies_site_sample  and look at what changed on Compare"


def test_the_companies_with_their_quarters_are_up_to_date() -> None:
    stored = sample.BY_QUARTER.read_text(encoding="utf-8")
    assert stored == sample.made_by_quarter(), "out of date: run  python -m tests.companies_site_sample  and look at what changed on the quarters"


def test_the_company_of_the_cash_river_is_up_to_date() -> None:
    stored = sample.RIVER.read_text(encoding="utf-8")
    assert stored == sample.made_river(), "out of date: run  python -m tests.companies_site_sample  and look at what changed on the cash river"
