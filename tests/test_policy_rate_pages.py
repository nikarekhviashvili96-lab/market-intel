"""SPEC-0018 REQ-1820 (AC-1824, AC-1825); PLAN-0012 T1 and T3: the policy rate on the five central banks' own pages. The
pages were read once from the real addresses on 2026-12-25 (docs/domain/economy-central-asia-caucasus-sources.md,
"Re-checked for PLAN-0012"); a file keeps the real markup around the label only: the repository is public. The rate and
date each unchanged copy must give were written here by reading the copy."""

from __future__ import annotations

import datetime as dt
import time
from decimal import Decimal
from pathlib import Path

import pytest

from ingest import policy_rate
from ingest.policy_rate import PolicyRateError, Stored

FIXTURES = Path(__file__).parent / "fixtures" / "policy_rate"
TODAY = dt.date(2026, 12, 26)
BANKS = ("NBKPOLICYRATE", "CBUPOLICYRATE", "NBKRPOLICYRATE", "CBAPOLICYRATE", "CBARPOLICYRATE")
SHOWN = {
    "NBKPOLICYRATE": ("15.75", TODAY),
    "CBUPOLICYRATE": ("14", dt.date(2026, 11, 4)),
    "NBKRPOLICYRATE": ("12.00", dt.date(2026, 12, 1)),
    "CBAPOLICYRATE": ("7.25", TODAY),
    "CBARPOLICYRATE": ("6.5", dt.date(2026, 9, 24)),
}
LABEL = {
    "NBKPOLICYRATE": '<p class="stats__label">Base rate</p>',
    "CBUPOLICYRATE": '<div class="dashboard__informer_title">Policy rate</div>',
    "NBKRPOLICYRATE": "Policy rate, %",
    "CBAPOLICYRATE": '<div class="statistic-list__title font-medium fs18">Policy Rate</div>',
    "CBARPOLICYRATE": "<span>Refinancing rate</span>",
}
NUMBER = {
    "NBKPOLICYRATE": ("15.75%", "%"),
    "CBUPOLICYRATE": ("14%", "%"),
    "NBKRPOLICYRATE": ("01.12.2026</td>\n<td class=\"stat-right\">\n12.00", ""),
    "CBAPOLICYRATE": ("7.25%", "%"),
    "CBARPOLICYRATE": ("6.5%", "%"),
}
SECOND = {
    "NBKPOLICYRATE": '<p class="stats__number">16.00%</p><p class="stats__label">Base rate</p></body>',
    "CBUPOLICYRATE": '<div class="dashboard__informer_title">Policy rate</div><div><span>13%</span><small>from 04.11.2026</small></div></body>',
    "CBAPOLICYRATE": '<span class="statistic-list__percent">7.50%</span><div class="statistic-list__title">Policy Rate</div></body>',
    "CBARPOLICYRATE": '<h3 class="card-title">Interest rates</h3><p class="card-date">From 24.09.2026</p>'
                      "<span>Refinancing rate</span><strong>6.75%</strong></body>",
}


@pytest.mark.parametrize(
    ("bank", "holds"),
    [
        ("nbkpolicy", ['<p class="stats__number">15.75%</p>', '<p class="stats__label">Base rate</p>']),
        ("cbupolicy", ['<div class="dashboard__informer_title">Policy rate</div>', "<span>14%</span>", "from 04.11.2026"]),
        ("nbkrpolicy", ["Policy rate, %", "01.12.2026</td>", "12.00    </td>"]),
        ("cbapolicy", ['font-medium">7.25%</span>', 'fs18">Policy Rate</div>']),
        ("cbarpolicy", ["From 24.09.2026", "<span>Refinancing rate</span>", "<strong>6.5%</strong>"]),
    ],
)
def test_the_saved_pages_are_there(bank: str, holds: list[str]) -> None:
    raw = (FIXTURES / f"{bank}.html").read_bytes()
    for part in holds:
        assert part in raw.decode("utf-8"), f"{bank} lacks {part}"
    assert len(raw) < 3000, "trimmed to the markup around the label"


