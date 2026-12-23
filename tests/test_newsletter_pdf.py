"""PLAN-0006 T5 (SPEC-0019 REQ-1907, AC-1916): original documents — which PDF is read, how much of it, and every way a
PDF is refused. The PDFs are made here with pypdf itself or by changing bytes; no test touches the network."""

from __future__ import annotations

import hashlib
import io
import sys
import time
from collections.abc import Callable

import httpx
import pytest
from pypdf import PdfWriter
from pypdf.generic import DictionaryObject, NameObject, StreamObject

from ingest import newsletter_pdf as pdf
from ingest import newsletter_sources as sources
from ingest import newsletter_terms as terms
from tests.test_newsletter_sources import NOW, PAGE, Candidate, Web, candidate, html, text_of

LINE = "Banks must hold 14.35 percent of capital against such a loss."


def make_pdf(pages: list[int], password: str | None = None) -> bytes:
    """A PDF with that many lines of text on each page; `password` opens it ("" = marked encrypted, opens freely)."""
    writer = PdfWriter()
    font = writer._add_object(DictionaryObject({
        NameObject("/Type"): NameObject("/Font"), NameObject("/Subtype"): NameObject("/Type1"),
        NameObject("/BaseFont"): NameObject("/Helvetica")}))
    for lines in pages:
        page = writer.add_blank_page(600, 800)
        page[NameObject("/Resources")] = DictionaryObject(
            {NameObject("/Font"): DictionaryObject({NameObject("/F1"): font})})
        content = StreamObject()
        content.set_data(b"BT /F1 9 Tf 10 790 Td " + f"({LINE}) Tj 0 -10 Td ".encode() * lines + b"ET")
        page[NameObject("/Contents")] = writer._add_object(content.flate_encode())
    if password is not None:
        writer.encrypt(password, "owner", algorithm="RC4-128")
    out = io.BytesIO()
    writer.write(out)
    return out.getvalue()


def strong_cipher() -> bytes:
    """Marked as AES-256: pypdf needs its "crypto" extra to look inside."""
    marks = b"/Encrypt << /Filter /Standard /V 5 /R 6 /Length 256 /P -4 " + b" ".join(
        f"/{name} <{'00' * size}>".encode() for name, size in
        (("U", 48), ("O", 48), ("UE", 32), ("OE", 32), ("Perms", 16)))
    marks += b" /CF << /StdCF << /CFM /AESV3 /Length 32 >> >> /StmF /StdCF /StrF /StdCF >> /ID [<00> <00>]"
    plain = make_pdf([20])
    assert plain.count(b"trailer\n<<") == 1
    return plain.replace(b"trailer\n<<", b"trailer\n<<\n" + marks)


def answer(data: bytes) -> httpx.Response:
    return httpx.Response(200, content=data, headers={"Content-Type": "application/pdf"})


LINK = "https://www.ecb.europa.eu/pub/speech.en.pdf"


def read_link(data: bytes) -> sources.Reading[Candidate]:
    """The stored link answers with these bytes."""
    result = Web({LINK: answer(data)}).read(candidate(LINK, "ecb"))
    return (result.read + result.not_read)[0]


# ── the file (AC-1916's eight, and more ways to be broken) ─────────────────────────────────────────────────────────
@pytest.mark.parametrize("password", [None, ""], ids=["text", "empty password"])
def test_a_pdf_with_text_is_read_and_cut(password: str | None) -> None:
    reading = read_link(make_pdf([79] * 5, password))
    assert 12_000 - len(LINE) < len(reading.document_text) <= 12_000
    assert reading.document_text.startswith(f"{LINE}\n{LINE}")
    assert (reading.page_text, reading.document_url, reading.words) == ("", LINK, None)
    assert reading.records == (sources.SourceRecord(
        item_link=LINK, url=LINK, source="document", was_read=True, reason=None, read_at=NOW,
        length=len(reading.document_text),
        fingerprint=hashlib.sha256(reading.document_text.encode()).hexdigest()),)


