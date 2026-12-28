"""A stand-in for the web in the tests of Research's reader: a table of answers, a table of names, a clock that never
waits. Nothing here touches the network."""

from __future__ import annotations

import datetime as dt
from collections.abc import Callable, Mapping, Sequence
from pathlib import Path
from typing import Any

import httpx

from ingest.research import extract
from ingest.research.fetch import open_client
from ingest.research.reader import Reader

Handler = Callable[[httpx.Request], httpx.Response]
Answer = httpx.Response | Exception | Handler
PUBLIC = "93.184.216.34"
HTML = "text/html; charset=utf-8"


def page(text: str = "<p>A law on banks.</p>", content_type: str = HTML, status: int = 200, **headers: str) -> httpx.Response:
    return httpx.Response(status, stream=httpx.ByteStream(text.encode()),  # as sent: `content=` would unpack it at once
                          headers={"Content-Type": content_type, **{k.replace("_", "-"): v for k, v in headers.items()}})


def pdf(size: int = 100) -> httpx.Response:
    return httpx.Response(200, content=b"%PDF-1.7\n" + b"0" * size, headers={"Content-Type": "application/pdf"})


def pdf_file(pages: Sequence[Sequence[str] | bytes], title: str = "", bookmarks: Mapping[str, int] | None = None) -> bytes:
    """A small real PDF. A page is its lines (Latin letters), none for a scanned page, or a stream already packed."""
    def text(s: str) -> str:
        return "(" + s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)") + ")"

    marks = list((bookmarks or {}).items())
    first_page, first_mark = 5, 5 + 2 * len(pages)
    objects: list[bytes] = [
        f"<< /Type /Catalog /Pages 2 0 R /Lang (en-GB){f' /Outlines 4 0 R' if marks else ''} >>".encode(),
        f"<< /Type /Pages /Count {len(pages)} /Kids [{' '.join(f'{first_page + 2 * n} 0 R' for n in range(len(pages)))}] >>".encode(),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        (f"<< /First {first_mark} 0 R /Last {first_mark + len(marks) - 1} 0 R /Count {len(marks)} >>" if marks else "<< >>").encode(),
    ]
    for n, lines in enumerate(pages):
        packed = isinstance(lines, bytes)
        stream = lines if isinstance(lines, bytes) else (
            "BT /F1 12 Tf 72 720 Td " + " 0 -14 Td ".join(f"{text(line)} Tj" for line in lines) + " ET").encode("latin-1") if lines else b""
        objects.append(f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents {first_page + 2 * n + 1} 0 R >>".encode())
        objects.append(f"<< /Length {len(stream)}{' /Filter /FlateDecode' if packed else ''} >>\nstream\n".encode() + stream + b"\nendstream")
    for n, (words, page_number) in enumerate(marks):
        following = f" /Next {first_mark + n + 1} 0 R" if n + 1 < len(marks) else ""
        objects.append(f"<< /Title {text(words)} /Parent 4 0 R /Dest [{first_page + 2 * page_number} 0 R /Fit]{following} >>".encode("latin-1"))
    objects.append(f"<< /Title {text(title)} >>".encode("latin-1"))
    written, places = b"%PDF-1.4\n", []
    for n, content in enumerate(objects, 1):
        places.append(len(written))
        written += f"{n} 0 obj\n".encode() + content + b"\nendobj\n"
    table = "".join(f"{at:010} 00000 n \n" for at in places)
    return written + (f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n{table}trailer\n<< /Size {len(objects) + 1} /Root 1 0 R "
                      f"/Info {len(objects)} 0 R >>\nstartxref\n{len(written)}\n%%EOF\n").encode()


def pdf_page(*pages: Sequence[str] | bytes, title: str = "", bookmarks: Mapping[str, int] | None = None) -> httpx.Response:
    return httpx.Response(200, content=pdf_file(pages, title, bookmarks), headers={"Content-Type": "application/pdf"})


def to(address: str, status: int = 302) -> httpx.Response:
    return httpx.Response(status, headers={"Location": address})


class Unexpected(BaseException):
    """A request no test foresaw. Not an Exception: the reader answers those with "the request failed"."""


class Web:
    """`answers` by "host/path". A robots.txt that is not in the table answers 404: nothing is forbidden."""

    def __init__(self, folder: Path, answers: Mapping[str, Answer], names: Mapping[str, list[str]] | None = None) -> None:
        self.folder, self.answers, self.names = folder, dict(answers), dict(names or {})
        self.requests: list[httpx.Request] = []
        self.looked_up: list[str] = []
        self.now = 0.0
        self.waits: list[float] = []
        self.allowed_seconds: list[float] = []  # for taking each document apart

    @property
    def asked(self) -> list[str]:
        """Every request made, as the site sees it, without those for robots.txt."""
        return [a for a in self.all_asked if not a.endswith("/robots.txt")]

    @property
    def all_asked(self) -> list[str]:
        return [r.headers["Host"] + r.url.raw_path.decode() for r in self.requests]

    def _handle(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        where = request.headers["Host"] + request.url.raw_path.decode()
        answer = self.answers.get(where)
        if answer is None:
            if where.endswith("/robots.txt"):
                return httpx.Response(404)
            raise Unexpected(where)
        if isinstance(answer, Exception):
            raise answer
        return answer(request) if callable(answer) else answer

    def _resolve(self, host: str) -> list[str]:
        self.looked_up.append(host)
        return self.names.get(host, [PUBLIC])

    def _sleep(self, seconds: float) -> None:
        self.waits.append(seconds)
        self.now += seconds

    def _extract(self, data: bytes, kind: str, charset: str | None, seconds: float) -> dict[str, Any]:
        """The same work without a process of its own, which costs a fifth of a second; the tests of extract.py use one."""
        self.allowed_seconds.append(seconds)
        found = extract.take_apart(data, kind, charset)
        if "reason" in found:
            raise extract.NoText(found["reason"])
        return found

    def reader(self, session: str = "law") -> Reader:
        return Reader(self.folder, session, open_client(httpx.MockTransport(self._handle)),  # the real client's settings
                      resolve=self._resolve, sleep=self._sleep, clock=lambda: self.now, extract=self._extract,
                      now=lambda: dt.datetime(2026, 12, 28, tzinfo=dt.timezone.utc) + dt.timedelta(seconds=self.now))

    def open(self, address: str, instead_of: int | None = None, session: str = "law") -> dict:
        """Opens an address after it was shown to the run, as a search result would be."""
        reader = self.reader(session)
        reader.shown.add([address])
        return reader.open(address, instead_of)