# ── the reader (T3) ─────────────────────────────────────────────────────────────────────────────────────────────────
def page(series_id: str) -> str:
    return (FIXTURES / f"{policy_rate.BANKS[series_id].source}.html").read_text(encoding="utf-8")


def swap(text: str, old: str, new: str) -> str:
    assert text.count(old) == 1, f"the copy does not hold {old!r} once"
    return text.replace(old, new)


def with_rate(series_id: str, rate: str) -> str:
    """The page as the bank would show another rate."""
    old, unit = NUMBER[series_id]
    return swap(page(series_id), old, old.replace("12.00", rate) if not unit else rate + unit)


def read(series_id: str, text: str, stored: Stored | None = None, today: dt.date = TODAY) -> tuple[str, dt.date]:
    (one,) = policy_rate.read(series_id, text.encode(), stored, today).observations
    return str(one.value), one.date


def why(series_id: str, text: str, stored: Stored | None = None, today: dt.date = TODAY) -> str:
    with pytest.raises(PolicyRateError) as refused:
        policy_rate.read(series_id, text.encode(), stored, today)
    said = str(refused.value)
    assert said.startswith("refused: "), said
    assert not any(ch.isdigit() for ch in said.replace("0.5 % to 30 %", "").replace("3 percentage points", "")
                   .replace("2015", "")), "no number of the page in the public log"
    return said


def test_the_five_banks_and_nothing_else() -> None:
    assert tuple(policy_rate.BANKS) == BANKS
    assert {sid: str(b.seen) for sid, b in policy_rate.BANKS.items()} == dict(
        zip(BANKS, ("15.75", "14", "12.00", "7.25", "6.5"), strict=True))
    assert {b.seen_on for b in policy_rate.BANKS.values()} == {dt.date(2026, 12, 22)}


@pytest.mark.parametrize("bank", BANKS)
def test_an_unchanged_copy_gives_its_one_rate_and_date(bank: str) -> None:
    assert read(bank, page(bank)) == SHOWN[bank]


@pytest.mark.parametrize("bank", BANKS)
def test_a_copy_without_the_label_is_refused(bank: str) -> None:
    assert "label" in why(bank, swap(page(bank), LABEL[bank], ""))


@pytest.mark.parametrize("bank", BANKS)
def test_a_copy_with_text_instead_of_the_number_is_refused(bank: str) -> None:
    assert "expected form" in why(bank, with_rate(bank, "see below"))


@pytest.mark.parametrize("bank", BANKS)
def test_a_copy_with_two_different_numbers_under_the_label_is_refused(bank: str) -> None:
    if bank == "NBKRPOLICYRATE":  # two rows of the newest date
        text = swap(page(bank), '27.10.2026</td>\n<td class="stat-right">\n12.00', '01.12.2026</td>\n<td class="stat-right">\n12.50')
    else:
        text = swap(page(bank), "</body>", SECOND[bank])
    assert "two different" in why(bank, text)


@pytest.mark.parametrize("bank", BANKS)
@pytest.mark.parametrize("rate", ["45", "0.25", "30.01"])
def test_a_copy_with_a_rate_out_of_the_range_is_refused(bank: str, rate: str) -> None:
    assert "0.5 % to 30 %" in why(bank, with_rate(bank, rate))


@pytest.mark.parametrize("bank", BANKS)
def test_a_copy_four_points_above_the_last_stored_one_is_refused(bank: str) -> None:
    shown = Decimal(SHOWN[bank][0])
    last = Stored(dt.date(2026, 9, 1), shown - 4, dt.datetime(2026, 12, 24, 22, 30, tzinfo=dt.timezone.utc))
    assert "3 percentage points" in why(bank, page(bank), last)
    near = Stored(last.day, shown - 3, last.as_of)
    assert read(bank, page(bank), near) == SHOWN[bank], "exactly three is still accepted"


@pytest.mark.parametrize("bank", BANKS)
def test_the_first_read_is_held_to_the_starting_value(bank: str) -> None:
    seen = policy_rate.BANKS[bank].seen
    assert "3 percentage points" in why(bank, with_rate(bank, str(seen + Decimal("3.25"))))
    assert read(bank, with_rate(bank, str(seen + Decimal("0.25"))))[0] == str(seen + Decimal("0.25"))