@pytest.mark.parametrize(("make", "reason"), [
    (lambda: make_pdf([20], "secret"), "the PDF needs a password"),
    (strong_cipher, "the PDF needs a package this project does not install"),
    (lambda: make_pdf([0, 0]), "the PDF, in its first 15 pages, has 0 characters of text, fewer than 400"),
    (lambda: make_pdf([0] * 15 + [79] * 25), "the PDF, in its first 15 pages, has 0 characters of text, fewer than 400"),
    (lambda: b"<html>Sign in</html>" * 50, "not a PDF"),
    (lambda: b"", "not a PDF"),
    (lambda: make_pdf([20]) + b"\n" * 10_000_000, "larger than 10 MB"),
], ids=["password", "strong cipher", "no text", "text after page 15", "not a PDF", "empty", "too large"])
def test_a_pdf_that_is_not_read(make: Callable[[], bytes], reason: str) -> None:
    reading = read_link(make())
    (record,) = reading.records
    assert (record.source, record.was_read, record.reason, record.length) == ("document", False, reason, None)
    assert reading.document_text == ""
    assert reading.words == sources.COULD_NOT_BE_READ


def test_the_15th_page_is_still_read() -> None:
    assert LINE in read_link(make_pdf([0] * 14 + [79])).document_text


@pytest.mark.parametrize("data", [
    b"%PDF-1.7\n", b"%PDF-1.7\n" + bytes(range(256)) * 40, make_pdf([79])[:700],
    make_pdf([79]).replace(b"/Kids", b"/Kidz"),
], ids=["header only", "noise", "cut off", "no pages"])
def test_a_broken_pdf_is_a_reason_and_never_a_crash(data: bytes) -> None:
    record = read_link(data).records[0]
    assert record.was_read is False
    assert record.reason


def test_a_slow_pdf_is_stopped_at_the_limit() -> None:
    """A small file whose one page keeps pypdf busy for minutes: the reading process is really ended."""
    slow = make_pdf([300_000])
    assert len(slow) < 1_000_000
    started = time.monotonic()
    with pytest.raises(pdf.PdfNotRead, match="reading the PDF took longer than 2 seconds"):
        pdf.pdf_text(slow, seconds=2)
    assert time.monotonic() - started < 30


def test_the_limits_are_the_specs() -> None:
    assert (pdf.PDF_SECONDS, pdf.MAX_PAGES, pdf.MAX_PDF_BYTES, sources.MAX_DOWNLOAD) == (20, 15, 10_000_000, 10_000_000)
    assert (sources.DOCUMENT_CHARS, sources.PAGE_CHARS_WITH_DOCUMENT, sources.PAGE_CHARS) == (12_000, 4_000, 8_000)


def test_a_slow_pdf_stops_only_its_own_item(monkeypatch: pytest.MonkeyPatch) -> None:
    real = pdf.pdf_text
    monkeypatch.setattr(sources, "pdf_text", lambda data: real(data, seconds=0.001))
    result = Web({LINK: answer(make_pdf([20])), PAGE: html(text_of(500))}).read(candidate(LINK, "ecb"), candidate(PAGE))
    assert [r.candidate.link for r in result.read] == [PAGE]
    assert "took longer than" in (result.not_read[0].records[0].reason or "")


@pytest.mark.skipif(sys.platform != "linux", reason="the memory limit is Linux's, where the job runs")
def test_the_reading_process_has_a_memory_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    data = make_pdf([20])
    assert LINE in pdf.pdf_text(data)
    monkeypatch.setattr(pdf, "MAX_MEMORY", 20_000_000)  # less than Python and pypdf need
    with pytest.raises(pdf.PdfNotRead):
        pdf.pdf_text(data)


@pytest.mark.skipif(sys.platform != "linux", reason="the memory limit is Linux's, where the job runs")
def test_a_10_mb_pdf_of_15_pages_is_read_within_the_memory_limit() -> None:
    data = make_pdf([2_000] * 15)
    assert LINE in pdf.pdf_text(data + b"\n" * (pdf.MAX_PDF_BYTES - len(data)))


