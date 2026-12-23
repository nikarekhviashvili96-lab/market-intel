"""PLAN-0006 T4 (SPEC-0019 REQ-1907, REQ-1908, AC-1904): reading the candidates' pages.

No test touches the network: httpx.MockTransport answers and a table stands in for the name lookup. The answers copy
what docs/specs/evidence/2026-12-22-newsletter-probe.md §2 and §4 recorded — status and length — with hand-made text."""

from __future__ import annotations

import dataclasses
import datetime as dt
import gzip
import hashlib
import socket
import ssl
import threading
import time
from collections.abc import Callable, Iterator
from dataclasses import dataclass

import httpx
import pytest

from ingest import newsletter_sources as sources
from ingest import newsletter_terms as terms
from ingest.feeds import USER_AGENT

NOW = dt.datetime(2026, 12, 29, 6, 0, tzinfo=dt.timezone.utc)
SENTENCE = "The committee set out how banks should plan for a failure. "


@dataclass(frozen=True)
class Candidate:
    source_id: str
    publisher: str
    title: str
    link: str


def candidate(link: str, source_id: str = "eba", title: str = "The EBA consults on resolution planning") -> Candidate:
    return Candidate(source_id, source_id.upper(), title, link)


def text_of(size: int) -> str:
    """Exactly `size` characters that cleaning leaves as they are."""
    return (SENTENCE * (size // len(SENTENCE) + 1))[: size - 1].replace("  ", " ").rstrip().ljust(size, "x")


def html(text: str, more: str = "") -> httpx.Response:
    return httpx.Response(200, html=f"<html><body><main><p>{text}</p>{more}</main></body></html>")


Handler = Callable[[httpx.Request], httpx.Response]


class Web:
    """Recorded answers by address, and everything the reading step did."""

    def __init__(self, answers: dict[str, httpx.Response | Exception | Handler]) -> None:
        self.answers = answers
        self.requests: list[httpx.Request] = []
        self.addresses: dict[str, list[str]] = {}  # host → what the name lookup says; public when not listed
        self.looked_up: list[str] = []
        self.time = 0.0
        self.pauses: list[float] = []
        self._busy = threading.Lock()

    @property
    def asked(self) -> list[str]:
        return [str(r.url) for r in self.requests]

    def _handle(self, request: httpx.Request) -> httpx.Response:
        assert self._busy.acquire(blocking=False), "two requests at one time"
        try:
            self.requests.append(request)
            answer = self.answers[str(request.url)]
            if isinstance(answer, Exception):
                raise answer
            return answer if isinstance(answer, httpx.Response) else answer(request)
        finally:
            self._busy.release()

    def _sleep(self, seconds: float) -> None:
        self.pauses.append(seconds)
        self.time += seconds

    def _resolve(self, host: str) -> list[str]:
        self.looked_up.append(host)
        return self.addresses.get(host, ["93.184.216.34"])

    def read(self, *candidates: Candidate) -> sources.SourcesRead[Candidate]:
        with httpx.Client(transport=httpx.MockTransport(self._handle)) as client:
            return sources.read_sources(candidates, client, now=lambda: NOW, resolve=self._resolve,
                                        sleep=self._sleep, clock=lambda: self.time)


@pytest.fixture
def eba_hosts(monkeypatch: pytest.MonkeyPatch) -> Callable[..., None]:
    """As if the EBA's terms had been read on these hosts, to reach the checks behind the terms."""
    def allow(*hosts: str) -> None:
        monkeypatch.setitem(terms.TERMS, "eba", dataclasses.replace(terms.TERMS["eba"], hosts=hosts))
    return allow


def reason_of(web: Web, link: str) -> str:
    """The stored reason of the one candidate, which must not have been read."""
    result = web.read(candidate(link))
    assert result.read == ()
    (reading,) = result.not_read
    (record,) = reading.records
    assert (record.was_read, record.length, record.fingerprint) == (False, None, None)
    assert reading.page_text == reading.document_text == ""
    assert reading.words == "Source could not be read, so it is not summarised"
    assert record.reason
    return record.reason


PAGE = "https://www.eba.europa.eu/news/one"


# ── AC-1904: read, not read, and the stored reason ─────────────────────────────────────────────────────────────────
def test_only_the_readable_page_is_read_and_the_reasons_are_stored() -> None:
    good, forbidden, short = PAGE, f"{PAGE}/forbidden", f"{PAGE}/short"
    web = Web({good: html(text_of(3156)), forbidden: httpx.Response(403, text="Access Denied"),
               short: httpx.Response(200, html=f"<body><div>{text_of(1096)}</div><main>{text_of(54)}</main></body>")})
    result = web.read(candidate(good), candidate(forbidden), candidate(short))
    assert [r.candidate.link for r in result.read] == [good]
    assert [(r.candidate.link, r.records[0].reason) for r in result.not_read] == [
        (forbidden, "answered HTTP 403"),
        (short, "the page has 54 characters of text, fewer than 400"),
    ]
    assert all(r.page_text == "" for r in result.not_read)
    assert result.requests == 3


def test_the_reading_record_describes_exactly_the_text_given_to_the_writer() -> None:
    reading = Web({PAGE: html(text_of(9000))}).read(candidate(PAGE)).read[0]
    text = reading.page_text
    assert text_of(9000).startswith(text)
    assert reading.records == (sources.SourceRecord(
        item_link=PAGE, url=PAGE, source="page", was_read=True, reason=None, read_at=NOW, length=len(text),
        fingerprint=hashlib.sha256(text.encode()).hexdigest()),)
    assert reading.words is None


@pytest.mark.parametrize(("before", "end"), [(7994, " 14.35"), (7995, "x"), (7993, " 14.35")])
def test_a_page_is_cut_to_8000_characters_and_never_inside_a_figure(before: int, end: str) -> None:
    text = "x" * before + " 14.35 percent"
    assert Web({PAGE: html(text)}).read(candidate(PAGE)).read[0].page_text == "x" * before + end.removeprefix("x")


@pytest.mark.parametrize(("size", "read"), [(399, False), (400, True)])
def test_a_page_needs_400_characters(size: int, read: bool) -> None:
    assert bool(Web({PAGE: html(text_of(size))}).read(candidate(PAGE)).read) is read


@pytest.mark.parametrize("broken", [
    httpx.ConnectError("down"), httpx.ReadTimeout("slow"), httpx.Response(404), httpx.Response(503),
    RuntimeError("a fault nobody foresaw"),
], ids=["down", "timeout", "404", "503", "unforeseen"])
def test_one_sources_failure_never_touches_another(broken: httpx.Response | Exception) -> None:
    before, bad, after = (f"https://www.eba.europa.eu/news/{n}" for n in ("before", "bad", "after"))
    web = Web({before: html(text_of(500)), bad: broken, after: html(text_of(600))})
    result = web.read(candidate(before), candidate(bad), candidate(after))
    assert [(r.candidate.link, len(r.page_text)) for r in result.read] == [(before, 500), (after, 600)]
    assert [r.candidate.link for r in result.not_read] == [bad]
    assert result.not_read[0].records[0].reason


def test_an_answer_that_is_not_a_page() -> None:
    web = Web({PAGE: httpx.Response(200, content=b"PK" * 900, headers={"Content-Type": "application/zip"})})
    assert reason_of(web, PAGE) == "neither a web page nor a PDF"


# ── polite: one at a time, a pause per site, the job's name, at most 70 ────────────────────────────────────────────
def test_one_request_at_a_time_with_a_pause_between_requests_to_one_site() -> None:
    links = ["https://www.eba.europa.eu/1", "https://www.eba.europa.eu/2", "https://www.bis.org/1"]
    web = Web({link: html(text_of(500)) for link in links})
    web.read(candidate(links[0]), candidate(links[1]), candidate(links[2], "bis"))
    assert web.asked == links  # each stored link once, in order; Web fails on two at one time
    assert web.pauses == [sources.PAUSE_SECONDS]


def test_the_real_client_checks_certificates_uses_no_proxy_and_follows_nothing(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("HTTPS_PROXY", "http://proxy.example.org:3128")
    with sources.open_client() as client:
        context = client._transport._pool._ssl_context  # type: ignore[attr-defined]
        assert (context.verify_mode, context.check_hostname) == (ssl.CERT_REQUIRED, True)
        assert client.trust_env is False
        assert client._mounts == {}  # no proxy
        assert client.follow_redirects is False


def test_the_real_client_is_the_one_used_when_none_is_given(monkeypatch: pytest.MonkeyPatch) -> None:
    web = Web({PAGE: html(text_of(500))})
    opened: list[httpx.Client] = []

    def open_client() -> httpx.Client:
        opened.append(httpx.Client(transport=httpx.MockTransport(web._handle)))
        return opened[0]

    monkeypatch.setattr(sources, "open_client", open_client)
    assert len(sources.read_sources([candidate(PAGE)], resolve=web._resolve).read) == 1
    assert opened[0].is_closed


def test_the_jobs_user_agent_on_every_request() -> None:
    web = Web({PAGE: httpx.Response(302, headers={"Location": "/moved"}),
               "https://www.eba.europa.eu/moved": html(text_of(500))})
    web.read(candidate(PAGE))
    assert [r.headers["User-Agent"] for r in web.requests] == [USER_AGENT] * 2


def test_at_most_70_requests_redirects_counted() -> None:
    links = [f"https://www.eba.europa.eu/{n}" for n in range(75)]
    web = Web({link: html(text_of(500)) for link in links})
    web.answers[links[0]] = httpx.Response(302, headers={"Location": links[74]})
    result = web.read(*map(candidate, links))
    assert result.requests == len(web.requests) == 70
    assert len(result.read) == 69
    assert {r.records[0].reason for r in result.not_read} == {"the run's limit of 70 requests was reached"}
    assert all(r.records[0].read_at is None for r in result.not_read)  # never asked


# ── the writer's boundary (ADR-0110 decision 4) ────────────────────────────────────────────────────────────────────
def test_a_source_that_may_not_be_given_to_the_writer_is_never_requested() -> None:
    finma, unknown = "https://www.finma.ch/one", "https://example.org/one"
    web = Web({PAGE: html(text_of(500))})
    web._resolve = lambda host: pytest.fail("looked up") if host != "www.eba.europa.eu" else ["93.184.216.34"]  # type: ignore[method-assign]
    result = web.read(candidate(finma, "finma"), candidate(PAGE), candidate(unknown, "nobody"))
    assert web.asked == [PAGE]
    assert [r.candidate.link for r in result.read] == [PAGE]
    assert [(r.candidate.link, r.words) for r in result.not_read] == [
        (finma, terms.NOT_SUMMARISED), (unknown, terms.NOT_SUMMARISED)]
    record = result.not_read[0].records[0]
    assert (record.was_read, record.reason, record.read_at) == (False, terms.NOT_SUMMARISED, None)


@pytest.mark.parametrize("link", [
    "https://www.finma.ch/en/news/one", "https://www.bankofengland.co.uk/news/one", "https://www.ecb.europa.eu/one",
    "https://evil-eba.europa.eu/one", "https://eba.europa.eu.evil.com/one",
])
def test_an_allowed_sources_link_on_another_site_is_never_requested(link: str) -> None:
    """The mark was given for the institution's own site; its feed can link anywhere."""
    web = Web({link: html(text_of(500))})
    assert reason_of(web, link) == "the link is on a site whose terms were not read"
    assert (web.requests, web.looked_up) == ([], [])


# ── which addresses may be asked ───────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("link", ["http://www.eba.europa.eu/one", "ftp://www.eba.europa.eu/one", "file:///etc/hosts",
                                  "https://user@www.eba.europa.eu/one", "https://www.eba.europa.eu:8443/one",
                                  "https:///one", "https://www.eba.europa.eu:port/one"])
def test_only_plain_https_addresses(link: str) -> None:
    web = Web({})
    assert reason_of(web, link) == "not a plain https address"
    assert web.requests == []


@pytest.mark.parametrize("address", ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254",
                                     "0.0.0.0", "100.64.0.1", "224.0.0.1", "::1", "fe80::1", "fc00::1",
                                     "::ffff:127.0.0.1", "::ffff:10.0.0.1"])
