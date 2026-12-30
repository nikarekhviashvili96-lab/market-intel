"""The Federal Reserve Board's own files (D-717; docs/domain/fred-replacement.md §7, read on the Board's pages 2026-12-28).
The daily job reads two series here (ingest/economy.py `BOARD`): the 10-year Treasury yield, `DGS10`, in place of FRED's
(the owner's word of 2026-12-30 on D-703, for this one series), and the federal funds rate as a series of its own beside
FRED's (`FRBFEDFUNDS`; the owner's order of 2026-12-28, D-741). The site's other figures of these ids still come from
FRED: that switch is NOT made, the owner decides first. The comparison below is started by hand
(.github/workflows/ingest.yml, `compare_board`; D-727).

The two files the release pages link under "XML", which stay after the Data Download Program is retired:
`/releases/h15/data/FRB_h15_xml.zip` (H.15, the Treasury yields and the federal funds rate) and
`/releases/h10/data/FRB_h10_xml.zip` (H.10, exchange rates). Each is a zip holding one SDMX "compact" XML file: a
`Series` element per series (`SERIES_NAME`, `FREQ`, `UNIT`), an `Obs` per date (`TIME_PERIOD`, `OBS_VALUE`,
`OBS_STATUS`). They are read into the ids, units and dates the site stores today for the same series from FRED, so a
later switch would change the source only. The target range (DFEDTARU) is not here: the Board publishes no data file
of it.

Rules:
- one request per file, never repeated, never redirected; the answer and the unpacked file are capped in size;
- a row whose status is "ND", "NA" or "NC" (its value is the mark -9999) is a missing day: skipped, never a number;
- anything unexpected in a series asked for — absent or twice, another unit or frequency, a value that is no number, a date out
  of order, a document type declaration — refuses the whole file with a fixed message. No text of the file is ever
  printed or put into a message.

`python -m ingest.board compare [--since YYYY-MM-DD]` — the dry comparison: reads both files and FRED's answers for
the same 15 series (environment: `FRED_API_KEY`, never printed) and prints, per series, counts only. It stores
nothing: this module opens no database connection and loads nothing of the storage layer — FRED's answer is parsed by
`ingest.fred` as it is, and the request itself is repeated here from `ingest/job.py` (`fred_fetch`), because that
module loads the database driver. The key travels in the request's address: never switch on httpx's INFO logging in
a process that runs this, it prints that address. Exit 0: every series compared; 1: a file or a series could not be read; 2: usage,
or no key.
"""

from __future__ import annotations

import datetime as dt
import io
import json
import os
import re
import sys
import time
import zipfile
import zlib
from collections.abc import Mapping
from dataclasses import dataclass
from decimal import Decimal
from typing import Any, BinaryIO
from xml.parsers import expat

import httpx

from ingest.fred import FredParseError, Observation, ParsedSeries, parse_observations

HOST = "www.federalreserve.gov"
# the readers' own User-Agent (ingest/georgia.py); the archive is asked for as it is, so that the size counted is the
# size received — an answer packed once more on the way is refused, not unpacked
HEADERS = {"User-Agent": "market-intel/1.0 (personal dashboard)", "Accept-Encoding": "identity"}
BOARD_SECONDS = 60  # the readers' limit (ingest/georgia.py `_get`); httpx counts it per step of the request
BOARD_TOTAL_SECONDS = 300.0  # so the whole answer has a limit of its own
MAX_ZIP_BYTES = 50 * 1024 * 1024  # the answers were 4.3 MB and 2.1 MB on 2026-12-28
MAX_XML_BYTES = 150 * 1024 * 1024  # the unpacked files were 71 MB and 27 MB
MAX_ROWS = 60_000  # per series; the longest, the federal funds rate, held 26,473 days and grows by 365 a year
FRED_URL = "https://api.stlouisfed.org/fred/series/observations"  # as ingest/job.py; a test holds the two together
FRED_SECONDS = 30.0
FRED_TOTAL_SECONDS = 120.0
MAX_FRED_BYTES = 20 * 1024 * 1024  # one series' whole answer; eleven years of days are well under 1 MB
FRED_PAUSE = 0.5  # seconds between two requests to FRED: one at a time, unhurried
DEFAULT_DAYS = 4018  # eleven years: about what the job keeps of a daily series