def test_the_specs_own_example_of_a_first_read() -> None:
    assert "3 percentage points" in why("NBKPOLICYRATE", with_rate("NBKPOLICYRATE", "19.00"))
    assert read("NBKPOLICYRATE", with_rate("NBKPOLICYRATE", "16.00")) == ("16.00", TODAY)


def test_a_starting_value_newer_than_the_last_stored_row_takes_its_place() -> None:
    """How a pull request lets in a real move larger than three points."""
    def stored(day: int) -> Stored:
        return Stored(dt.date(2026, 11, 1), Decimal("10"), dt.datetime(2026, 12, day, 22, 30, tzinfo=dt.timezone.utc))

    assert read("NBKPOLICYRATE", page("NBKPOLICYRATE"), stored(21)) == SHOWN["NBKPOLICYRATE"]
    for day in (22, 23):
        assert "3 percentage points" in why("NBKPOLICYRATE", page("NBKPOLICYRATE"), stored(day))


@pytest.mark.parametrize("bank", ["NBKPOLICYRATE", "CBAPOLICYRATE"])
def test_an_unchanged_rate_keeps_the_day_it_was_first_read(bank: str) -> None:
    first = Stored(dt.date(2026, 12, 23), Decimal(SHOWN[bank][0]), dt.datetime(2026, 12, 22, 22, 30, tzinfo=dt.timezone.utc))
    assert read(bank, page(bank), first)[1] == first.day
    assert read(bank, with_rate(bank, "8.25" if bank[:3] == "CBA" else "15.5"), first)[1] == TODAY


@pytest.mark.parametrize(
    ("bank", "old", "new"),
    [
        ("CBUPOLICYRATE", "from 04.11.2026", "soon"),
        ("CBUPOLICYRATE", "from 04.11.2026", "from 31.02.2026"),
        ("CBUPOLICYRATE", "from 04.11.2026", "from 04.11.2062"),
        ("CBUPOLICYRATE", "from 04.11.2026", "from 04.11.2006"),
        ("NBKRPOLICYRATE", "01.12.2026", "December"),
        ("CBARPOLICYRATE", "From 24.09.2026", "From September"),
        ("CBARPOLICYRATE", '<p class="card-date">From 24.09.2026</p>', ""),
        ("CBARPOLICYRATE", "Interest rates", "Exchange rates"),
    ],
)
def test_a_date_that_is_not_there_or_cannot_be_right_is_refused(bank: str, old: str, new: str) -> None:
    assert "date" in why(bank, swap(page(bank), old, new))


def test_the_kyrgyz_column_is_the_policy_rates_and_the_newest_row_counts() -> None:
    text = page("NBKRPOLICYRATE")
    turned = swap(swap(swap(text, "Policy rate, %", "@"), "Overnight credit, %", "Policy rate, %"), "@", "Overnight credit, %")
    assert "column" in why("NBKRPOLICYRATE", turned), "the columns changed places"
    older = swap(swap(text, "01.12.2026", "01.01.2026"), '27.10.2026</td>\n<td class="stat-right">\n12.00',
                 '27.10.2026</td>\n<td class="stat-right">\n11.50')
    assert read("NBKRPOLICYRATE", older) == ("11.50", dt.date(2026, 10, 27))
    assert "expected form" in why("NBKRPOLICYRATE", text[:text.index("14.00")] + "</td></tr></table>"), "a row cut short"


def test_a_label_in_a_comment_or_a_script_is_not_on_the_page() -> None:
    label = LABEL["CBAPOLICYRATE"]
    for hidden in (f"<!-- {label} -->", f"<script>var a = '{label.replace('/', chr(92) + '/')}';</script>"):
        assert "label" in why("CBAPOLICYRATE", swap(page("CBAPOLICYRATE"), label, hidden))


@pytest.mark.parametrize("piece", [b"<!--", b"<![CDATA[", b"<a ", b"<a class='", b"<a class=\"", b"&#", b"</", b"<!d", b"<?", b"<",
                                   b"<div>a", b"<script>", b"<p class='x' class=\"", b"</script", b"<div>&nbsp;"])