def test_no_private_loopback_or_link_local_address(address: str, eba_hosts: Callable[..., None]) -> None:
    eba_hosts("inside.example.org")
    web = Web({})
    web.addresses["inside.example.org"] = ["93.184.216.34", address]  # one bad address is enough
    assert reason_of(web, "https://inside.example.org/one") == "the address is not on the public internet"
    assert web.requests == []


@pytest.mark.parametrize("host", ["127.0.0.1", "93.184.216.34", "[::1]", "[::ffff:10.0.0.1]", "2130706433", "127.1",
                                  "0177.0.0.1", "017700000001", "0x7f000001", "0x7f.0.0.1", "0x7f.0x1", "localhost",
                                  "127%2e0%2e0%2e1", "www.eba.europa.eu."])
def test_a_number_in_any_spelling_is_not_a_sites_name(host: str, eba_hosts: Callable[..., None]) -> None:
    link = f"https://{host}/one"
    eba_hosts(host.strip("[]"))  # even if a row named it
    web = Web({link: html(text_of(500))})
    assert reason_of(web, link) == "not a plain https address"
    assert (web.requests, web.looked_up) == ([], [])


def test_the_name_looked_up_is_the_name_connected_to(eba_hosts: Callable[..., None]) -> None:
    """A name with other letters is one name on screen and another on the wire: the wire's is checked."""
    eba_hosts("xn--mller-kva.example")
    web = Web({"https://m\u00fcller.example/one": html(text_of(500))})
    web.read(candidate("https://m\u00fcller.example/one"))
    assert web.looked_up == ["xn--mller-kva.example"]
    assert [r.url.raw_host for r in web.requests] == [b"xn--mller-kva.example"]