FRB_COMMON = "http://www.federalreserve.gov/structure/compact/common"
MISSING = {"ND", "NA", "NC"}  # "No data", "Not available", "Not calculable" (CL_OBS_STATUS)
NO_DATA_MARK = Decimal("-9999")
_NUMBER = re.compile(r"-?\d+(\.\d+)?")
_DATE = re.compile(r"\d{4}-\d{2}-\d{2}")


class BoardParseError(FredParseError):
    """The file is not what the Board publishes; nothing from it may be stored."""


class BoardFetchError(RuntimeError):
    """The Board's server did not give the file."""


@dataclass(frozen=True)
class Release:
    url: str
    member: str  # the data file inside the archive
    namespace: str  # of its Series elements
    unit: str
    low: Decimal  # a value at or beyond a bound is no rate
    high: Decimal


@dataclass(frozen=True)
class Wanted:
    release: str
    code: str  # the Board's SERIES_NAME
    frequency: str  # "8" Daily, "9" Business day (CL_FREQ)
    currency: str


RELEASES: dict[str, Release] = {
    "H15": Release(
        f"https://{HOST}/releases/h15/data/FRB_h15_xml.zip",
        "H15_data.xml",
        "http://www.federalreserve.gov/structure/compact/H15_H15",
        "Percent:_Per_Year",
        Decimal("-10"),
        Decimal("100"),
    ),
    "H10": Release(
        f"https://{HOST}/releases/h10/data/FRB_h10_xml.zip",
        "H10_data.xml",
        "http://www.federalreserve.gov/structure/compact/H10_H10",
        "Currency",
        Decimal("0"),
        Decimal("100000"),
    ),
}

# the site's id → the Board's series, confirmed on the Board's own file (docs/domain/fred-replacement.md §7.3)
SERIES: dict[str, Wanted] = {
    "DGS1MO": Wanted("H15", "RIFLGFCM01_N.B", "9", "NA"),
    "DGS3MO": Wanted("H15", "RIFLGFCM03_N.B", "9", "NA"),
    "DGS6MO": Wanted("H15", "RIFLGFCM06_N.B", "9", "NA"),
    "DGS1": Wanted("H15", "RIFLGFCY01_N.B", "9", "NA"),
    "DGS2": Wanted("H15", "RIFLGFCY02_N.B", "9", "NA"),
    "DGS3": Wanted("H15", "RIFLGFCY03_N.B", "9", "NA"),
    "DGS5": Wanted("H15", "RIFLGFCY05_N.B", "9", "NA"),
    "DGS7": Wanted("H15", "RIFLGFCY07_N.B", "9", "NA"),
    "DGS10": Wanted("H15", "RIFLGFCY10_N.B", "9", "NA"),
    "DGS20": Wanted("H15", "RIFLGFCY20_N.B", "9", "NA"),
    "DGS30": Wanted("H15", "RIFLGFCY30_N.B", "9", "NA"),
    "DFF": Wanted("H15", "RIFSPFF_N.D", "8", "NA"),  # every calendar day, as FRED's "Daily, 7-Day"
    "DEXUSEU": Wanted("H10", "RXI$US_N.B.EU", "9", "EUR"),  # US dollars per euro
    "DEXUSUK": Wanted("H10", "RXI$US_N.B.UK", "9", "GBP"),  # US dollars per pound
    "DEXJPUS": Wanted("H10", "RXI_N.B.JA", "9", "JPY"),  # yen per US dollar
}


