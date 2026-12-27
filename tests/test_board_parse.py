"""Tests for ingest.board — reading the Federal Reserve Board's own H.15 and H.10 files (D-717; docs/domain/
fred-replacement.md §7). The fixtures are the Board's real files of 2026-12-28, trimmed to a few rows per series."""

from __future__ import annotations

import datetime as dt
import io
import zipfile
from decimal import Decimal

import httpx
import pytest

from ingest import board
from tests.board_fakes import Served, xml_text, zip_of

H15_IDS = {"DGS1MO", "DGS3MO", "DGS6MO", "DGS1", "DGS2", "DGS3", "DGS5", "DGS7", "DGS10", "DGS20", "DGS30", "DFF"}
H10_IDS = {"DEXUSEU", "DEXUSUK", "DEXJPUS"}
PAGE_TEXT = "WORDS-OF-THE-PAGE"


def parse(release: str, text: str | None = None) -> dict:
    return board.parse_data(io.BytesIO((text if text is not None else xml_text(release)).encode("utf-8")), release)


def refused(release: str, text: str) -> str:
    with pytest.raises(board.BoardParseError) as caught:
        parse(release, text)
    message = str(caught.value)
    assert PAGE_TEXT not in message  # nothing of the file's own text reaches a log
    return message


# ── what is read ──────────────────────────────────────────────────────────────────────────────────────────────────────
def test_the_fifteen_series_and_no_other() -> None:
    assert set(board.SERIES) == H15_IDS | H10_IDS
    assert "DFEDTARU" not in board.SERIES  # the Board publishes no data file of the target range: left out
    assert set(parse("H15")) == H15_IDS
    assert set(parse("H10")) == H10_IDS


def test_yields_are_percent_by_business_day_under_the_site_ids() -> None:
    dgs10 = parse("H15")["DGS10"]
    assert (dgs10.observations[0].date, dgs10.observations[0].value) == (dt.date(1962, 1, 2), Decimal("4.06"))
    assert [o.date for o in dgs10.observations] == sorted(o.date for o in dgs10.observations)
    assert parse("H15")["DGS1MO"].observations[0].date == dt.date(2001, 7, 31)


def test_the_federal_funds_rate_is_the_seven_day_series() -> None:
    dates = {o.date for o in parse("H15")["DFF"].observations}
    assert dt.date(1954, 7, 3) in dates  # a Saturday: the daily series, as FRED's "Daily, 7-Day", not the business-day one


def test_exchange_rates_keep_the_stored_units() -> None:
    rates = parse("H10")
    assert rates["DEXUSEU"].observations[0] == board.Observation(dt.date(1999, 1, 4), Decimal("1.1812"))  # USD per EUR
    assert rates["DEXUSUK"].observations[0] == board.Observation(dt.date(1971, 1, 4), Decimal("2.3938"))  # USD per GBP
    yen = rates["DEXJPUS"].observations[0]  # JPY per USD
    assert (yen.date, format(yen.value, "f")) == (dt.date(1971, 1, 4), "357.73")


# ── missing values ────────────────────────────────────────────────────────────────────────────────────────────────────
def test_a_missing_value_is_skipped_and_never_stored() -> None:
    marked = 0
    for release in ("H15", "H10"):
        for parsed in parse(release).values():
            stored = {o.date for o in parsed.observations}
            marked += len(parsed.missing_dates)
            assert not stored & set(parsed.missing_dates)
            assert all(o.value != Decimal("-9999") for o in parsed.observations)
    assert marked > 0  # the trimmed files do hold "ND" rows


@pytest.mark.parametrize("status", ["ND", "NA", "NC"])
def test_each_missing_mark_is_skipped(status: str) -> None:
    text = xml_text("H10").replace(
        'OBS_STATUS="A" OBS_VALUE="1.1812" TIME_PERIOD="1999-01-04"',
        f'OBS_STATUS="{status}" OBS_VALUE="-9999" TIME_PERIOD="1999-01-04"',
    )
    euro = parse("H10", text)["DEXUSEU"]
    assert dt.date(1999, 1, 4) in euro.missing_dates
    assert dt.date(1999, 1, 4) not in {o.date for o in euro.observations}


def test_a_missing_mark_never_becomes_zero() -> None:
    for release in ("H15", "H10"):
        for series_id, parsed in parse(release).items():
            if series_id in H10_IDS:
                assert all(o.value > 0 for o in parsed.observations)


