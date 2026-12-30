"""The proof of the SEC's data on real companies (PLAN-0017 T0, T10): python -m ingest.companies.prove <folder>

It asks the SEC for the ticker list, for each company's record and figures, and for the pages quoted in
docs/domain/companies-sources.md, and answers T0's questions as lines that begin with PROOF or NOTE: fixed words, counts
and the names of tags and fields (each checked for its form first — the log is public). A "no" is an answer; "NOT ANSWERED"
is not, and makes the exit code 1.

After that it asks, for each of the ten, for the own data files of its three newest annual reports, which together hold five fiscal years
when each holds three, and looks for revenue and operating income by segment in them (ingest/companies/segments.py): each year against
the company's own total, the reports joined, a renamed or re-cut segment seen in the year two reports share. First every company's
newest report, then the one before, then the third, so that a limit of time or size costs the oldest files first. This part comes last,
when the rest is saved and answered, so nothing that happens in it can cost an answer of the ten companies. Which segments, with which
amounts, stands in segments.json, not in the log; every file read is saved as it came, so each rule can be tried again without a request.

Every raw answer is saved in the folder as it came, and answers.json holds what the lines are too short for. Nothing
that holds the contact line is saved or printed: the run stops instead.
"""

from __future__ import annotations

import datetime as dt
import json
import re
import sys
import time
from collections.abc import Callable, Iterable
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

from ingest.companies import sec, segments

# The three of T0, and the rest of the first ten the owner named: their answers are looked at before a figure of them is stored.
COMPANIES = ("MSFT", "WMT", "BA", "AAPL", "GOOGL", "AMZN", "META", "NVDA", "TSLA", "PG")
SEGMENTS_OF = COMPANIES
SEGMENT_LINES = ("revenue", "operating income")  # which names they may have: ingest/companies/segments.py
REPORTS = 3  # annual reports of a company, the newest first: three years in each make five fiscal years, and two years are told twice
MAX_SEGMENT_BYTES = 250_000_000  # of all their data files together; the three real ones of 2026-12-30 were 1.9, 3.8 and 10.9 MB
SEGMENT_SECONDS = 300.0  # from the run's start: later no further file is asked for, and the step's seven minutes are not reached
NAMES_KEPT = 200  # names by segment of one file that segments.json lists
NUMBER = re.compile(r"[0-9]{10}-[0-9]{2}-[0-9]{6}")
STILL_USED = dt.timedelta(days=400)  # a tag's last filing is at most this much older than the company's last one

# our words for a line → the tags whose names say it. Patterns, not a list from memory: the proof shows what is there.
LINES = {
    "operating lease liabilities": r"OperatingLeaseLiabilit",
    "operating lease cost": r"Leases?(?:Rent)?(?:Cost|Expense)",
    "discount rate of operating leases": r"OperatingLease\w*DiscountRate",
    "interest expense": r"Interest\w*Expense",
    "share-based pay": r"(?:Share|Stock)Based(?:Compensation|PaymentArrangement)",
    "non-controlling interests": r"MinorityInterest|NoncontrollingInterest",
    "preferred shares": r"Preferred(?:Stock|Share|Unit)",
}
FIELDS = {"filing": "accn", "form": "form", "period": "end", "filing date": "filed"}  # what we ask → the field expected
SEGMENT = re.compile(r"segment|dimension|member|axis", re.IGNORECASE)
INDUSTRY = re.compile(r"sic|naics|industr", re.IGNORECASE)
NAME = re.compile(r"[A-Za-z][A-Za-z0-9_-]{0,199}")
NAMES_IN_A_LINE = 12