@pytest.mark.parametrize("target", ["https://169.254.169.254/latest", "http://www.eba.europa.eu/two",
                                    "https://inside.example.org/"])
def test_a_redirect_is_checked_like_the_first_address(target: str, eba_hosts: Callable[..., None]) -> None:
    eba_hosts("www.eba.europa.eu", "169.254.169.254", "inside.example.org")
    web = Web({PAGE: httpx.Response(302, headers={"Location": target})})
    web.addresses["inside.example.org"] = ["10.0.0.1"]
    reason_of(web, PAGE)
    assert web.asked == [PAGE]


def test_a_redirect_to_another_site_is_not_followed() -> None:
    """The terms were read for the institution's own site; another publisher's page must not come in through it."""
    web = Web({PAGE: httpx.Response(302, headers={"Location": "https://www.finma.ch/one"})})
    assert reason_of(web, PAGE) == "the link is on a site whose terms were not read"
    assert web.asked == [PAGE]


def test_an_endless_redirect_stops() -> None:
    web = Web({PAGE: httpx.Response(302, headers={"Location": PAGE})})
    assert reason_of(web, PAGE) == "sent on too many times"
    assert len(web.requests) == sources.MAX_REDIRECTS + 1


def test_a_name_that_does_not_exist() -> None:
    web = Web({})
    web.addresses["www.eba.europa.eu"] = []
    assert reason_of(web, PAGE) == "the site's name was not found"


