"""PLAN-0017 T0 (SPEC-0026 REQ-2602): the SEC reader. Every answer here is invented and comes from a stand-in; the fixture
`no_network` makes a real connection an error, so no test can reach the SEC."""

from __future__ import annotations

import base64
import gzip
import logging
import socket
import time
import traceback
import tracemalloc
from collections.abc import Callable
from decimal import Decimal
from typing import Any

import httpcore
import httpx
import pytest

from ingest.companies import sec

CONTACT = "Invented Reader robot@invented.example"  # nobody's
EMAIL = "robot@invented.example"
RECORD = sec.submissions(1)


@pytest.fixture(autouse=True)
def no_network(monkeypatch: pytest.MonkeyPatch) -> None:
    def refuse(*_: object, **__: object) -> None:
        raise AssertionError("a test tried to reach the network")

    monkeypatch.setattr(socket, "getaddrinfo", refuse)
    monkeypatch.setattr(socket.socket, "connect", refuse)


def reply(status: int = 200, content: bytes = b"", headers: dict[str, str] | None = None) -> httpx.Response:
    """As from a connection: the bytes are still to be read. (Given whole, httpx unpacks them before the reader can.)"""
    return httpx.Response(status, headers=headers, content=iter([content]))


class Clock:
    """Time passes only when the reader sleeps or a test says so."""

    def __init__(self) -> None:
        self.now = 100.0

    def __call__(self) -> float:
        return self.now

    def sleep(self, seconds: float) -> None:
        self.now += seconds


class Sec:
    """The stand-in: it keeps what was asked, and when."""

    def __init__(self, answer: Callable[[httpx.Request], httpx.Response] = lambda _: reply(content=b"{}"), **more: float) -> None:
        self.asked: list[httpx.Request] = []
        self.at: list[float] = []
        self.clock = Clock()

        def handle(request: httpx.Request) -> httpx.Response:
            self.asked.append(request)
            self.at.append(self.clock.now)
            return answer(request)

        self.reader = sec.Reader(CONTACT, transport=httpx.MockTransport(handle), clock=self.clock, sleep=self.clock.sleep, **more)


def said(error: BaseException) -> str:
    """All an error could show anywhere: itself, what it came from, and the traceback."""
    chain, texts = error, []
    while chain is not None:
        texts.append(repr(chain))
        chain = chain.__cause__ or chain.__context__
    return " ".join([*texts, *traceback.format_exception(error)])


def everything(caplog: pytest.LogCaptureFixture) -> None:
    for name in (None, "httpx", "httpcore"):  # ingest/research/reader.py quiets the last two for the whole process
        caplog.set_level(logging.DEBUG, logger=name)


# ── the contact line ───────────────────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("line", ["", "   ", "Invented Reader", "Invented Reader @", "@invented.example", f"{CONTACT}\n", f"{CONTACT}\r\nX-More: 1",
                                  f"\t{CONTACT}", f"Invented\x00 {EMAIL}", f"Invented\x7f {EMAIL}", f"Inventéd {EMAIL}", f"{'x' * 200} {EMAIL}"])
def test_without_a_usable_contact_line_nothing_starts(monkeypatch: pytest.MonkeyPatch, line: str) -> None:
    asked: list[httpx.Request] = []
    transport = httpx.MockTransport(lambda request: asked.append(request) or httpx.Response(200))
    with pytest.raises(sec.NoContact) as refused:
        sec.Reader(line, transport=transport).get(RECORD)
    assert not asked
    assert "nvent" not in str(refused.value) and EMAIL not in said(refused.value)
    if "\x00" not in line:  # the system itself allows no such character in a variable
        monkeypatch.setenv("SEC_CONTACT", line)
        with pytest.raises(sec.NoContact):
            sec.contact_line()


