"""The proof of the peers on the ten companies the owner named (SPEC-0026 REQ-2613; D-761 point 3, D-769 point 4): python -m ingest.companies.prove_peers <folder>

It has no database and stores nothing on the site. It answers what must be seen in a real answer before the job relies on it:
  1. the SEC's list of tickers: how many companies;
  2. the "frames" of the last year: their fields, how many companies each holds, and whether the ten are among them;
  3. the main file of each one's newest annual report, an address only the job and this proof may ask (peers.REPORT): whether the part on competition is found,
     which companies it names, with the quote (ingest/companies/competitors.py);
  4. the better choice (ingest/companies/peer_score.py): the frames of the year before, of the income and of the public float; the records of
     at most ASKED other companies, the nearest in revenue to one of the ten first, for their industry; the annual reports of at most READS of
     them, the nearest in industry first, for the description of the business and the competitors they name. Then, for each of the ten, the
     peers the older rule gives and those the new one gives from the SAME companies, with the reasons and the parts of the score:
     before-after.json and before-after.md. The older rule here knows only the industries asked in this run, so its list can differ from the site's.
Each of the two rounds of asking ends at its second (RECORD_SECONDS, REPORT_SECONDS from the run's start), whatever is left: the lists are then
made from what came, and the log says how much that was.
Lines begin with PROOF or NOTE. The names of companies, the quotes and the words stand in the saved files, not in the log. Every answer is looked
through for the contact line before it is saved, as in prove.py, and so is every file made from answers; a refusal ends the asking.
"""

from __future__ import annotations

import datetime as dt
import json
import sys
from collections import Counter
from decimal import Decimal
from pathlib import Path
from typing import Any

from ingest.companies import competitors, listings, peer_score, peers, sec
from ingest.companies.peers import Filer, Named
from ingest.companies.prove import COMPANIES, HoldsContact, Proof, ciks, listed, names, newest_annual

REPORT = peers.REPORT
ASKED = 320  # records of other companies asked in a run: the first real run asked 198 and read 40 reports in 196 seconds
READS = 80  # annual reports of other companies read in a run: each is some megabytes of text to cut into paragraphs. Run 52960103375 read 50 and ended at second 230
RECORD_SECONDS = 190.0  # from the run's start: later no further record is asked
REPORT_SECONDS = 320.0  # and no further report: the step has seven minutes, and the last report may take one
INCOME = ("OperatingIncomeLoss", "NetIncomeLoss")  # the first a company states is its margin