QUOTED = {  # the domain note's sentences, in its words
    "services": (
        "These APIs do not require any authentication or API keys to access.",
        "This JSON data structure contains metadata such as current name, former name, and stock exchanges and ticker symbols",
        "The company-concept API returns all the XBRL disclosures from a single company (CIK) and concept",
        "This API returns all the company concepts data for a company into a single API call:",
        "API aggregates one fact for each reporting entity that is last filed",
        "The APIs are updated in real-time as filings are disseminated.",
        "the xbrl APIs are updated with a typical processing delay of under a minute.",
        "Apply to the entire filing entity",
        "data.sec.gov does not support Cross Origin Resource Scripting (CORS).",
        "Automated access must comply with SEC.gov's Privacy and Security Policy, as described in the Developer FAQs.",
    ),
    "data-sets": (
        "The Financial Statement Data Sets below provide the numeric information from the face financials of all financial statements.",
        "This data is extracted from corporate financial reports filed with the Commission",
        "we cannot guarantee the accuracy of the data sets.",
        "Investors should review the full Commission filings before making any investment decision.",
    ),
    "developers": (
        "please use efficient scripting, downloading only what you need and please moderate requests to minimize server load.",
        "Current guidelines limit each user to a total of no more than 10 requests per second, regardless of the number of machines used to submit requests.",
        "we reserve the right to block IP addresses that submit excessive requests.",
        'The SEC does not allow "unclassified" bots or automated tools to crawl the site.',
    ),
    "access": (
        "Current max request rate: 10 requests/second.",
        "Please declare your user agent in request headers:",
        "SEC reserves the right to limit request rates to preserve fair access for all users.",
    ),
    "questions": (
        "Please declare your user agent in request headers:",
        "Note that our current maximum access rate is 10 requests per second.",
        "All Government-created content on sec.gov and EDGAR public filing content are free to access and reuse. See Website Dissemination for our permissions policy.",
        "Very little. Examples include stock art photos used to illustrate various sec.gov pages.",
    ),
    "privacy": (
        "limit users to a total of no more than 10 requests per second",
        "We reserve the right to block IP addresses that submit excessive requests.",
        "Please consider appropriate citation to the SEC as the source.",
    ),
}
IN_PART = {  # sentences the note has only in part: the paragraph around each is saved whole
    "how access resumes after a block": ("privacy", "Once the rate of requests has dropped below the threshold for 10 minutes"),
    "what is public information": ("privacy", "is considered public information and may be copied or further distributed"),
}
WRITTEN_ON = {  # the addresses this code uses, looked for in the SEC's own pages
    "the ticker list": ("access", "company_tickers.json"),
    "a company's record": ("services", "data.sec.gov/submissions/CIK"),
    "a company's figures": ("services", "data.sec.gov/api/xbrl/companyfacts/CIK"),
}


class HoldsContact(Exception):
    """Something to be saved or printed holds the contact line."""


# ── the answers, each from one JSON the SEC sent ───────────────────────────────────────────────────────────────────
Figure = tuple[str, dict[str, Any]]  # its tag as "us-gaap:Assets", and the figure with its fields


def ciks(tickers: Any) -> dict[str, int]:
    """Ticker → the SEC's number, for our companies found in the list."""
    return {ticker: cik for ticker, cik in sec.ticker_numbers(tickers).items() if ticker in COMPANIES}


def figures(facts: Any) -> list[Figure]:
    """Every figure of a company; NotRead when the answer has another shape than the one expected."""
    try:
        found = [(f"{space}:{name}", figure) for space, tags in facts["facts"].items() for name, tag in tags.items()
                 for rows in tag["units"].values() for figure in rows]
    except (KeyError, TypeError, AttributeError):
        found = []
    if not found or not all(isinstance(figure, dict) for _, figure in found):
        raise sec.NotRead("the answer has another shape than the one expected")
    return found


def names(found: Iterable[str]) -> list[str]:
    """Names in the form of a name, sorted, each once; anything else is left out of the public log."""
    return sorted({name for name in found if all(NAME.fullmatch(part) for part in name.split(":"))})


def listed(found: list[str]) -> str:
    more = f" and {len(found) - NAMES_IN_A_LINE} more" if len(found) > NAMES_IN_A_LINE else ""
    return ", ".join(found[:NAMES_IN_A_LINE]) + more if found else "none"


def day(value: Any) -> dt.date | None:
    try:
        return dt.date.fromisoformat(value)
    except (TypeError, ValueError):
        return None


def segment_answer(found: list[Figure]) -> str:
    fields = {field for _, figure in found for field in figure if SEGMENT.search(field)}
    with_one = sum(any(figure.get(field) for field in fields) for _, figure in found)
    where = f", in the fields {listed(names(fields))}" if with_one else ""
    return f"{'carried' if with_one else 'not carried'} ({with_one} of {len(found)} figures{where})"


def field_answer(found: list[Figure], what: str) -> str:
    field = FIELDS[what]
    is_day = what in ("period", "filing date")
    count = sum(1 for _, figure in found if (day(figure.get(field)) if is_day else isinstance(figure.get(field), str) and figure[field].strip()))
    word = "carried by every figure" if count == len(found) else "carried by some figures" if count else "not carried"
    return f"{word} ({count} of {len(found)}, field {field})"