def test_the_line_comes_from_one_variable(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("SEC_CONTACT", raising=False)
    with pytest.raises(sec.NoContact, match="^SEC_CONTACT is empty$"):
        sec.contact_line()
    monkeypatch.setenv("SEC_CONTACT", CONTACT)
    assert sec.contact_line() == CONTACT


def test_every_request_declares_the_line_and_asks_for_gzip() -> None:
    there = Sec()
    there.reader.get(RECORD)
    there.reader.get(sec.TICKERS)
    assert [r.headers["User-Agent"] for r in there.asked] == [CONTACT, CONTACT]
    assert {(r.method, r.url.scheme, r.headers["Accept-Encoding"]) for r in there.asked} == {("GET", "https", "gzip")}


def _raise(error: Exception) -> httpx.Response:
    raise error


@pytest.mark.parametrize("answer", [
    lambda _: httpx.Response(403, text=f"refused: {CONTACT}"),
    lambda _: httpx.Response(500, text=CONTACT),
    lambda _: httpx.Response(302, headers={"Location": f"https://www.sec.gov/{EMAIL}"}),
    lambda _: httpx.Response(404, text=CONTACT),
    lambda _: _raise(httpx.LocalProtocolError(f"Illegal header value {CONTACT!r}")),
    lambda _: _raise(httpx.ReadTimeout(CONTACT)),
    lambda _: _raise(RuntimeError(CONTACT)),
], ids=["refused", "failed", "moved", "not-there", "protocol", "timeout", "unforeseen"])
def test_the_line_is_in_no_error_and_in_no_log(answer: Callable[[httpx.Request], httpx.Response], caplog: pytest.LogCaptureFixture) -> None:
    everything(caplog)
    with pytest.raises((sec.NotRead, sec.Stopped)) as failed:
        Sec(answer).reader.get(RECORD)
    assert EMAIL not in said(failed.value) and EMAIL not in caplog.text


def test_over_a_real_connection_the_line_is_sent_once_and_logged_nowhere(caplog: pytest.LogCaptureFixture) -> None:
    """httpx's own transport and its lower library, with invented bytes in place of the network."""
    sent: list[bytes] = []

    class Stream(httpcore.MockStream):
        def write(self, buffer: bytes, timeout: float | None = None) -> None:
            sent.append(buffer)

    class Backend(httpcore.MockBackend):
        def connect_tcp(self, *_: object, **__: object) -> httpcore.NetworkStream:
            return Stream([b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\n{}"])

    everything(caplog)
    transport = httpx.HTTPTransport()
    transport._pool = httpcore.ConnectionPool(network_backend=Backend([]))
    assert sec.Reader(CONTACT, transport=transport).get(RECORD) == b"{}"
    wire = b"".join(sent)
    assert wire.startswith(b"GET /submissions/CIK0000000001.json HTTP/1.1\r\n") and wire.count(EMAIL.encode()) == 1
    assert "httpcore" in {record.name.partition(".")[0] for record in caplog.records} and EMAIL not in caplog.text


def test_how_the_connection_is_opened(monkeypatch: pytest.MonkeyPatch) -> None:
    given: dict[str, Any] = {}
    monkeypatch.setattr(sec.httpx, "Client", lambda **more: given.update(more))
    sec.Reader(CONTACT)
    assert given["verify"] is True and given["trust_env"] is False and given["follow_redirects"] is False
    assert given["cookies"]._policy.allowed_domains() == () and given["transport"] is None
    assert given["timeout"] == sec.SECONDS and set(given) == {"headers", "timeout", "verify", "trust_env", "follow_redirects", "cookies", "transport"}


def test_the_limits_are_not_raised_unseen() -> None:
    assert 0 < sec.MAX_BYTES <= 60_000_000 and 0 < sec.SECONDS <= 60 and sec.PAUSE > 0.5


# ── how often ──────────────────────────────────────────────────────────────────────────────────────────────────────
def test_at_most_two_requests_in_any_one_second() -> None:
    there = Sec()
    for cik in range(1, 12):
        there.reader.get(sec.company_facts(cik))
    assert len(there.at) == 11
    for start in there.at:
        assert sum(start <= at <= start + 1 for at in there.at) <= 2


def test_an_address_that_is_not_there_counts_as_a_request() -> None:
    there = Sec(lambda _: httpx.Response(404))
    for _ in range(5):
        with pytest.raises(sec.NotThere):
            there.reader.get(RECORD)
    assert len(there.at) == 5 and there.at[2] - there.at[0] > 1


def test_no_wait_is_added_when_time_has_passed_and_a_short_sleep_is_repeated() -> None:
    there = Sec()
    there.reader.get(RECORD)
    there.clock.now += 5
    there.reader.get(RECORD)
    assert there.at == [100.0, 105.0]
    there.reader._sleep = lambda seconds: there.clock.sleep(seconds / 2)  # a machine that wakes too early
    there.reader.get(RECORD)
    assert there.at[2] - there.at[1] > 0.55


# ── which addresses ────────────────────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("address", [
    "http://data.sec.gov/submissions/CIK0000000001.json",
    "https://data.sec.gov.invented.example/submissions/CIK0000000001.json",
    "https://robot@data.sec.gov/submissions/CIK0000000001.json",
    "https://data.sec.gov:8443/submissions/CIK0000000001.json",
    "https://data.sec.gov/submissions/CIK1.json",
    "https://data.sec.gov/submissions/CIK000000000١.json",  # a digit of another script
    "https://data.sec.gov/api/xbrl/companyfacts/CIK000000000١.json",
    "https://data.sec.gov/submissions/CIK0000000001.json\n",
    "https://data.sec.gov/submissions/CIK0000000001.json?x=1",
    "https://data.sec.gov/submissions/../api/xbrl/frames/",
    "https://www.sec.gov/files/company_tickers_json",
    "https://www.sec.gov/Archives/edgar/data/1/",
    "https://www.sec.gov/Archives/edgar/data/1/index.json",
    "https://www.sec.gov/Archives/edgar/data/1/000000000126000001/",
    sec.report_file(1, "0000000001-26-000001", "inv-20251231.htm"),  # the report itself, and every other file of its folder
    sec.report_file(1, "0000000001-26-000001", "Financial_Report.xlsx"),
    sec.report_file(1, "0000000001-26-000001", "../000000000126000002/a_htm.xml"),
    sec.report_file(1, "0000000001-26-000001", "%2e%2e/a_htm.xml"),
    sec.report_file(1, "0000000001-26-000001", "a_htm.xml?x=1"),
    sec.report_file(1, "0000000001-26-000001", "a_htm.xml\n"),
    sec.report_file(1, "0000000001-26-000001", "a.b_htm.xml"),
    sec.report_file(1, "0000000001-26-000001", "a" * 61 + "_htm.xml"),
    sec.report_file(1, "../0000000001", "index.json"),
    sec.report_file(1, "000000000١-26-000001", "index.json"),  # a digit of another script
    sec.report_file(0, "0000000001-26-000001", "index.json"),
    sec.report_file(-1, "0000000001-26-000001", "index.json"),
    "https://efts.sec.gov/LATEST/search-index?q=x",
    "https://invented.example/",
    sec.company_facts(-1),
    sec.submissions(10**10),
])
def test_no_other_address_is_asked(address: str) -> None:
    there = Sec()
    with pytest.raises(sec.NotRead, match="^the address is not one this reader may ask$"):
        there.reader.get(address)
    assert not there.asked


def test_the_addresses_it_needs_are_allowed() -> None:
    there = Sec()
    folder = [sec.report_file(789019, "0000000011-26-000001", name) for name in ("index.json", "inv-20251231_htm.xml")]
    assert folder[0] == "https://www.sec.gov/Archives/edgar/data/789019/000000001126000001/index.json"
    for address in (sec.TICKERS, sec.EXCHANGES, *sec.PAGES.values(), sec.submissions(789019), sec.company_facts(789019), *folder):
        there.reader.get(address)
    assert {r.url.host for r in there.asked} == {"www.sec.gov", "data.sec.gov"} and len(there.asked) == len(sec.PAGES) + 6


@pytest.mark.parametrize("to", ["https://invented.example/", "http://data.sec.gov/submissions/CIK0000000001.json", sec.submissions(2)])
def test_no_redirect_is_followed(to: str) -> None:
    there = Sec(lambda _: httpx.Response(301, headers={"Location": to}))
    with pytest.raises(sec.NotRead, match="moved"):
        there.reader.get(RECORD)
    assert len(there.asked) == 1


# ── when it stops ──────────────────────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("answer, reason", [
    (lambda _: httpx.Response(403), r"^the SEC refused the request \(HTTP 403\)$"),
    (lambda _: httpx.Response(429, headers={"Retry-After": "1"}), r"^the SEC refused the request \(HTTP 429\)$"),
    (lambda _: httpx.Response(503), r"^the SEC's server failed \(HTTP 503\)$"),
    (lambda _: _raise(httpx.ConnectTimeout("")), "^the SEC did not answer in time$"),
    (lambda _: _raise(httpx.ConnectError("")), "^the connection to the SEC failed$"),
])
def test_a_refusal_or_silence_ends_the_whole_run_at_once(answer: Callable[[httpx.Request], httpx.Response], reason: str) -> None:
    there = Sec(answer)
    for address in (RECORD, RECORD, sec.TICKERS):  # one question, no second try, and no other question either
        with pytest.raises(sec.Stopped, match=reason):
            there.reader.get(address)
    assert len(there.asked) == 1