def test_the_memory_limit_is_handed_to_the_reading_process(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: list[list[str]] = []

    def run(command: list[str], **_: object) -> None:
        seen.append(command)
        raise OSError

    monkeypatch.setattr(pdf.subprocess, "run", run)
    with pytest.raises(pdf.PdfNotRead):
        pdf.pdf_text(b"%PDF-")
    assert seen[0][-1] == "1000000000"


def test_the_reading_process_gets_no_secret(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("INGEST_DATABASE_URL", "x")
    seen: dict[str, dict[str, str]] = {}

    def run(*_: object, env: dict[str, str], **__: object) -> None:
        seen["env"] = env
        raise OSError

    monkeypatch.setattr(pdf.subprocess, "run", run)
    with pytest.raises(pdf.PdfNotRead, match="the PDF reader stopped: OSError"):
        pdf.pdf_text(b"%PDF-")
    assert set(seen["env"]) <= {"SYSTEMROOT", "PATH", "LD_LIBRARY_PATH"}


# ── the one PDF a page links (AC-1916's five pages) ────────────────────────────────────────────────────────────────
TITLE = "The EBA publishes its report on liquidity and funding in resolution"
SITE = "https://www.eba.europa.eu"
GOOD = f"{SITE}/files/liquidity-funding.pdf"


def link(address: str, text: str = "Download") -> str:
    return f'<a href="{address}">{text}</a>'


def read_page(links: str, answers: dict[str, httpx.Response] | None = None, size: int = 9000,
              title: str = TITLE) -> tuple[sources.Reading[Candidate], Web]:
    web = Web({PAGE: html(text_of(size), links), **(answers or {})})
    result = web.read(candidate(PAGE, title=title))
    return (result.read + result.not_read)[0], web


def test_a_link_that_shares_two_title_words_is_read_with_a_shorter_page() -> None:
    reading, web = read_page(link("/files/other.pdf", "Another letter") + link(GOOD), {GOOD: answer(make_pdf([79] * 5))})
    assert web.asked == [PAGE, GOOD]
    assert reading.document_url == GOOD
    lengths = len(reading.page_text), len(reading.document_text)
    assert 3_950 < lengths[0] <= 4_000 and 11_950 < lengths[1] <= 12_000
    assert [(r.source, r.url, r.length, r.item_link) for r in reading.records] == [
        ("page", PAGE, lengths[0], PAGE), ("document", GOOD, lengths[1], PAGE)]
    assert reading.records[0].fingerprint == hashlib.sha256(reading.page_text.encode()).hexdigest()


@pytest.mark.parametrize("links", [
    link("/files/annual-accounts.pdf", "Annual accounts"),
    link("/files/the-eba-report-on.pdf", "The European Banking Authority publishes its report"),
    link("/files/liquidity-2026.pdf"),
    link("/files/liquidity-funding.docx", "Liquidity and funding"),
    link("https://www.finma.ch/liquidity-funding.pdf", "Liquidity and funding"),
    f"<nav>{link(GOOD)}</nav>",
], ids=["no shared word", "common words and the name", "one word", "not a PDF link", "another site", "in a menu"])
def test_no_document_is_asked_for(links: str) -> None:
    reading, web = read_page(links)
    assert web.asked == [PAGE]
    assert reading.document_url is None
    assert [r.source for r in reading.records] == ["page"]
    assert 7_950 < len(reading.page_text) <= 8_000


def test_a_file_that_every_page_of_the_site_links_is_never_the_document() -> None:
    second = f"{SITE}/news/two"
    web = Web({PAGE: html(text_of(500), link(GOOD)),
               second: httpx.Response(200, html=f"<main>{text_of(500)}</main><footer>{link(GOOD + '#page=2')}</footer>")})
    result = web.read(candidate(PAGE, title=TITLE), candidate(second, title="Something else"))
    assert web.asked == [PAGE, second]
    assert [r.document_url for r in result.read] == [None, None]


def test_a_marked_source_is_not_fetched_at_all() -> None:
    web = Web({})
    result = web.read(candidate("https://www.finma.ch/liquidity-funding.pdf", "finma", TITLE))
    assert web.asked == []
    assert result.not_read[0].words == terms.NOT_SUMMARISED


@pytest.mark.parametrize("turn", [1, -1])
def test_the_most_shared_words_win_and_never_the_place_on_the_page(turn: int) -> None:
    best = f"{SITE}/files/liquidity-funding-resolution.pdf"
    links = [link(GOOD), link(best), link("/files/annex-liquidity-funding-resolution-templates.pdf")][::turn]
    reading, web = read_page("".join(links), {best: answer(make_pdf([20]))})
    assert web.asked == [PAGE, best]


@pytest.mark.parametrize("turn", [1, -1])
def test_two_equal_links_are_no_choice(turn: int) -> None:
    links = [link("/files/liquidity-funding-one.pdf"), link("/files/liquidity-funding-two.pdf")][::turn]
    reading, web = read_page("".join(links))
    assert web.asked == [PAGE]


def test_a_page_with_very_many_links_is_done_fast_and_gives_no_document() -> None:
    many = "".join(link(f"/files/{n}-liquidity-funding.pdf") for n in range(100_000))
    started = time.monotonic()
    page = sources.parse_page(f"<main>{many}{link(GOOD, TITLE)}</main>", PAGE)
    assert sources.choose_document(candidate(PAGE, title=TITLE), page, frozenset()) is None
    assert time.monotonic() - started < 20
    assert len(page.links) == sources.MAX_LINKS


def test_many_equal_links_are_compared_once_each() -> None:
    """Without the cap on links, so that it is the choice itself that is measured: comparing each
    link with the highest of all again is 40,000 times 40,000 steps."""
    links = tuple((f"{SITE}/files/{n}-liquidity-funding.pdf", "") for n in range(40_000))
    page = sources.Page("", links, frozenset(), has_too_many_links=False)
    started = time.monotonic()
    assert sources.choose_document(candidate(PAGE, title=TITLE), page, frozenset()) is None
    assert time.monotonic() - started < 15


def test_every_source_has_its_name_left_out_of_the_match() -> None:
    assert set(sources.INSTITUTIONS) == set(terms.TERMS)


# ── the page when the document fails, and the reverse ──────────────────────────────────────────────────────────────
@pytest.mark.parametrize(("bad", "reason"), [
    (httpx.Response(403), "answered HTTP 403"),
    (html("Sign in"), "not a PDF"),
    (answer(b"%PDF-1.7\n"), "pypdf could not read the PDF"),
], ids=["forbidden", "a page instead", "broken"])
def test_the_page_stands_in_for_a_document_that_was_not_read(bad: httpx.Response, reason: str) -> None:
    """The item then says "From the press release": document_url is set, its record says why it was not read."""
    reading, _ = read_page(link(GOOD), {GOOD: bad})
    assert (reading.document_text, reading.document_url) == ("", GOOD)
    assert 7_950 < len(reading.page_text) <= 8_000
    page, document = reading.records
    assert (page.was_read, document.was_read) == (True, False)
    assert (document.reason or "").startswith(reason)
    assert reading.words is None


def test_a_candidate_is_read_when_only_its_document_was() -> None:
    reading, _ = read_page(link(GOOD), {GOOD: answer(make_pdf([20]))}, size=54)
    assert reading.was_read
    assert reading.page_text == ""
    assert [r.was_read for r in reading.records] == [False, True]


def test_documents_count_in_the_70_requests() -> None:
    links = [f"{SITE}/{n}" for n in range(69)]
    titles = ["liquidity funding"] * 69
    web = Web({address: html(text_of(500), link(f"/files/{n}-liquidity-funding.pdf")) for n, address in enumerate(links)})
    web.answers[f"{SITE}/files/0-liquidity-funding.pdf"] = answer(make_pdf([20]))
    result = web.read(*(candidate(a, title=t) for a, t in zip(links, titles, strict=True)))
    assert result.requests == len(web.asked) == 70
    assert len(result.read) == 69  # the pages were asked first, so every item still has its page
    assert result.read[1].records[1].reason == "the run's limit of 70 requests was reached"