# ── the file ──────────────────────────────────────────────────────────────────────────────────────────────────────────
class _Reader:
    """The expat handlers of one file: collects the wanted series, refuses anything unexpected."""

    def __init__(self, release: str, only: frozenset[str] | None = None) -> None:
        spec = RELEASES[release]
        self.release, self.spec = release, spec
        self.series_tag, self.obs_tag = f"{spec.namespace} Series", f"{FRB_COMMON} Obs"
        self.by_code = {w.code: site_id for site_id, w in SERIES.items()
                        if w.release == release and (only is None or site_id in only)}
        self.rows: dict[str, list[Observation]] = {}
        self.missing: dict[str, list[dt.date]] = {}
        self.current: str | None = None  # the site id of the wanted series being read
        self.previous: dt.date | None = None

    def start(self, tag: str, attrs: dict[str, str]) -> None:
        if tag == self.series_tag:
            self.current = None
            site_id = self.by_code.get(attrs.get("SERIES_NAME", ""))
            if site_id is None:
                return
            if site_id in self.rows:
                raise BoardParseError(f"Board {site_id}: the series appears twice in the file")
            wanted = SERIES[site_id]
            found = (attrs.get("UNIT"), attrs.get("UNIT_MULT"), attrs.get("FREQ"), attrs.get("CURRENCY"))
            if found != (self.spec.unit, "1", wanted.frequency, wanted.currency):
                raise BoardParseError(f"Board {site_id}: the series is in another unit, frequency or currency")
            self.rows[site_id], self.missing[site_id] = [], []
            self.current, self.previous = site_id, None
        elif tag == self.obs_tag and self.current is not None:
            self.row(self.current, attrs)

    def end(self, tag: str) -> None:
        if tag == self.series_tag:
            self.current = None

    def row(self, site_id: str, attrs: dict[str, str]) -> None:
        text = attrs.get("TIME_PERIOD", "")
        try:
            if not _DATE.fullmatch(text):
                raise ValueError
            day = dt.date.fromisoformat(text)
        except ValueError:
            raise BoardParseError(f"Board {site_id}: a row without a valid date") from None
        if self.previous is not None and day <= self.previous:
            raise BoardParseError(f"Board {site_id}: a repeated or out-of-order date")
        self.previous = day
        if len(self.rows[site_id]) + len(self.missing[site_id]) >= MAX_ROWS:
            raise BoardParseError(f"Board {site_id}: more rows than the limit")
        status = attrs.get("OBS_STATUS")
        if status in MISSING:
            self.missing[site_id].append(day)  # whatever its value says: a missing day is never a number
            return
        if status != "A":
            raise BoardParseError(f"Board {site_id}: a row with an unknown status")
        number = attrs.get("OBS_VALUE", "")
        if not _NUMBER.fullmatch(number):
            raise BoardParseError(f"Board {site_id}: a value that is not a number")
        value = Decimal(number)
        if value == NO_DATA_MARK:
            raise BoardParseError(f"Board {site_id}: the no-data mark on a row marked normal")
        if not self.spec.low < value < self.spec.high:
            raise BoardParseError(f"Board {site_id}: a value out of range")
        self.rows[site_id].append(Observation(day, _plain(value)))

    def refuse_declaration(self, *_: Any) -> None:
        raise BoardParseError(f"Board {self.release}: the file declares a document type")

    def result(self) -> dict[str, ParsedSeries]:
        out: dict[str, ParsedSeries] = {}
        for site_id in self.by_code.values():
            if site_id not in self.rows:
                raise BoardParseError(f"Board {self.release}: the file lacks the series of {site_id}")
            if not self.rows[site_id]:
                raise BoardParseError(f"Board {site_id}: no observation in the file")
            out[site_id] = ParsedSeries(tuple(self.rows[site_id]), tuple(self.missing[site_id]))
        return out


def _plain(value: Decimal) -> Decimal:
    """357.7300 → 357.73 and 10.00 → 10, never 1E+1 (as ingest/georgia.py)."""
    return Decimal(format(value.normalize(), "f"))


def parse_data(source: BinaryIO, release: str, only: frozenset[str] | None = None) -> dict[str, ParsedSeries]:
    """The Board's data file of `release` ("H15" or "H10") → the site's series of that release, oldest day first.
    `only`: these series alone — what is wrong with another one of the file is then not looked at."""
    reader = _Reader(release, only)
    parser = expat.ParserCreate("utf-8", " ")  # read as UTF-8 whatever the file's first line names
    parser.StartElementHandler = reader.start
    parser.EndElementHandler = reader.end
    # no document type, so no entity of the file's own: a file can neither grow when read nor name another file
    parser.StartDoctypeDeclHandler = reader.refuse_declaration
    parser.EntityDeclHandler = reader.refuse_declaration
    parser.SetParamEntityParsing(expat.XML_PARAM_ENTITY_PARSING_NEVER)
    try:
        parser.ParseFile(source)
    except BoardParseError:
        raise
    except (expat.ExpatError, LookupError, ValueError):  # an encoding it cannot read is one of the last two
        raise BoardParseError(f"Board {release}: the file is not well-formed XML") from None
    return reader.result()