def test_not_there_concerns_one_address_only() -> None:
    there = Sec(lambda request: reply(404 if "0000000001" in request.url.path else 200, b"[]"))
    with pytest.raises(sec.NotThere):
        there.reader.get(RECORD)
    assert there.reader.get(sec.submissions(2)) == b"[]"


def test_an_answer_that_never_ends_is_left_in_its_time() -> None:
    def slowly():  # each piece comes in time, the whole does not
        for _ in range(100):
            time.sleep(0.05)
            yield b"x"

    began = time.monotonic()
    there = Sec(lambda _: httpx.Response(200, content=slowly()), seconds=0.3)
    with pytest.raises(sec.Stopped, match="did not answer in time"):
        there.reader.get(RECORD)
    assert time.monotonic() - began < 3


# ── how much ───────────────────────────────────────────────────────────────────────────────────────────────────────
def packed(body: bytes) -> dict[str, object]:
    return {"content": body, "headers": {"Content-Encoding": "gzip"}}


def test_gzip_is_opened() -> None:
    whole = b'{"invented": true}' * 9000
    assert Sec(lambda _: reply(**packed(gzip.compress(whole)))).reader.get(RECORD) == whole


def test_a_large_answer_is_refused_also_when_it_is_packed_small(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(sec, "MAX_BYTES", 1000)
    small = gzip.compress(b"0" * 1_000_000)
    assert len(small) < 1500
    for answer in ({"content": b"0" * 1001}, packed(small), packed(gzip.compress(b"0" * 1001))):
        with pytest.raises(sec.NotRead, match="larger"):
            Sec(lambda _, answer=answer: reply(**answer)).reader.get(RECORD)
    for answer in ({"content": b"0" * 1000}, packed(gzip.compress(b"0" * 1000))):
        assert len(Sec(lambda _, answer=answer: reply(**answer)).reader.get(RECORD)) == 1000


def test_an_answer_packed_small_never_fills_the_memory(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(sec, "MAX_BYTES", 1000)
    bomb = gzip.compress(b"0" * 30_000_000)
    tracemalloc.start()
    try:
        with pytest.raises(sec.NotRead, match="larger"):
            Sec(lambda _: reply(**packed(bomb))).reader.get(RECORD)
        assert tracemalloc.get_traced_memory()[1] < 10_000_000
    finally:
        tracemalloc.stop()


@pytest.mark.parametrize("answer, reason", [
    (packed(gzip.compress(b"0" * 5000)[:-9]), "cut short"),
    (packed(b"not gzip at all"), "damaged"),
    ({"content": b"x", "headers": {"Content-Encoding": "br"}}, "does not open"),
])
def test_an_answer_that_cannot_be_opened_whole_is_not_used(answer: dict[str, object], reason: str) -> None:
    with pytest.raises(sec.NotRead, match=reason):
        Sec(lambda _: reply(**answer)).reader.get(RECORD)


def test_json_keeps_a_figure_as_it_was_sent() -> None:
    assert sec.parsed(b'{"val": 0.1}') == {"val": Decimal("0.1")}
    for body in (b"<html>", b"", b"\xff\xfe\x00", b"[" * 200_000):
        with pytest.raises(sec.NotRead, match="^the answer is not JSON$"):
            sec.parsed(body)


# ── does something hold the line? ──────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("text", [
    CONTACT, CONTACT.upper(), f"<p>{EMAIL}</p>", "robot&#64;invented.example", "robot&commat;invented&#x2e;example",
    "robot\\u0040invented.example", "robot%40invented.example", "robot\\x40invented.example", "robot\\\\u0040invented.example",
    "robot&amp;#64;invented.example", "robot%2540invented.example", "robot%26%2364%3Binvented.example",
    *(base64.b64encode(b"." * offset + EMAIL.encode() + b" more").decode() for offset in range(3)),
    base64.b64encode(CONTACT.encode()).decode(), base64.urlsafe_b64encode(b"??>" + EMAIL.encode()).decode(),
    "Invented Reader", "invented\n  READER", "Invented&nbsp;Reader", "Invented+Reader", "Invented%20Reader", "\\nInvented\\nReader\\n",
    base64.b64encode(b"by Invented Reader.").decode(),
])
def test_the_line_is_recognised(text: str) -> None:
    assert Sec().reader.holds_contact(f"before {text} after".encode())


