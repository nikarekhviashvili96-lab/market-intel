"""SPEC-0018 REQ-1804, REQ-1805 (AC-1805, AC-1806); PLAN-0010 T1 and T3: the Emerging Markets figures' readers, on answers
recorded once from the real addresses on 2026-12-25 (tests/fixtures/economy/; docs/domain/economy-central-asia-caucasus-
sources.md, "Re-checked for PLAN-0010"). A bank's file keeps its shape and its US-dollar entry of that one day only."""

from __future__ import annotations

from pathlib import Path

import pytest

FIXTURES = Path(__file__).parent / "fixtures" / "economy"
COUNTRIES = ("KAZ", "UZB", "KGZ", "ARM", "AZE")


@pytest.mark.parametrize(
    ("name", "holds"),
    [
        ("imf_cpi.xml", [f'COUNTRY="{c}"' for c in COUNTRIES]),
        ("imf_weo.xml", [f'COUNTRY="{c}"' for c in COUNTRIES] + ["LATEST_ACTUAL_ANNUAL_DATA"]),
        ("wb_gdp.json", [f'"countryiso3code":"{c}"' for c in COUNTRIES] + ["NY.GDP.MKTP.KD.ZG"]),
        ("wb_unemp.json", [f'"countryiso3code":"{c}"' for c in COUNTRIES] + ["SL.UEM.TOTL.ZS"]),
        ("nbk.xml", ["<title>USD</title>"]),
        ("cbu.json", ['"Ccy":"USD"']),
        ("nbkr.xml", ['ISOCode="USD"']),
        ("cbar.xml", ['Code="USD"']),
    ],
)
def test_the_recorded_answers_are_there(name: str, holds: list[str]) -> None:
    text = (FIXTURES / name).read_bytes().decode("windows-1251" if name == "nbkr.xml" else "utf-8")
    for part in holds:
        assert part in text, f"{name} lacks {part}"


@pytest.mark.parametrize(("name", "entry"), [("nbk.xml", "<item>"), ("cbu.json", '"Ccy"'), ("nbkr.xml", "<Currency "), ("cbar.xml", "<Valute ")])
def test_a_banks_file_holds_one_entry_only(name: str, entry: str) -> None:
    """The repository is public and four banks' terms were not found (PLAN-0010 §9, answer 4)."""
    assert (FIXTURES / name).read_bytes().count(entry.encode()) == 1