# ── an unexpected shape fails loudly, with a fixed message ────────────────────────────────────────────────────────────
EURO_ROW = 'OBS_STATUS="A" OBS_VALUE="1.1812" TIME_PERIOD="1999-01-04"'


def test_a_wanted_series_that_is_absent() -> None:
    text = xml_text("H15").replace('SERIES_NAME="RIFLGFCY10_N.B"', 'SERIES_NAME="RIFLGFCY10_N.X"')
    assert refused("H15", text) == "Board H15: the file lacks the series of DGS10"


def test_a_series_that_appears_twice() -> None:
    text = xml_text("H10").replace('SERIES_NAME="RXI_N.B.CA"', 'SERIES_NAME="RXI_N.B.JA"').replace(
        'CURRENCY="CAD"', 'CURRENCY="JPY"'
    )
    assert refused("H10", text) == "Board DEXJPUS: the series appears twice in the file"


def test_another_unit() -> None:
    text = xml_text("H15").replace('UNIT="Percent:_Per_Year"', f'UNIT="{PAGE_TEXT}"')
    assert refused("H15", text).endswith(": the series is in another unit, frequency or currency")


def test_another_frequency() -> None:
    text = xml_text("H10").replace('FREQ="9" FX="EUR"', 'FREQ="129" FX="EUR"')
    assert refused("H10", text) == "Board DEXUSEU: the series is in another unit, frequency or currency"


def test_a_value_that_is_not_a_number() -> None:
    text = xml_text("H10").replace(EURO_ROW, EURO_ROW.replace("1.1812", PAGE_TEXT))
    assert refused("H10", text) == "Board DEXUSEU: a value that is not a number"


def test_the_no_data_mark_on_a_row_marked_normal() -> None:
    text = xml_text("H10").replace(EURO_ROW, EURO_ROW.replace("1.1812", "-9999"))
    assert refused("H10", text) == "Board DEXUSEU: the no-data mark on a row marked normal"


def test_a_rate_out_of_range() -> None:
    text = xml_text("H10").replace(EURO_ROW, EURO_ROW.replace("1.1812", "0"))
    assert refused("H10", text) == "Board DEXUSEU: a value out of range"
    text = xml_text("H15").replace('OBS_VALUE="4.06" TIME_PERIOD="1962-01-02"', 'OBS_VALUE="406" TIME_PERIOD="1962-01-02"')
    assert refused("H15", text) == "Board DGS10: a value out of range"


def test_an_unknown_status() -> None:
    text = xml_text("H10").replace(EURO_ROW, EURO_ROW.replace('OBS_STATUS="A"', f'OBS_STATUS="{PAGE_TEXT}"'))
    assert refused("H10", text) == "Board DEXUSEU: a row with an unknown status"


def test_an_invalid_date() -> None:
    text = xml_text("H10").replace(EURO_ROW, EURO_ROW.replace("1999-01-04", PAGE_TEXT))
    assert refused("H10", text) == "Board DEXUSEU: a row without a valid date"


def test_dates_out_of_order() -> None:
    text = xml_text("H10").replace(EURO_ROW, EURO_ROW.replace("1999-01-04", "2030-01-04"))
    assert refused("H10", text) == "Board DEXUSEU: a repeated or out-of-order date"


def test_a_series_whose_every_row_is_missing() -> None:
    text = xml_text("H10")
    start = text.index('SERIES_NAME="RXI$US_N.B.EU"')
    end = text.index("</kf:Series>", start)
    block = text[start:end].replace('OBS_STATUS="A"', 'OBS_STATUS="ND"')
    assert refused("H10", text[:start] + block + text[end:]) == "Board DEXUSEU: no observation in the file"


def test_a_file_that_is_not_xml() -> None:
    assert refused("H15", f"<html><body>{PAGE_TEXT}<br></body></html>") == "Board H15: the file is not well-formed XML"
    assert refused("H15", "") == "Board H15: the file is not well-formed XML"


def test_a_document_type_declaration_is_refused() -> None:
    # entity tricks (a file that grows when read, a file that names another file) start with a declaration: none is read
    text = xml_text("H15").replace(
        "<message:MessageGroup", f'<!DOCTYPE m [<!ENTITY a "{PAGE_TEXT}">]>\n<message:MessageGroup', 1
    )
    assert refused("H15", text) == "Board H15: the file declares a document type"