def parse_zip(data: bytes, release: str, only: frozenset[str] | None = None) -> dict[str, ParsedSeries]:
    """The archive as the Board serves it → its series. Read in memory: nothing is unpacked to the disk."""
    spec = RELEASES[release]
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            try:
                info = archive.getinfo(spec.member)
            except KeyError:
                raise BoardParseError(f"Board {release}: the archive lacks its data file") from None
            if info.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED):
                raise BoardParseError(f"Board {release}: the data file is packed in an unexpected way")
            if info.file_size > MAX_XML_BYTES:
                raise BoardParseError(f"Board {release}: the data file is larger than the limit")
            with archive.open(info) as member:  # reads at most the size the archive states, checked above
                return parse_data(member, release, only)  # type: ignore[arg-type]
    except BoardParseError:
        raise
    except (zipfile.BadZipFile, zlib.error, EOFError, NotImplementedError, RuntimeError, OSError, ValueError):
        raise BoardParseError(f"Board {release}: the answer is not a zip archive") from None


_now = time.monotonic


class _Refused(Exception):
    """An answer beyond a limit; the message is fixed text."""


def _body(chunks: Any, most: int, seconds: float) -> bytes:
    """The answer's bytes, refused once they pass `most` bytes or `seconds` in all."""
    began = _now()
    parts: list[bytes] = []
    size = 0
    for chunk in chunks:
        size += len(chunk)
        if size > most:
            raise _Refused("the answer is larger than the limit")
        if _now() - began > seconds:
            raise _Refused("the answer took longer than the limit")
        parts.append(chunk)
    return b"".join(parts)


def fetch_zip(client: httpx.Client, release: str) -> bytes:
    """One request for the release's archive: no retry, no redirect, at most MAX_ZIP_BYTES and BOARD_TOTAL_SECONDS."""
    url = RELEASES[release].url
    try:
        with client.stream("GET", url, headers=HEADERS, timeout=BOARD_SECONDS, follow_redirects=False) as response:
            if response.status_code != 200:
                raise BoardFetchError(f"Board {release}: {HOST} answered HTTP {response.status_code}")
            if response.headers.get("Content-Encoding", "identity").strip().lower() != "identity":
                raise BoardFetchError(f"Board {release}: the answer is packed in an unexpected way")
            return _body(response.iter_raw(), MAX_ZIP_BYTES, BOARD_TOTAL_SECONDS)  # the bytes as sent, counted as sent
    except _Refused as exc:
        raise BoardFetchError(f"Board {release}: {exc}") from None
    except httpx.HTTPError as exc:
        raise BoardFetchError(f"Board {release}: request failed: {type(exc).__name__}") from None


def read_release(client: httpx.Client, release: str) -> dict[str, ParsedSeries]:
    return parse_zip(fetch_zip(client, release), release)


# ── the dry comparison with FRED ──────────────────────────────────────────────────────────────────────────────────────
@dataclass(frozen=True)
class Comparison:
    both: int  # days with a value on both sides
    only_board: int
    only_fred: int
    differ: int  # days in both whose values differ by more than half a unit of FRED's last decimal
    largest: Decimal | None  # the largest difference among the days in both
    first: dt.date | None  # the first and the last day in both
    last: dt.date | None


def compare(ours: ParsedSeries, theirs: ParsedSeries, start: dt.date, end: dt.date) -> Comparison:
    """The Board's series against FRED's, on the days from `start` to `end`. A missing day counts on neither side."""
    board = {o.date: o.value for o in ours.observations if start <= o.date <= end}
    fred = {o.date: o.value for o in theirs.observations if start <= o.date <= end}
    both = sorted(board.keys() & fred.keys())
    decimals = max((-int(v.as_tuple().exponent) for v in fred.values()), default=0)
    half_unit = Decimal(1).scaleb(-max(decimals, 0)) / 2
    gaps = [abs(board[day] - fred[day]) for day in both]
    return Comparison(
        both=len(both),
        only_board=len(board.keys() - fred.keys()),
        only_fred=len(fred.keys() - board.keys()),
        differ=sum(1 for gap in gaps if gap > half_unit),
        largest=max(gaps) if gaps else None,
        first=both[0] if both else None,
        last=both[-1] if both else None,
    )


