"""The valuation's calculation beside the site (ADR-0120; PLAN-0018 T4). The host serves this file at /api/valuation_service.

It hands a company's stored document, the day's close and rate and the owner's own values to one function (`answer`,
ingest/valuation_inputs/document.py: the rules, then the engine) and gives its answer back. It knows nothing else: no database, no
address, no outside call. It answers only a request the site's server signed at
most 60 seconds ago; anything else gets "refused" and no reason. Nothing is logged, stored or called. The site's side:
web/lib/companies/valuation-service.ts. The way of signing is the one of the trial (PLAN-0018 T0).

SWITCHED OFF without VALUATION_BASE_KEY: it then refuses everything.

The two folders it needs, ingest/valuation and ingest/valuation_inputs (with its settings.json), lie outside web/, and the host does not
pack them with this file (the owner's trial of 2026-12-31). So a copy travels with it, web/api/_engine, written by
tests/valuation_engine_copy.py and held to its sources by a test (ADR-0120, "Consequences"). Without the copy the sources serve.
"""

import hashlib
import hmac
import importlib
import json
import os
import re
import sys
import time
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from typing import Any

BASE_NAME = "VALUATION_BASE_KEY"
LABEL = b"valuation-service/request-signature/v1"
LEAST_BASE = 43  # characters: 32 random bytes written in base64 are 43 or 44
OLDEST, AHEAD = 60, 5  # seconds; "ahead" allows for two clocks that differ a little
LONGEST_BODY = 600_000  # more than the longest document the table takes (companies.valuation_inputs)
HERE = Path(__file__).resolve().parent
ENGINE_FOLDERS = (HERE / "_engine", HERE.parent.parent / "ingest")


NEEDED = ("valuation/engine.py", "valuation_inputs/document.py", "valuation_inputs/settings.json")


def calculation() -> Any:
    """The module of `answer`: the copy packed beside this file, or the repository's own."""
    folder = next((one for one in ENGINE_FOLDERS if all((one / name).is_file() for name in NEEDED)), None)
    if folder is None:
        raise ModuleNotFoundError("the rules and the engine are not beside the calculation")
    if str(folder) not in sys.path:
        sys.path.insert(0, str(folder))
    return importlib.import_module("valuation_inputs.document")


def signature(base: str, at: str, body: bytes) -> str:
    key = hmac.new(base.encode(), LABEL, hashlib.sha256).digest()
    return hmac.new(key, at.encode() + b"." + body, hashlib.sha256).hexdigest()


def is_genuine(at: str, given: str, body: bytes) -> bool:
    base = os.environ.get(BASE_NAME, "").strip()
    if len(base) < LEAST_BASE or not re.fullmatch(r"[0-9]{10}", at):
        return False
    same = hmac.compare_digest(signature(base, at, body).encode(), given.encode("utf-8", "replace"))
    return same and -AHEAD <= time.time() - int(at) <= OLDEST


def answer_to(body: bytes) -> str | None:
    """The whole answer as JSON; None when the body is not JSON. What the request says wrongly is refused in words, in an answer's shape."""
    try:
        plain = json.loads(body)
    except (ValueError, RecursionError):
        return None
    return json.dumps(calculation().answer(plain), ensure_ascii=False)


class handler(BaseHTTPRequestHandler):  # the name the host looks for
    timeout = 5  # seconds of waiting for the next bytes: a body that never comes holds nothing

    def do_POST(self) -> None:
        length = self.headers.get("Content-Length", "")
        if not re.fullmatch(r"[0-9]{1,6}", length) or int(length) > LONGEST_BODY:
            return self.refuse()
        body = self.rfile.read(int(length))
        if not is_genuine(self.headers.get("X-Valuation-Time", ""), self.headers.get("X-Valuation-Signature", ""), body):
            return self.refuse()
        try:
            text = answer_to(body)
        except (ImportError, AttributeError, OSError):  # a part of the calculation is not here
            return self.answer(503, "text/plain; charset=utf-8", "no engine")
        if text is None:
            return self.refuse()
        self.answer(200, "application/json; charset=utf-8", text)

    def refuse(self) -> None:
        self.answer(403, "text/plain; charset=utf-8", "refused")

    do_GET = do_HEAD = do_PUT = do_DELETE = do_PATCH = do_OPTIONS = refuse

    def send_error(self, code: int, message: str | None = None, explain: str | None = None) -> None:
        """An unknown method or a line that is no request: the server's own page of reasons is not sent."""
        self.refuse()

    def answer(self, status: int, kind: str, text: str) -> None:
        self.close_connection = True  # a refused body may be unread
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(text.encode())))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(text.encode())

    def log_message(self, format: str, *args: object) -> None:
        """Nothing of a request is written to a log."""