# ── size and time of one download ──────────────────────────────────────────────────────────────────────────────────
def test_a_download_above_10_mb_is_stopped() -> None:
    taken: list[int] = []

    def body():
        for _ in range(100):
            taken.append(1)
            yield b"x" * 1_000_000

    web = Web({PAGE: httpx.Response(200, content=body(), headers={"Content-Type": "text/html"})})
    assert reason_of(web, PAGE) == "larger than 10 MB"
    assert len(taken) == 11


def test_a_declared_size_above_10_mb_is_not_downloaded() -> None:
    def body():
        pytest.fail("downloaded")
        yield b""

    web = Web({PAGE: httpx.Response(200, content=body(), headers={"Content-Length": "10000001"})})
    assert reason_of(web, PAGE) == "larger than 10 MB"


def test_a_download_that_drips_is_stopped() -> None:
    web = Web({})

    def body():
        while True:
            web.time += 1
            yield b"x"

    web.answers[PAGE] = httpx.Response(200, content=body(), headers={"Content-Type": "text/html"})
    assert reason_of(web, PAGE) == "the answer took longer than 30 seconds"


@pytest.mark.parametrize("encoding", ["gzip", "gzip, gzip", "br", "unknown"])
def test_a_compressed_answer_is_refused_before_it_is_unpacked(encoding: str) -> None:
    """40 kB that unpack to 40 MB (twice packed: a few hundred bytes). Nothing asks httpx to unpack them."""
    packed = gzip.compress(b"<main>" + b"x" * 40_000_000)
    packed = gzip.compress(packed) if encoding == "gzip, gzip" else packed
    web = Web({PAGE: httpx.Response(200, content=iter([packed]),
                                    headers={"Content-Type": "text/html", "Content-Encoding": encoding})})
    assert reason_of(web, PAGE) == "the answer came compressed, which was not asked for"
    assert web.requests[0].headers["Accept-Encoding"] == "identity"


