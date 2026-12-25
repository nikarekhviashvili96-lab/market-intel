"""SPEC-0019 REQ-1911, AC-1907: the regulatory kind's title, made by code."""

from __future__ import annotations

import datetime as dt

import pytest

from ingest.newsletter import title

DAY = dt.date


@pytest.mark.parametrize("month, last, name", [
    (1, 31, "January"), (2, 28, "February"), (3, 31, "March"), (4, 30, "April"), (5, 31, "May"), (6, 30, "June"),
    (7, 31, "July"), (8, 31, "August"), (9, 30, "September"), (10, 31, "October"), (11, 30, "November"),
    (12, 31, "December"),
])
def test_a_calendar_month(month: int, last: int, name: str) -> None:
    assert title(DAY(2026, month, 1), DAY(2026, month, last)) == f"International Regulatory Review — {name} 2026"


def test_the_owners_two_examples_letter_by_letter() -> None:
    assert title(DAY(2026, 12, 1), DAY(2026, 12, 31)) == "International Regulatory Review — December 2026"
    assert title(DAY(2026, 11, 22), DAY(2026, 12, 21)) == (
        "International Regulatory Review — November 22 to December 21, 2026")


def test_a_period_across_a_year_end_has_the_year_on_both_dates() -> None:
    assert title(DAY(2026, 12, 22), DAY(2027, 1, 21)) == (
        "International Regulatory Review — December 22, 2026 to January 21, 2027")
    assert title(DAY(2026, 12, 1), DAY(2027, 12, 31)) == (
        "International Regulatory Review — December 1, 2026 to December 31, 2027")


def test_a_leap_february_is_whole_with_its_29th_day_only() -> None:
    assert title(DAY(2028, 2, 1), DAY(2028, 2, 29)) == "International Regulatory Review — February 2028"
    assert title(DAY(2028, 2, 1), DAY(2028, 2, 28)) == (
        "International Regulatory Review — February 1 to February 28, 2028")


def test_one_day() -> None:
    assert title(DAY(2027, 1, 14), DAY(2027, 1, 14)) == "International Regulatory Review — January 14, 2027"
    assert title(DAY(2027, 1, 1), DAY(2027, 1, 1)) == "International Regulatory Review — January 1, 2027"