@pytest.mark.parametrize("bank", BANKS)
def test_a_page_built_to_hold_the_job_is_refused_at_once(bank: str, piece: bytes) -> None:
    """300 kB of pieces that never close: about 0.2 s at most here, against minutes for "<a " with html.parser. The limit
    leaves room for a loaded machine (L-019)."""
    began = time.monotonic()
    with pytest.raises(PolicyRateError):
        policy_rate.read(bank, piece * (300_000 // len(piece)), None, TODAY)
    assert time.monotonic() - began < 20


# the bank's own label with its valid number, never closed: put after a valid page, as often as one likes
AGAIN = {
    "NBKPOLICYRATE": '<p class="stats__number">15.75%<p class="stats__label">Base rate',
    "CBUPOLICYRATE": '<div class="dashboard__informer_title">Policy rate<span>14%<small>from 04.11.2026',
    "NBKRPOLICYRATE": "".join(f'<td class="informer_header_large">{name}' for name in
                              ("Date", "Policy rate, %", "Overnight credit, %", "Overnight deposit, %"))
                      + '<td class="stat-center">01.12.2026' + "".join(f'<td class="stat-right">{n}' for n in ("12.00", "14.00", "10.00")),
    "CBAPOLICYRATE": '<span class="statistic-list__percent">7.25%<div class="statistic-list__title">Policy Rate',
    "CBARPOLICYRATE": "<span>Refinancing rate<strong>6.5%",
}


# what stands once before the repeats: the Azerbaijani label belongs to the last card opened
OPENS = {"CBARPOLICYRATE": '<h3 class="card-title">Interest rates</h3><p class="card-date">From 24.09.2026</p>'}


def repeated(bank: str, times: int) -> str:
    return page(bank).replace("</body>", "") + OPENS.get(bank, "") + AGAIN[bank] * times


class Counted(list):
    """The page's texts, counting how many of them a finder looks at: steps, not seconds (L-019)."""

    looks = 0

    def __getitem__(self, at):  # type: ignore[no-untyped-def]
        got = super().__getitem__(at)
        self.looks += len(got) if isinstance(at, slice) else 1
        return got

    def __iter__(self):  # type: ignore[no-untyped-def]
        for one in super().__iter__():
            self.looks += 1
            yield one


def looks_at(monkeypatch: pytest.MonkeyPatch, bank: str, times: int) -> Counted:
    """The texts of the bank's page with its label repeated, handed to `read` in place of the page's own."""
    texts = Counted(policy_rate._texts(repeated(bank, times).encode()))
    monkeypatch.setattr(policy_rate, "_texts", lambda body: texts)
    return texts


@pytest.mark.parametrize("bank", BANKS)
def test_a_label_repeated_without_end_is_refused(monkeypatch: pytest.MonkeyPatch, bank: str) -> None:
    texts = looks_at(monkeypatch, bank, 3000)
    assert "too many times" in why(bank, "")
    assert texts.looks < 20 * len(texts)


@pytest.mark.parametrize("bank", BANKS)
def test_a_finders_steps_grow_with_the_page_and_not_with_its_square(monkeypatch: pytest.MonkeyPatch, bank: str) -> None:
    """Without the limit on labels, so that the finder's own way through the page is what is measured."""
    monkeypatch.setattr(policy_rate, "MOST_LABELS", 10**9, raising=False)
    texts = looks_at(monkeypatch, bank, 3000)
    assert read(bank, "") == SHOWN[bank], "three thousand times the same valid rate"
    assert texts.looks < 20 * len(texts), f"{texts.looks} looks for {len(texts)} texts"


@pytest.mark.parametrize("bank", BANKS)
def test_a_box_drawn_a_few_times_is_still_read(bank: str) -> None:
    assert read(bank, repeated(bank, 3)) == SHOWN[bank]


@pytest.mark.parametrize("body", [b"",b"\xff\xfe\x00", b"<html>", b"{}"])
@pytest.mark.parametrize("bank", BANKS)
def test_an_answer_that_is_no_page_is_refused(bank: str, body: bytes) -> None:
    with pytest.raises(PolicyRateError, match="^refused: "):
        policy_rate.read(bank, body, None, TODAY)