def test_after_the_steps_whole_time_nothing_more_is_asked_and_the_run_goes_on() -> None:
    """Slow sites: each answer takes 25 seconds. What was read by then stays read."""
    links = [f"https://www.eba.europa.eu/{n}" for n in range(30)]
    web = Web({})

    def slow(request: httpx.Request) -> httpx.Response:
        web.time += 25
        return html(text_of(500))

    web.answers = dict.fromkeys(links, slow)
    result = web.read(*(candidate(link) for link in links))
    # every request starts within the limit, 27 seconds after the one before it (25 and the pause of 2)
    assert len(result.read) == result.requests == len(web.requests) == sources.READING_SECONDS // 27 + 1
    assert web.time <= sources.READING_SECONDS + sources.DOWNLOAD_SECONDS
    assert len(result.read) + len(result.not_read) == len(links)
    assert {(r.records[0].reason, r.records[0].read_at) for r in result.not_read} == {
        (f"the run's {sources.READING_SECONDS // 60} minutes for reading were over", None)}


def test_headers_that_never_come_stop_at_the_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(sources, "DOWNLOAD_SECONDS", 0.3)
    never = threading.Event()

    def hang(request: httpx.Request) -> httpx.Response:
        never.wait(20)
        return httpx.Response(200)

    started = time.monotonic()
    assert reason_of(Web({PAGE: hang}), PAGE) == "the answer took longer than 0.3 seconds"
    assert time.monotonic() - started < 10
    never.set()


def test_a_stream_that_yields_nothing_stops_at_the_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(sources, "DOWNLOAD_SECONDS", 0.3)
    end = time.monotonic() + 20

    def nothing() -> Iterator[bytes]:
        while time.monotonic() < end:
            time.sleep(0.01)
            yield b""

    web = Web({PAGE: httpx.Response(200, content=nothing(), headers={"Content-Type": "text/html"})})
    assert reason_of(web, PAGE) == "the answer took longer than 0.3 seconds"
    assert time.monotonic() < end - 10


