"""Stand-ins for the tests of ingest.board: the Board's two archives built in memory from the trimmed real files in
tests/fixtures/board/, FRED-shaped answers built from the same figures, and one transport that serves both and counts
what was asked. No test of ingest.board reaches the network."""

from __future__ import annotations

import io
import zipfile
from pathlib import Path
from typing import Any

import httpx

from ingest import board

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "board"
FAKE_KEY = "made-up-words-in-the-place-of-a-key"  # no key and not the shape of one: the tests only look for it in output


def xml_text(release: str) -> str:
    return (FIXTURES / f"{release}_data.xml").read_text(encoding="utf-8")


def zip_of(release: str, text: str | None = None, member: str | None = None) -> bytes:
    """The archive the Board serves for `release`, holding `text` (the trimmed real file when not given)."""
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr(member or board.RELEASES[release].member, text if text is not None else xml_text(release))
        archive.writestr(f"{release}_struct.xml", "<structure/>")
    return buffer.getvalue()


def fred_answer(series_id: str, change: dict[str, str] | None = None, drop: tuple[str, ...] = ()) -> dict[str, Any]:
    """A FRED `series/observations` answer holding the Board fixture's own figures for `series_id`; `change` replaces
    the value of a date, `drop` leaves dates out. A date the Board marks as missing is FRED's "."."""
    release = board.SERIES[series_id].release
    parsed = board.parse_data(io.BytesIO(xml_text(release).encode("utf-8")), release)[series_id]
    rows = {o.date.isoformat(): format(o.value, "f") for o in parsed.observations}
    rows.update({d.isoformat(): "." for d in parsed.missing_dates})
    rows.update(change or {})
    kept = [(day, value) for day, value in sorted(rows.items()) if day not in drop]
    return {"count": len(kept), "observations": [{"date": day, "value": value} for day, value in kept]}


class Served:
    """An httpx transport: the Board's two files and FRED's answers; `requests` lists every address asked."""

    def __init__(self, fred: dict[str, Any] | None = None, board_status: int = 200) -> None:
        self.requests: list[httpx.Request] = []
        self.fred = fred or {}
        self.board_status = board_status

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        for release, spec in board.RELEASES.items():
            if str(request.url) == spec.url:
                # a stream, as the real server's answer is: the reader counts the bytes as they arrive
                return httpx.Response(self.board_status, stream=httpx.ByteStream(zip_of(release)))
        if str(request.url).startswith(board.FRED_URL):
            series_id = request.url.params["series_id"]
            answer = self.fred.get(series_id, fred_answer(series_id))
            if isinstance(answer, Exception):
                raise answer
            status = 400 if "error_code" in answer else 200
            return httpx.Response(status, json=answer)
        return httpx.Response(404)

    def client(self) -> httpx.Client:
        return httpx.Client(transport=httpx.MockTransport(self))

    def asked(self, host: str) -> list[httpx.Request]:
        return [r for r in self.requests if r.url.host == host]
