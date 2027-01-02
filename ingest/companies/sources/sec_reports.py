"""The first source of the door: a company's annual reports at the SEC, from its collected figures, which the job has completed from the newest report's own
data file where they carry only its cover (foreign.py)."""

from __future__ import annotations

import datetime as dt
from collections.abc import Sequence

from ingest.companies.door import Company, Year
from ingest.companies.figures import Figures, from_sec


class _Sec:
    place, way, words = 1, "sec", "the SEC"

    def __init__(self) -> None:
        self._last: tuple[Company, Figures] | None = None  # one company is asked for several years in a row; held itself, for a freed object's id comes back

    def _all(self, company: Company) -> Figures:
        if self._last is None or self._last[0] is not company:
            self._last = company, from_sec(company.collected, company.cik, company.lines, company.names, company.since, company.currency, company.year_end_month)
        return self._last[1]

    def knows(self, company: Company) -> bool:
        return bool(self._all(company).years)

    def years(self, company: Company) -> Sequence[dt.date]:
        return [year.end for year in self._all(company).years]

    def year(self, company: Company, end: dt.date) -> Year | None:
        """The year's own figures; the days before the first year go with that one, for its opening balance."""
        found, ends = self._all(company), self.years(company)
        if end not in ends:
            return None
        after = max((day for day in ends if day < end), default=dt.date.min)

        def own(day: dt.date) -> bool:
            return after < day <= end
        return Year(end, company.rules, company.currency, tuple(figure for figure in found.all if own(figure.end)), tuple(gap for gap in found.gaps if own(gap.end)))

    def last_read(self, company: Company) -> dt.datetime | None:
        return company.last_read.get(self.way)


SOURCE = _Sec()