def test_at_the_limit_the_real_connection_is_closed(monkeypatch: pytest.MonkeyPatch) -> None:
    """A server on this computer that drips one header for ever: no single read is slow, so no read limit helps."""
    monkeypatch.setattr(sources, "DOWNLOAD_SECONDS", 0.5)
    server = socket.create_server(("127.0.0.1", 0))
    hung_up = threading.Event()

    def drip() -> None:
        connection, _ = server.accept()
        with connection:
            connection.recv(65536)
            connection.sendall(b"HTTP/1.1 200 OK\r\nX: ")
            for _ in range(400):
                try:
                    connection.sendall(b"x")
                except OSError:
                    hung_up.set()
                    return
                time.sleep(0.05)

    threading.Thread(target=drip, daemon=True).start()
    with server, httpx.Client(trust_env=False) as client:
        fetcher = sources._Fetcher(client, lambda host: [], time.sleep, time.monotonic)
        with pytest.raises(sources.NotRead, match="longer than 0.5 seconds"):
            fetcher._ask(httpx.URL(f"http://127.0.0.1:{server.getsockname()[1]}/"))
        assert hung_up.wait(5)


# ── the main text ──────────────────────────────────────────────────────────────────────────────────────────────────
def page_text(markup: str) -> str:
    return sources.parse_page(markup, PAGE).text


def test_main_text_is_without_menus_and_scripts() -> None:
    assert page_text("""
        <html><head><title>Site</title><style>p{}</style></head><body><header>Bank site</header>
        <nav>Menu</nav><div role="navigation"><ul><li>More menu</ul></div>
        <main><nav>Crumbs</nav><script>var a = "<p>no</p>"</script><h1>Rule &amp; order</h1>
        <p>First<b>ly</b>, a <a href="/x">rule</a>.<br>Next<p>Last</main>
        <footer>Address</footer></body></html>""") == "Rule & order\nFirstly, a rule.\nNext\nLast"


def test_main_before_article_before_body() -> None:
    assert page_text("<body>b<article>a</article><main>m</main></body>") == "m"
    assert page_text("<body>b<article>a</article><article>c</article></body>") == "a\nc"
    assert page_text("<body>b<p>d") == "b\nd"


def test_neighbouring_figures_never_run_together() -> None:
    """A footnote mark or the next table cell glued to a number would be a number the source does not hold."""
    assert page_text("<main>9<sup>2</sup> banks<table><tr><td>14</td><td>35</td></tr></table></main>") == (
        "9 2 banks\n14 35")


def test_characters_nobody_sees_are_taken_out() -> None:
    assert page_text("<main>12\u200b.5 \u202eper\u00adcent\x00\U000e0041 \ud800x</main>") == "12.5 percent x"


@pytest.mark.parametrize("answer", [
    httpx.Response(200, content=f"<main>caf\u00e9 {text_of(500)}</main>".encode("latin-1"),
                   headers={"Content-Type": "text/html; charset=iso-8859-1"}),
    httpx.Response(200, content=f'<meta charset="iso-8859-1"><main>caf\u00e9 {text_of(500)}</main>'.encode("latin-1"),
                   headers={"Content-Type": "text/html"}),
    httpx.Response(200, content=f"<main>caf\u00e9 {text_of(500)}</main>".encode(),
                   headers={"Content-Type": "text/html; charset=no-such-thing"}),
], ids=["header", "meta", "unknown"])
def test_the_pages_own_character_set(answer: httpx.Response) -> None:
    assert Web({PAGE: answer}).read(candidate(PAGE)).read[0].page_text.startswith("caf\u00e9 ")


def test_the_links_found_on_the_page_are_handed_on() -> None:
    more = '<a href="/a#part">A</a><a href="b">B</a><a href="mailto:x@example.org">C</a><a>D</a><a href="https://x:port/">E</a>'
    web = Web({PAGE: html(text_of(500), more)})
    assert web.read(candidate(PAGE)).read[0].page_links == (
        "https://www.eba.europa.eu/a#part", "https://www.eba.europa.eu/news/b")