def tags_of(found: list[Figure], line: str) -> dict[str, dict[str, Any]]:
    """The tags whose names say this line: how many figures, their last period and filing, and whether still in use."""
    said = re.compile(LINES[line])
    last_filing = max((filed for _, figure in found if (filed := day(figure.get("filed")))), default=None)
    tags: dict[str, dict[str, Any]] = {}
    for tag, figure in found:
        if said.search(tag.partition(":")[2]):
            row = tags.setdefault(tag, {"figures": 0, "last period": "", "last filed": ""})
            row["figures"] += 1
            for name, field in (("last period", "end"), ("last filed", "filed")):
                if day(figure.get(field)):
                    row[name] = max(row[name], figure[field])
    for row in tags.values():
        filed = day(row["last filed"])
        row["in use"] = bool(filed and last_filing and last_filing - filed <= STILL_USED)
    return tags


def tag_answer(tags: dict[str, dict[str, Any]]) -> str:
    if not tags:
        return "not found"
    used = names([tag for tag, row in tags.items() if row["in use"]])
    old = len(tags) - sum(row["in use"] for row in tags.values())
    return f"{'found' if used else 'found, but in no recent filing'} (in use: {listed(used)}; no longer in use: {old})"


def industry_answer(record: Any) -> str:
    if not isinstance(record, dict) or not record:
        raise sec.NotRead("the answer has another shape than the one expected")
    fields = names([field for field, value in record.items() if INDUSTRY.search(field) and isinstance(value, str | int) and str(value).strip()])
    return f"carried (fields {listed(fields)})" if fields else "not carried"


# ── the newest annual report's own file ────────────────────────────────────────────────────────────────────────────
def newest_annual(record: Any) -> tuple[str, str]:
    """The number and the main document of the newest annual report (a 10-K, not a correction of one) in a company's record."""
    try:
        recent = record["filings"]["recent"]
        rows = list(zip(recent["form"], recent["filingDate"], recent["accessionNumber"], recent["primaryDocument"], strict=True))
        _, number, document = max((filed, number, document) for form, filed, number, document in rows if form == "10-K" and day(filed))
    except (KeyError, TypeError, ValueError):
        raise sec.NotRead("the record names no annual report in the shape expected") from None
    if not (isinstance(number, str) and re.fullmatch(r"[0-9]{10}-[0-9]{2}-[0-9]{6}", number) and isinstance(document, str)):
        raise sec.NotRead("the record names no annual report in the shape expected")
    return number, document


def annual_numbers(found: list[Figure]) -> dict[str, str]:
    """The annual reports (10-K) a company's figures name: number → the day it was filed."""
    filed: dict[str, str] = {}
    for _, figure in found:
        number, date = figure.get("accn"), figure.get("filed")
        if figure.get("form") == "10-K" and isinstance(number, str) and NUMBER.fullmatch(number) and day(date):
            filed[number] = max(filed.get(number, ""), date)
    return filed


def annuals(record: Any, older: dict[str, str]) -> list[tuple[str, str | None]]:
    """The newest annual reports, at most REPORTS, the newest first: the number and the main document of each. The record names them; it
    holds a company's last thousand filings only, so where it names fewer, the figures' own numbers of reports filed before those add the
    rest, without a document: the folder's list then says the file's name."""
    try:
        recent = record["filings"]["recent"]
        rows = list(zip(recent["form"], recent["filingDate"], recent["accessionNumber"], recent["primaryDocument"], strict=True))
        named = sorted(((filed, number, document) for form, filed, number, document in rows if form == "10-K" and day(filed)), reverse=True)[:REPORTS]
    except (KeyError, TypeError, ValueError):
        named = []
    if not named or not all(isinstance(number, str) and NUMBER.fullmatch(number) and isinstance(document, str) for _, number, document in named):
        raise sec.NotRead("the record names no annual report in the shape expected")
    before = sorted(((filed, number) for number, filed in older.items() if filed < named[-1][0]), reverse=True)
    return [*((number, document) for _, number, document in named), *((number, None) for _, number in before)][:REPORTS]