@pytest.mark.parametrize("data", [
    CONTACT.encode("utf-16"), CONTACT.encode("utf-16-le"), CONTACT.encode("utf-32-be"), gzip.compress(CONTACT.encode()), b"caf\xe9", b"a\x00b",
    b"%" + b"25" * 200 + b"41",
], ids=["utf-16", "utf-16-le", "utf-32-be", "gzip", "latin-1", "nul", "packed-too-deep"])
def test_what_cannot_be_read_as_text_counts_as_holding_the_line(data: bytes) -> None:
    assert Sec().reader.holds_contact(data)


@pytest.mark.parametrize("data", [CONTACT.encode("utf-16"), gzip.compress(b"{}"), b"caf\xe9", b"a\x00b"])
def test_an_answer_that_is_not_plain_text_is_refused_by_name(data: bytes) -> None:
    with pytest.raises(sec.NotRead, match="^the answer is not plain UTF-8 text$"):
        sec.text_of(data)


@pytest.mark.parametrize("line, text, holds", [
    ("Invented Reader zqxjvkwp77@invented.example", "seen: ZQXJVKWP77.", True),  # the part before the "@", standing alone
    ("Invented Reader zqxjvkwp77@invented.example", "azqxjvkwp77 zqxjvkwp778", False),  # inside a longer word it is another word
    ("Zqxjvkwpian ab@invented.example", "for zqxjvkwpian only", True),  # a name of one word
    ("A ab@invented.example", "A company and a report", False),
    ("Data ab@invented.example", "data and Data", False),
    ("Research webmaster@invented.example", "Research: write to webmaster@sec.example", False),  # words any page may hold
    ("Invented Reader robot@invented.example", "an invented story for the reader; a robot reads", False),
])
def test_a_part_of_the_line_is_recognised_but_no_common_word(line: str, text: str, holds: bool) -> None:
    assert sec.Reader(line, transport=httpx.MockTransport(lambda _: reply())).holds_contact(text.encode()) is holds


def test_base64_is_known_in_both_its_alphabets() -> None:
    email = "a~?o~?o~@invented.example"
    reader = sec.Reader(f"Invented Reader {email}", transport=httpx.MockTransport(lambda _: reply()))
    plain, other = base64.b64encode(email.encode()), base64.urlsafe_b64encode(email.encode())
    assert plain != other and reader.holds_contact(plain) and reader.holds_contact(other)


def test_other_text_is_not_the_line() -> None:
    assert not Sec().reader.holds_contact(b"A reader of an invented story wrote to webmaster@sec.example, 100% sure &amp; caf\xc3\xa9")