class PeersProof(Proof):
    def run(self) -> int:
        answer = self.data("ticker list", sec.TICKERS, "tickers.json")
        everyone, numbers = listings.of_tickers(answer), ciks(answer)
        self.say(f"NOTE companies in the list: {len({one.cik for one in everyone})}")
        year = dt.datetime.now(dt.UTC).year - 1
        self.frames: dict[tuple[str, int], dict[str, tuple[Decimal, dt.date]]] = {}
        self.codes: dict[str, tuple[str | None, str | None]] = {}  # the SEC's number → (industry code, its words)
        self.reports: dict[str, str] = {}  # → the address of its newest annual report
        self.counts: dict[str, Counter[str]] = {}  # → the words of its description of the business
        self.named: dict[str, tuple[Named, ...]] = {}  # → the competitors its report names
        for tag in peers.REVENUE:
            self.ask(f"frame {tag} {year}", lambda tag=tag: self.frame(tag, year, numbers))
        pairs = [(one.cik, one.name) for one in everyone]
        kept = {ticker: self.competitors(ticker, numbers.get(ticker), pairs) for ticker in COMPANIES}
        self.save("peers.json", (json.dumps(kept, indent=1, ensure_ascii=False) + "\n").encode())
        self.better(everyone, {ticker: str(cik) for ticker, cik in numbers.items()}, year)
        self.say(f"NOTE files saved: {self.saved}")
        self.say(f"NOTE questions without an answer: {self.open}")
        return 1 if self.open else 0

    def frame(self, tag: str, year: int, numbers: dict[str, int]) -> str:
        answer = sec.parsed(self.fetch(sec.frame(tag, year), f"frame-{tag}-{year}.json"))
        rows = answer.get("data") if isinstance(answer, dict) else None
        if not isinstance(rows, list) or not rows or not isinstance(rows[0], dict):
            raise sec.NotRead("the answer has another shape than the one expected")
        found = self.frames[tag, year] = peers.of_frame(answer)
        return (f"{len(rows)} rows, {len(found)} usable (fields {listed(names(rows[0]))}); of the ten: "
                f"{listed([ticker for ticker, cik in numbers.items() if str(cik) in found])}")

    def competitors(self, ticker: str, cik: int | None, everyone: list[tuple[str, str]]) -> list[dict[str, Any]]:
        found: list[competitors.Found] = []

        def answer() -> str:
            if cik is None:
                raise sec.NotRead("its number was not found in the ticker list")
            record = sec.parsed(self.fetch(sec.submissions(cik), f"record-{ticker}.json"))
            self.know(str(cik), record)
            page = sec.text_of(self.fetch(sec.report_file(cik, *newest_annual(record)), f"report-{ticker}.htm"))
            speaking = competitors.parts(competitors.text_paragraphs(page))
            found.extend(self.read(str(cik), page, everyone))
            return f"{len(speaking)} paragraphs on competition, {len(found)} companies of the list named in them"

        self.ask(f"{ticker} competitors in its annual report", answer)
        return [{"cik": one.cik, "name": one.name, "sentences": one.times, "quote": one.quote} for one in found]

    # ── the better choice ──────────────────────────────────────────────────────────────────────────────────────────
    def know(self, cik: str, record: Any) -> None:
        """Keeps the industry of a company's record and the address of its newest annual report, as far as the record gives them."""
        try:
            said = sec.record_of(record) if sec.is_about(record, int(cik)) else None
        except sec.NotRead:
            said = None
        self.codes[cik] = (said.industry_code or None, said.industry or None) if said else (None, None)
        try:
            address = sec.report_file(int(cik), *newest_annual(record))
        except sec.NotRead:
            return
        if said and REPORT.fullmatch(address):
            self.reports[cik] = address

    def read(self, cik: str, page: str, everyone: list[tuple[str, str]]) -> list[competitors.Found]:
        """Keeps of one annual report the words of its description of the business and the competitors it names."""
        found = competitors.find(page, cik, everyone)
        # only the words the job keeps of a description (peers.bag), so that the proof judges what the job will have
        self.counts[cik] = Counter(peers.bag(peer_score.counted(peer_score.business(competitors.text_paragraphs(page)), next((name for one, name in everyone if one == cik), ""))))
        self.named[cik] = tuple(Named(one.cik, one.quote, self.reports.get(cik, ""), one.places) for one in found)
        return found

    def amounts(self, question: str, address: str, **form: Any) -> dict[str, tuple[Decimal, dt.date]]:
        """A frame that is not saved: only what is made from it is."""
        found: dict[str, tuple[Decimal, dt.date]] = {}

        def answer() -> str:
            found.update(peers.of_frame(sec.parsed(self.reader.get(address)), **form))
            if not found:
                raise sec.NotRead("the answer has another shape than the one expected, or is too short")
            return f"{len(found)} companies"

        self.ask(question, answer)
        return found

    def better(self, everyone: list[listings.Listing], owns: dict[str, str], year: int) -> None:
        revenue: dict[int, dict[str, tuple[Decimal, dt.date]]] = {}
        for back in (year, year - 1):
            revenue[back] = peers.largest((self.frames.get((tag, back)) if back == year else self.amounts(f"frame {tag} {back}", sec.frame(tag, back))) or {} for tag in peers.REVENUE)
        income: dict[str, Decimal] = {}
        for tag in reversed(INCOME):
            income |= {cik: one[0] for cik, one in self.amounts(f"frame {tag} {year}", sec.frame(tag, year), signed=True).items()}
        floats: dict[str, tuple[dt.date, Decimal]] = {}
        for quarter in (1, 2, 3, 4):
            for cik, (value, day) in self.amounts(f"frame public float {year} Q{quarter}", peers.float_frame(year, quarter), most=peers.MOST_FLOAT).items():
                floats[cik] = max(floats.get(cik, (day, value)), (day, value))
        now, before = revenue.get(year, {}), revenue.get(year - 1, {})
        tickers: dict[str, list[str]] = {}
        for one in everyone:
            tickers.setdefault(one.cik, []).append(one.ticker)
        title = {one.cik: one.name for one in reversed(everyone)}
        size = before | now

        def filer(cik: str) -> Filer:
            code, words = self.codes.get(cik, (None, None))
            return Filer(cik, title[cik], peers.ticker_of(tickers[cik]), *size.get(cik, (None, None)), code, words)

        mine = [filer(cik) for cik in owns.values() if cik in title]
        asked = self.industries([own for own in mine if own.revenue], {cik: filer(cik) for cik in title if cik in size})
        read, described = self.descriptions(mine, [filer(cik) for cik in self.reports if cik in title], [(one.cik, one.name) for one in everyone])
        self.say(f"PROOF the better choice: {asked} records of other companies asked, {read} of their annual reports read, {described} of all reports read have a "
                 f"description of the business; {self.clock() - self.started:.0f} seconds from the start")
        words = peer_score.weights(self.counts)
        facts = {cik: peer_score.Facts(floats[cik][1] if cik in floats else None,
                                       (income[cik] / now[cik][0]).quantize(Decimal("0.0001")) if cik in income and cik in now else None,
                                       (now[cik][0] / before[cik][0] - 1).quantize(Decimal("0.0001")) if cik in now and cik in before else None,
                                       words.get(cik) or None, self.named.get(cik, ()))
                 for cik in title}
        known = [filer(cik) for cik in self.codes if cik in title]
        kept: dict[str, Any] = {}
        for ticker, cik in owns.items():
            if cik not in title:
                continue
            own = filer(cik)
            old = [{"ticker": peer.ticker, "name": peer.name, "evidence": peer.evidence, "weak": peer.weak, "reason": peer.reason} for peer in peers.propose(own, known, self.named.get(cik, ()))]
            new = [{"ticker": one.peer.ticker, "name": one.peer.name, "evidence": one.peer.evidence, "weak": peer_score.is_weak(one), "score": str(one.score),
                    "parts": {name: str(value) for name, value in one.parts.items()}, "reason": one.peer.reason, "quote": one.peer.quote, "link": one.peer.link}
                   for one in peer_score.propose(own, known, facts)]
            alike = sorted(((*peer_score.likeness(words.get(cik), its), other) for other, its in words.items() if other != cik and other in title), key=lambda one: (-one[0], int(one[2])))
            kept[ticker] = {"industry": own.industry, "has a description": bool(words.get(cik)), "words": list(words.get(cik, {}))[:12], "old rule": old, "new rule": new,
                            # every likeness measured, the rule's threshold or not: what the threshold is judged by
                            "the most alike of the reports read": [{"ticker": peers.ticker_of(tickers[other]), "likeness": str(like), "shared": list(shared)} for like, shared, other in alike[:15]]}
        self.save("before-after.json", (json.dumps(kept, indent=1, ensure_ascii=False) + "\n").encode())
        self.save("before-after.md", table(kept).encode())
        self.say(f"PROOF the lists of the old rule and of the new one: {len(kept)} companies, {sum(bool(one['new rule']) for one in kept.values())} with a new list, "
                 f"{sum(sum(not peer['weak'] for peer in one['new rule']) >= 4 for one in kept.values())} with four or more that are not weak")

    def industries(self, owns: list[Filer], sized: dict[str, Filer]) -> int:
        """Asks the records of the companies nearest in revenue to one of the ten, each of the ten in its turn; before them the competitors the
        ten name. How many were asked."""
        turns = [sorted((apart, int(other.cik)) for other in sized.values() if (apart := peers.times(own.revenue, other.revenue)) is not None and apart <= peers.NEAR) for own in owns]
        wanted = [one.cik for cik in list(self.named) for one in self.named[cik]]
        wanted += [str(turn[place][1]) for place in range(max(map(len, turns), default=0)) for turn in turns if place < len(turn)]
        asked = 0
        for cik in dict.fromkeys(wanted):
            if asked >= ASKED or self.clock() - self.started > RECORD_SECONDS:
                break
            if cik in self.codes or not cik.isdecimal():
                continue
            asked += 1
            try:
                self.know(cik, sec.parsed(self.reader.get(sec.submissions(int(cik)))))
            except sec.NotRead:
                self.codes[cik] = (None, None)
            except sec.Stopped:
                self.open += 1
                break
        return asked

    def descriptions(self, owns: list[Filer], others: list[Filer], everyone: list[tuple[str, str]]) -> tuple[int, int]:
        """Reads the annual reports of the companies nearest in industry, then in revenue, to one of the ten, each of the ten in its turn; before
        them those the ten name. (How many were read, how many of all the reports read have a description.)"""
        def far(own: Filer, other: Filer) -> tuple[int, Decimal, int]:
            a, b = (own.industry_code or "").zfill(4), (other.industry_code or "").zfill(4)
            apart = peers.times(own.revenue, other.revenue)
            return (0 if a == b else 1 if a[:3] == b[:3] else 2 if a[:2] == b[:2] else 3, apart if apart is not None else Decimal("Infinity"), int(other.cik))

        turns = [sorted((far(own, other), other.cik) for other in others if other.cik != own.cik and own.group is not None and other.group == own.group) for own in owns]
        wanted = [one.cik for cik in list(self.named) for one in self.named[cik]]
        wanted += [turn[place][1] for place in range(max(map(len, turns), default=0)) for turn in turns if place < len(turn)]
        read = 0
        for cik in dict.fromkeys(wanted):
            if read >= READS or self.clock() - self.started > REPORT_SECONDS:
                break
            if cik in self.counts or cik not in self.reports:
                continue
            read += 1
            try:
                self.read(cik, sec.text_of(self.reader.get(self.reports[cik])), everyone)
            except sec.NotRead:
                self.counts[cik] = Counter()
            except sec.Stopped:
                self.open += 1
                break
        return read, sum(bool(one) for one in self.counts.values())