def data_file(listing: Any) -> str:
    """The name of the one data file in the list of a report's files."""
    try:
        found = {row["name"]: str(row.get("size", "")) for row in listing["directory"]["item"] if row["name"].endswith("_htm.xml")}
    except (KeyError, TypeError, AttributeError):
        raise sec.NotRead("the list of the report's files has another shape than the one expected") from None
    if len(found) != 1:
        raise sec.NotRead(f"the list of the report's files names {len(found)} data files, not one")
    [(name, size)] = found.items()
    if re.fullmatch("[0-9]{1,15}", size) and int(size) > sec.MAX_BYTES:
        raise sec.NotRead("the report's data file is larger than this reader takes")
    return name


def by_segment(joined: segments.Series, line: str) -> str:
    years = joined.years.get(line)
    if not years:
        return "not found"
    exact = sum(table.verdict.startswith("exact") for table in years)
    own = all(name in (*segments.REVENUE, segments.INCOME) for name in joined.names[line])
    return (f"found under {segments.OWN_NAME if own else segments.OTHER_NAME} ({len(years)} years from {joined.joined} reports; to the dollar "
            f"the company's total in {exact}, not shown in {len(years) - exact}; newest year: {len(years[0].segments)} segments, {len(years[0].items)} other "
            f"items; segments renamed: {len(joined.renamed)}; reports left out: {len(joined.left_out)})")


def kept_table(table: segments.Table, hints: list[str] | None = None) -> dict[str, Any]:
    def text(values: dict[str, Any]) -> dict[str, str]:
        return {name: str(value) for name, value in values.items()}

    kept = {"name": table.tag, "from": str(table.start), "to": str(table.end), "currency": table.currency,
            "total": None if table.total is None else str(table.total), "segments": text(table.segments), "other items": text(table.items),
            "sums the company gives": text(table.subtotals), "items inside the segments": text(table.inside),
            "lines under other names": text(table.named), "total under": table.total_under or table.tag, "rounding the file states": str(table.rounding),
            "difference": None if table.difference is None else str(table.difference), "amounts with two values": table.unsure, "verdict": table.verdict}
    return kept | ({"the difference stands under": hints} if hints else {})


def kept_series(joined: segments.Series) -> dict[str, Any]:
    return {"reports joined": joined.joined, "segments renamed": joined.renamed, "reports left out": joined.left_out,
            "comparable since": None if joined.since is None else str(joined.since), "what each line is": joined.kinds,
            "lines": {line: {"names": joined.names[line], "years": [kept_table(table) for table in years]} for line, years in joined.years.items()}}


