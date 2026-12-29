"""The one sentence under an industry measure (SPEC-0026 REQ-2609, first half; PLAN-0017 T6): put together from the measure's fixed form
in its playbook and the company's own stored results — the value and how it moved over the years shown — and, at most, the published
totals of its industry's groups, for comparison. It never says how the company stands beside them: no source gives a level. No
figure is calculated here; a value is rounded for the eye.

It carries no view on the price. `refused` is the check of the page's summary (REQ-2617; checkSummary in web/lib/companies/summary.ts)
with the same words, a little stricter; a sentence that fails it is not given out. tests/fixtures/companies_sentences.json holds
worked cases for whoever puts the same sentence together in another language.
"""

from __future__ import annotations

import re
from collections.abc import Sequence
from decimal import ROUND_HALF_UP, Decimal

# words that say how a company stands against others: a level is the owner's to give, so none stands anywhere in a playbook
VERDICT = re.compile(r"\b(within|below|above|normal\w*|good|weak|typical\w*|average)\b", re.IGNORECASE)
FORBIDDEN = (*((re.compile(pattern, re.IGNORECASE), why) for pattern, why in (
    (r"\b(cheap|expensive|under-?valu|over-?valu|buy|bought|sell|sold|hold|held|upside|downside|target)\w*", "a word of a view on the price"),
    (r"\b(price[sd]?|pricing|valu(?:e[sd]?|ation|ations|ing)|multiples?|worth|market cap\w*|per share|earnings yield|quot(?:e|ed|es))\b", "a price or a value"),
    (r"\b(p/?e|ev|ev/\w+)\b|\d\s?[x×](?!\w)|\d\s+times\b|\btimes\s+(?:earnings|revenue|sales|ebitda|profit)", "a multiple"),
    (r"[$€£₾]", "an amount of money"),  # these sentences hold shares and rates only
    (r"\b(should|recommend\w*|advi[sc]e\w*|attractive|investors?)\b", "advice"),
)), (VERDICT, "a verdict"))

Point = tuple[int, Decimal | None]  # a fiscal year and its stored value; none where the cell is empty


def refused(text: str) -> str | None:
    """Why this text may not be shown, or None when it may."""
    counted = re.sub("“[^”]*”", "", text)  # a point in a quoted name ("Telecom. Equipment") or inside a number ends no sentence
    if len(re.findall(r"[.!?](?=\s|$)", counted)) != 1 or not text.endswith("."):
        return "more or less than one sentence"
    return next((why for pattern, why in FORBIDDEN if pattern.search(text)), None)


def _rounded(value: Decimal) -> Decimal:
    return (value * 100).quantize(Decimal("0.1"), ROUND_HALF_UP)


def percent(value: Decimal) -> str:
    """As the site writes it: 71.7%, −3.0%, 1,250.0%."""
    shown = _rounded(value)
    return f"{'−' if shown < 0 else ''}{abs(shown):,.1f}%"


def sentence(form: str, points: Sequence[Point], reference: str = "") -> str | None:
    """`points` are the fiscal years shown, oldest first; the last is the one spoken of. None when it has no value: the cell's
    own reason stands there instead. An earlier year without a value is passed over. `reference`: industries.Industries.reference()."""
    if not points or points[-1][1] is None:
        return None
    year, now = points[-1]
    text = form.format(value=percent(now), year=f"fiscal {year}")
    earlier = next(((then, value) for then, value in points[:-1] if value is not None), None)
    if earlier:
        then, value = earlier
        was, is_ = _rounded(value), _rounded(now)
        text += f", the same as in fiscal {then}" if was == is_ else f", {'up' if is_ > was else 'down'} from {percent(value)} in fiscal {then}"
    text += f"; {reference}." if reference else "."
    if why := refused(text):
        raise ValueError(f"its sentence holds {why}")
    return text