@pytest.mark.parametrize("encoding", [PAGE_TEXT, "shift_jis", "utf-16"])
def test_an_encoding_named_by_the_file_is_never_followed(encoding: str) -> None:
    # the two real files are UTF-8; whatever the first line names, the file is read as UTF-8 and no word of it is shown
    text = xml_text("H10").replace('encoding="UTF-8"', f'encoding="{encoding}"', 1)
    assert f'encoding="{encoding}"' in text
    assert set(parse("H10", text)) == H10_IDS


def test_bytes_that_are_no_text() -> None:
    with pytest.raises(board.BoardParseError) as caught:
        board.parse_data(io.BytesIO(xml_text("H10").encode("utf-8").replace(b"Federal", b"\xff\xfe\xfa")), "H10")
    assert str(caught.value) == "Board H10: the file is not well-formed XML"


def test_more_rows_than_the_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(board, "MAX_ROWS", 5)
    assert refused("H10", xml_text("H10")) == "Board DEXUSEU: more rows than the limit"


# every Treasury maturity under its own id: the Board's code and the file's own MATURITY mark, written out here
YIELDS = {
    "DGS1MO": ("RIFLGFCM01_N.B", "M1"), "DGS3MO": ("RIFLGFCM03_N.B", "M3"), "DGS6MO": ("RIFLGFCM06_N.B", "M6"),
    "DGS1": ("RIFLGFCY01_N.B", "Y1"), "DGS2": ("RIFLGFCY02_N.B", "Y2"), "DGS3": ("RIFLGFCY03_N.B", "Y3"),
    "DGS5": ("RIFLGFCY05_N.B", "Y5"), "DGS7": ("RIFLGFCY07_N.B", "Y7"), "DGS10": ("RIFLGFCY10_N.B", "Y10"),
    "DGS20": ("RIFLGFCY20_N.B", "Y20"), "DGS30": ("RIFLGFCY30_N.B", "Y30"),
}  # fmt: skip


def test_each_maturity_is_read_under_its_own_id() -> None:
    text = xml_text("H15")
    for site_id, (code, maturity) in YIELDS.items():
        assert board.SERIES[site_id].code == code
        assert f'INSTRUMENT="TCMNOM" MATURITY="{maturity}" SERIES_NAME="{code}"' in text
    assert board.SERIES["DFF"].code == "RIFSPFF_N.D"
    assert 'FREQ="8" INSTRUMENT="FF" MATURITY="O" SERIES_NAME="RIFSPFF_N.D"' in text
    assert {i: w.code for i, w in board.SERIES.items() if w.release == "H10"} == {
        "DEXUSEU": "RXI$US_N.B.EU", "DEXUSUK": "RXI$US_N.B.UK", "DEXJPUS": "RXI_N.B.JA",
    }  # fmt: skip


def test_each_series_holds_its_own_rows() -> None:
    # the last value of each series in the trimmed real file, read here straight from the text, not through the reader
    for release in ("H15", "H10"):
        text, parsed = xml_text(release), parse(release)
        for site_id, wanted in board.SERIES.items():
            if wanted.release != release:
                continue
            start = text.index(f'SERIES_NAME="{wanted.code}"')
            block = text[start : text.index("</kf:Series>", start)]
            last = block.rstrip().splitlines()[-1]
            assert f'TIME_PERIOD="{parsed[site_id].observations[-1].date.isoformat()}"' in last
            assert f'OBS_VALUE="{parsed[site_id].observations[-1].value}' in last


def test_an_unknown_release() -> None:
    with pytest.raises(KeyError):
        parse("H8", "<a/>")


# ── the archive ───────────────────────────────────────────────────────────────────────────────────────────────────────
def test_the_archive_is_read_in_memory() -> None:
    assert set(board.parse_zip(zip_of("H10"), "H10")) == H10_IDS


def test_an_answer_that_is_no_archive() -> None:
    with pytest.raises(board.BoardParseError) as caught:
        board.parse_zip(f"<html>{PAGE_TEXT}</html>".encode(), "H15")
    assert str(caught.value) == "Board H15: the answer is not a zip archive"


def test_an_archive_without_its_data_file() -> None:
    with pytest.raises(board.BoardParseError) as caught:
        board.parse_zip(zip_of("H15", member="../other.xml"), "H15")
    assert str(caught.value) == "Board H15: the archive lacks its data file"


