"""A stand-in for the web in the tests of Research's reader: a table of answers, a table of names, a clock that never
waits. Nothing here touches the network."""

from __future__ import annotations

from collections.abc import Callable, Mapping
from pathlib import Path

import httpx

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

    def reader(self, session: str = "law") -> Reader:
        return Reader(self.folder, session, open_client(httpx.MockTransport(self._handle)),  # the real client's settings
                      resolve=self._resolve, sleep=self._sleep, clock=lambda: self.now)

    def open(self, address: str, instead_of: int | None = None, session: str = "law") -> dict:
        """Opens an address after it was shown to the run, as a search result would be."""
        reader = self.reader(session)
        reader.shown.add([address])
        return reader.open(address, instead_of)