class _FredFailed(Exception):
    """FRED's side of one series could not be read; the message is fixed text, never FRED's own and never the key."""


def fred_series(client: httpx.Client, api_key: str, series_id: str, start: dt.date, end: dt.date) -> ParsedSeries:
    """One series from FRED, asked as the job asks it (ingest/job.py `fred_fetch`) and parsed by ingest.fred."""
    params = {
        "series_id": series_id,
        "api_key": api_key,
        "file_type": "json",
        "observation_start": start.isoformat(),
        "observation_end": end.isoformat(),
    }
    try:
        with client.stream("GET", FRED_URL, params=params, timeout=FRED_SECONDS, follow_redirects=False) as response:
            body = _body(response.iter_bytes(), MAX_FRED_BYTES, FRED_TOTAL_SECONDS)
    except _Refused as exc:
        raise _FredFailed(f"FRED: {exc}") from None
    except httpx.TimeoutException as exc:
        raise TimeoutError(type(exc).__name__) from None
    except httpx.HTTPError as exc:
        raise _FredFailed(f"FRED request failed: {type(exc).__name__}") from None
    try:
        payload = json.loads(body)
    except (ValueError, RecursionError):
        raise _FredFailed(f"FRED answered HTTP {response.status_code} with a body that is not JSON") from None
    if isinstance(payload, dict) and ("error_code" in payload or "error_message" in payload):
        raise _FredFailed("FRED refused the request")  # its own words may repeat the key: never shown
    if response.status_code != 200:
        raise _FredFailed(f"FRED answered HTTP {response.status_code}")
    try:
        return parse_observations(payload)
    except FredParseError:
        raise _FredFailed("FRED's answer is not a valid series") from None


def _line(series_id: str, result: Comparison) -> str:
    largest = "none" if result.largest is None else format(_plain(result.largest), "f")
    return (
        f"{series_id}: in both {result.both}, only at the Board {result.only_board}, only at FRED {result.only_fred}, "
        f"differ {result.differ}, largest difference {largest}, first {result.first or 'none'}, last {result.last or 'none'}"
    )


USAGE = "usage: python -m ingest.board compare [--since YYYY-MM-DD]"


def main(argv: list[str], client: httpx.Client | None = None, environ: Mapping[str, str] | None = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")  # L-001
    end = dt.datetime.now(dt.timezone.utc).date()
    start = end - dt.timedelta(days=DEFAULT_DAYS)
    try:
        if argv[:1] != ["compare"] or len(argv) not in (1, 3) or (len(argv) == 3 and argv[1] != "--since"):
            raise ValueError
        if len(argv) == 3:
            if not _DATE.fullmatch(argv[2]):
                raise ValueError
            start = dt.date.fromisoformat(argv[2])
    except ValueError:
        print(USAGE, file=sys.stderr)
        return 2
    api_key = (os.environ if environ is None else environ).get("FRED_API_KEY", "").strip()
    if not api_key:
        print("FRED_API_KEY is not set: nothing was asked, nothing compared", file=sys.stderr)
        return 2
    if client is None:
        with httpx.Client() as own:
            return _compare_all(own, api_key, start, end)
    return _compare_all(client, api_key, start, end)


def _compare_all(client: httpx.Client, api_key: str, start: dt.date, end: dt.date) -> int:
    ours: dict[str, ParsedSeries] = {}
    try:
        for release in RELEASES:
            ours.update(read_release(client, release))
    except (BoardFetchError, BoardParseError) as exc:
        print(f"{exc}: nothing compared, nothing was stored", file=sys.stderr)
        return 1
    compared = 0
    timed_out = False
    for index, series_id in enumerate(SERIES):
        if timed_out:
            print(f"{series_id}: not compared (skipped, an earlier request to FRED timed out)")
            continue
        if index:
            time.sleep(FRED_PAUSE)
        try:
            theirs = fred_series(client, api_key, series_id, start, end)
        except TimeoutError as exc:
            timed_out = True
            print(f"{series_id}: not compared (FRED request failed: {exc})")
            continue
        except _FredFailed as exc:
            print(f"{series_id}: not compared ({exc})")
            continue
        print(_line(series_id, compare(ours[series_id], theirs, start, end)))
        compared += 1
    print(f"compared {compared} of {len(SERIES)} series; nothing was stored")
    return 0 if compared == len(SERIES) else 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