def test_an_archive_that_unpacks_too_large(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(board, "MAX_XML_BYTES", 1000)
    with pytest.raises(board.BoardParseError) as caught:
        board.parse_zip(zip_of("H15"), "H15")
    assert str(caught.value) == "Board H15: the data file is larger than the limit"


def test_an_archive_packed_in_another_way() -> None:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_LZMA) as archive:
        archive.writestr("H10_data.xml", xml_text("H10"))
    with pytest.raises(board.BoardParseError) as caught:
        board.parse_zip(buffer.getvalue(), "H10")
    assert str(caught.value) == "Board H10: the data file is packed in an unexpected way"


def test_a_damaged_archive() -> None:
    data = bytearray(zip_of("H10"))
    data[60:90] = b"\x00" * 30  # inside the packed data file
    with pytest.raises(board.BoardParseError) as caught:
        board.parse_zip(bytes(data), "H10")
    assert str(caught.value) in ("Board H10: the answer is not a zip archive", "Board H10: the file is not well-formed XML")


# ── the request ───────────────────────────────────────────────────────────────────────────────────────────────────────
def test_one_request_per_file_to_the_release_page_address() -> None:
    served = Served()
    with served.client() as client:
        assert set(board.read_release(client, "H15")) == H15_IDS
        assert set(board.read_release(client, "H10")) == H10_IDS
    assert [str(r.url) for r in served.requests] == [
        "https://www.federalreserve.gov/releases/h15/data/FRB_h15_xml.zip",
        "https://www.federalreserve.gov/releases/h10/data/FRB_h10_xml.zip",
    ]
    assert all(r.headers["User-Agent"] == "market-intel/1.0 (personal dashboard)" for r in served.requests)
    assert all(r.headers["Accept-Encoding"] == "identity" for r in served.requests)
    # the other readers' limit (ingest/georgia.py `_get`), as the request itself carries it
    assert all(set(r.extensions["timeout"].values()) == {60} for r in served.requests)


def test_an_answer_packed_once_more_is_refused_not_unpacked() -> None:
    def packed(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, headers={"Content-Encoding": "gzip"}, stream=httpx.ByteStream(b"\x1f\x8b" + b"\x00" * 50))

    with httpx.Client(transport=httpx.MockTransport(packed)) as client, pytest.raises(board.BoardFetchError) as caught:
        board.read_release(client, "H15")
    assert str(caught.value) == "Board H15: the answer is packed in an unexpected way"


def test_an_answer_that_takes_too_long(monkeypatch: pytest.MonkeyPatch) -> None:
    ticks = iter(range(0, 1_000_000, 301))  # every look at the clock is 301 seconds later: one second past the limit
    monkeypatch.setattr(board, "_now", lambda: next(ticks))
    with Served().client() as client, pytest.raises(board.BoardFetchError) as caught:
        board.read_release(client, "H15")
    assert str(caught.value) == "Board H15: the answer took longer than the limit"
    assert board.BOARD_TOTAL_SECONDS == 300


def test_an_http_error_is_not_retried() -> None:
    served = Served(board_status=503)
    with served.client() as client, pytest.raises(board.BoardFetchError) as caught:
        board.read_release(client, "H15")
    assert str(caught.value) == "Board H15: www.federalreserve.gov answered HTTP 503"
    assert len(served.requests) == 1


def test_a_redirect_is_not_followed() -> None:
    def moved(request: httpx.Request) -> httpx.Response:
        return httpx.Response(302, headers={"Location": "https://example.org/elsewhere.zip"})

    with httpx.Client(transport=httpx.MockTransport(moved)) as client, pytest.raises(board.BoardFetchError) as caught:
        board.read_release(client, "H10")
    assert str(caught.value) == "Board H10: www.federalreserve.gov answered HTTP 302"


def test_a_failed_connection() -> None:
    def down(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectTimeout(PAGE_TEXT)

    with httpx.Client(transport=httpx.MockTransport(down)) as client, pytest.raises(board.BoardFetchError) as caught:
        board.read_release(client, "H10")
    assert str(caught.value) == "Board H10: request failed: ConnectTimeout"


def test_an_answer_larger_than_the_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(board, "MAX_ZIP_BYTES", 100)
    with Served().client() as client, pytest.raises(board.BoardFetchError) as caught:
        board.read_release(client, "H15")
    assert str(caught.value) == "Board H15: the answer is larger than the limit"