def table(kept: dict[str, Any]) -> str:
    """The lists side by side, and under them each new peer with its score, the parts and the reason."""
    def cell(text: Any) -> str:
        return str(text).replace("|", "/").replace("\n", " ")

    lines = ["# Peers: the old rule and the new one", "", "A name in brackets is a weak proposal.", "", "| Company | Old rule | New rule |", "|---|---|---|"]
    for ticker, one in kept.items():
        both = [", ".join(f"({peer['ticker']})" if peer["weak"] else peer["ticker"] for peer in one[rule]) or "nobody" for rule in ("old rule", "new rule")]
        lines.append(f"| {cell(ticker)} | {cell(both[0])} | {cell(both[1])} |")
    for ticker, one in kept.items():
        lines += ["", f"## {cell(ticker)}", "", f"Industry: {cell(one['industry'])}. Its description of the business was {'read' if one['has a description'] else 'NOT found'}"
                  f"{': ' + cell(', '.join(one['words'])) if one['words'] else ''}.", "", "| Place | Peer | Score | Parts | Reason |", "|---|---|---|---|---|"]
        lines += [f"| {place} | {cell(peer['ticker'])} {cell(peer['name'])} | {peer['score']} | {cell(', '.join(f'{name} {value}' for name, value in peer['parts'].items()))} | {cell(peer['reason'])} |"
                  for place, peer in enumerate(one["new rule"], 1)]
    return "\n".join(lines) + "\n"


def main(argv: list[str], transport: Any = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")  # type: ignore[union-attr]  # L-001
    if len(argv) != 1:
        print("usage: python -m ingest.companies.prove_peers <folder>")
        return 2
    try:
        return PeersProof(sec.Reader(sec.contact_line(), also=(REPORT, peers.FLOAT), transport=transport), Path(argv[0])).run()
    except sec.NoContact as exc:
        print(f"companies: nothing was asked: {exc}")
    except HoldsContact:
        print("companies: stopped: something to be saved or printed holds the contact line")
    except Exception as exc:  # noqa: BLE001 — its text could hold anything, and the log is public
        print(f"companies: stopped by a fault of this code ({type(exc).__name__})")
    return 1


if __name__ == "__main__":  # on this branch alone, which is never merged: the filed annual reports in its place
    from ingest.companies import prove_filings

    raise SystemExit(prove_filings.main(sys.argv[1:]))