# ── the SEC's pages ────────────────────────────────────────────────────────────────────────────────────────────────
class _Paragraphs(HTMLParser):
    _INLINE = {"a", "abbr", "b", "code", "em", "font", "i", "mark", "small", "span", "strong", "sub", "sup", "u", "wbr"}
    _UNSEEN = {"script", "style", "template", "noscript"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts, self._unseen = [""], 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self._unseen += tag in self._UNSEEN
        self._cut(tag)

    def handle_endtag(self, tag: str) -> None:
        self._unseen = max(0, self._unseen - (tag in self._UNSEEN))
        self._cut(tag)

    def handle_data(self, data: str) -> None:
        if not self._unseen:
            self.parts[-1] += data

    def _cut(self, tag: str) -> None:
        if tag not in self._INLINE:
            self.parts.append("")


def one_spelling(text: str) -> str:
    """Curly quotes as straight ones, and one space wherever there is any."""
    return " ".join(text.translate({0x2018: "'", 0x2019: "'", 0x201C: '"', 0x201D: '"'}).split())


def paragraphs(page: bytes) -> list[str]:
    reader = _Paragraphs()
    reader.feed(page.decode("utf-8", "replace"))
    reader.close()
    return [text for part in reader.parts if (text := one_spelling(part))]


# ── the run ────────────────────────────────────────────────────────────────────────────────────────────────────────
def _now() -> float:
    return time.monotonic()


class Proof:
    def __init__(self, reader: sec.Reader, folder: Path) -> None:
        self.reader, self.folder, self.clock = reader, folder, _now
        self.started, self.bytes = _now(), 0  # of the reports' data files
        self.older: dict[str, dict[str, str]] = {}  # ticker → the annual reports its figures name
        self.answers: dict[str, Any] = {}
        self.records: dict[str, Any] = {}  # of the companies of SEGMENTS_OF
        self.open = 0  # questions without an answer
        self.saved = 0

    def say(self, line: str) -> None:
        if self.reader.holds_contact(line.encode()):
            raise HoldsContact
        print(line, flush=True)

    def save(self, name: str, data: bytes) -> None:
        if self.reader.holds_contact(data):
            raise HoldsContact
        self.folder.mkdir(parents=True, exist_ok=True)
        (self.folder / name).write_bytes(data)
        self.saved += 1

    def ask(self, question: str, answer: Callable[[], str]) -> None:
        try:
            said = answer()
        except (sec.NotRead, sec.Stopped) as exc:
            self.open += 1
            said = f"NOT ANSWERED: {exc}"
        self.say(f"PROOF {question}: {said}")

    def fetch(self, address: str, name: str) -> bytes:
        body = self.reader.get(address)
        sec.text_of(body)  # anything else is not saved: it could not be searched for the contact line
        self.save(name, body)
        return body

    def data(self, question: str, address: str, name: str) -> Any:
        """The JSON at an address, or None after a line that says why there is none."""
        got: list[Any] = []

        def answer() -> str:
            found = sec.parsed(self.fetch(address, name))
            if found is None:
                raise sec.NotRead("the answer is empty")
            got.append(found)
            return "read"

        self.ask(question, answer)
        return got[0] if got else None

    def run(self) -> int:
        numbers = ciks(self.data("ticker list", sec.TICKERS, "tickers.json"))
        for ticker in COMPANIES:
            if ticker in numbers:
                self.company(ticker, numbers[ticker])
            else:
                self.open += 1
                self.say(f"PROOF {ticker}: NOT ANSWERED: its number was not found in the ticker list")
        self.pages()
        self.save("answers.json", (json.dumps(self.answers, indent=1) + "\n").encode())
        self.say(f"NOTE files saved: {self.saved}")
        self.say(f"NOTE questions without an answer: {self.open}")
        first, self.open, self.saved = self.open, 0, 0
        self.annual_reports(numbers)
        return 1 if first or self.open else 0

    def annual_reports(self, numbers: dict[str, int]) -> None:
        kept: dict[str, Any] = {ticker: {"reports": []} for ticker in SEGMENTS_OF}
        found: dict[str, list[dict[str, list[segments.Table]]]] = {ticker: [] for ticker in SEGMENTS_OF}
        for back in range(REPORTS):  # every company's newest first: what a limit costs is the oldest
            for ticker in SEGMENTS_OF:
                found[ticker].append({})
                which = "annual report's data file" if back == 0 else f"annual report {back + 1}'s data file"
                self.ask(f"{ticker} {which}", lambda ticker=ticker, back=back: self.report(ticker, numbers.get(ticker, 0), back, kept[ticker]["reports"], found[ticker]))
        for ticker in SEGMENTS_OF:
            joined = segments.series(found[ticker])
            kept[ticker]["joined"] = kept_series(joined)
            for line in SEGMENT_LINES:
                if any(row["report"] == 1 and "lines" in row for row in kept[ticker]["reports"]):
                    self.say(f"PROOF {ticker} {line} by segment: {by_segment(joined, line)}")
        self.save("segments.json", (json.dumps(kept, indent=1) + "\n").encode())
        self.say(f"NOTE files saved for the segments: {self.saved}")
        self.say(f"NOTE questions without an answer about the segments: {self.open}")

    def report(self, ticker: str, cik: int, back: int, kept: list[dict[str, Any]], found: list[dict[str, list[segments.Table]]]) -> str:
        """Reads one of a company's files; what it finds goes to `kept` and, by segment, to the last place of `found`."""
        if ticker not in self.records:
            raise sec.NotRead("the company's record was not read")
        wanted = annuals(self.records[ticker], self.older.get(ticker, {}))
        if back >= len(wanted):
            found.pop()  # no report, so nothing to join
            return f"none (the record and the figures name {len(wanted)} annual reports)"
        if self.clock() - self.started > SEGMENT_SECONDS:
            raise sec.NotRead("the time of this run is used up")
        if self.bytes >= MAX_SEGMENT_BYTES:
            raise sec.NotRead("the size limit of the reports' data files is reached")
        (number, document), tail, body = wanted[back], "" if back == 0 else f"-{back + 1}", None
        if document is not None:
            name, how = re.sub(r"\.htm$", "_htm.xml", document), "its name follows from the record"
            try:
                body = self.fetch(sec.report_file(cik, number, name), f"segments-{ticker}{tail}.xml")
            except sec.NotThere:  # then the list of the folder says the name, at the price of two more requests
                pass
        if body is None:
            name, how = data_file(sec.parsed(self.fetch(sec.report_file(cik, number, "index.json"), f"files-{ticker}{tail}.json"))), "its name comes from the folder's list"
            body = self.fetch(sec.report_file(cik, number, name), f"segments-{ticker}{tail}.xml")
        self.bytes += len(body)
        row: dict[str, Any] = {"report": back + 1, "number": number, "bytes": len(body), "name": how}
        kept.append(row)
        read = segments.read(body, cik, None)
        names = segments.by_name(read)
        lines = segments.chosen(names)
        row["axes beside the figures"] = {" + ".join(axes) or "none": count for axes, count in segments.axes(read).items()}
        row["names by segment"] = {tag: len(names[tag]) for tag in sorted(names)[:NAMES_KEPT]}
        row["lines"] = {line: {"name": tag, "found under": under} for line, (tag, under) in lines.items()}
        row["years by segment"] = [kept_table(table, segments.elsewhere(names, table)) for tag, _ in lines.values() for table in names[tag]]
        found[-1] = names
        return f"read ({len(body) / 1e6:.1f} MB; {how})"

    def company(self, ticker: str, cik: int) -> None:
        kept = self.answers[ticker] = {}
        record = self.data(f"{ticker} record", sec.submissions(cik), f"record-{ticker}.json")
        if record is not None:
            if ticker in SEGMENTS_OF:
                self.records[ticker] = record
            self.ask(f"{ticker} industry code", lambda: industry_answer(record))
        facts = self.data(f"{ticker} figures", sec.company_facts(cik), f"figures-{ticker}.json")
        if facts is None:
            return
        try:
            found = figures(facts)
        except sec.NotRead as exc:
            self.open += 1
            self.say(f"PROOF {ticker} the figures' questions: NOT ANSWERED: {exc}")
            return
        self.older[ticker] = annual_numbers(found)
        kept["fields of a figure"] = names({field for _, figure in found for field in figure})
        self.say(f"NOTE {ticker} fields of a figure: {listed(kept['fields of a figure'])}")
        self.ask(f"{ticker} segments", lambda: segment_answer(found))
        for what in FIELDS:
            self.ask(f"{ticker} a figure's {what}", lambda what=what: field_answer(found, what))
        for line in LINES:
            tags = kept[line] = tags_of(found, line)
            self.ask(f"{ticker} {line}", lambda tags=tags: tag_answer(tags))

    def pages(self) -> None:
        kept = self.answers["pages"] = {}
        read: dict[str, bytes] = {}
        for page, address in sec.PAGES.items():
            def answer(page: str = page, address: str = address) -> str:
                read[page] = self.fetch(address, f"page-{page}.html")
                text = " ".join(paragraphs(read[page]))
                missing = [quote for quote in QUOTED[page] if quote not in text]
                kept[page] = {"address": address, "quotes not found word for word": missing}
                return f"{len(QUOTED[page]) - len(missing)} of {len(QUOTED[page])} quoted sentences found word for word"

            self.ask(f"page {page}", answer)
        for what, (page, part) in IN_PART.items():
            def whole(what: str = what, page: str = page, part: str = part) -> str:
                around = [text for text in paragraphs(read.get(page, b"")) if part in text]
                if not around:
                    raise sec.NotRead("the sentence was not found")
                kept[what] = around[0]
                return "its whole paragraph is saved"

            self.ask(what, whole)
        for what, (page, address) in WRITTEN_ON.items():
            there = address.encode() in read.get(page, b"")
            self.say(f"NOTE the address of {what} is {'written' if there else 'not found'} on the page {page}")


def main(argv: list[str], transport: Any = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")  # type: ignore[union-attr]  # L-001
    if len(argv) != 1:
        print("usage: python -m ingest.companies.prove <folder>")
        return 2
    try:
        return Proof(sec.Reader(sec.contact_line(), transport=transport), Path(argv[0])).run()
    except sec.NoContact as exc:
        print(f"companies: nothing was asked: {exc}")
    except HoldsContact:
        print("companies: stopped: something to be saved or printed holds the contact line")
    except Exception as exc:  # noqa: BLE001 — its text could hold anything, and the log is public
        print(f"companies: stopped by a fault of this code ({type(exc).__name__})")
    return 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
