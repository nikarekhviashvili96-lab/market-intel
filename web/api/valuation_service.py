"""The valuation's calculation beside the site (ADR-0120; PLAN-0018 T4). The host serves this file at /api/valuation_service.

It hands one document of numbers to the engine (ingest/valuation, `value_of_document`) and gives the engine's answer back. It
knows nothing else: no database, no company, no address, no outside call. It answers only a request the site's server signed at
most 60 seconds ago; anything else gets "refused" and no reason. Nothing is logged, stored or called. The site's side:
web/lib/companies/valuation-service.ts. The way of signing is the one of the trial (PLAN-0018 T0).

SWITCHED OFF without VALUATION_BASE_KEY: it then refuses everything.

The engine's folder lies outside web/. Whether the host packs it with this file is NOT PROVED before the owner's trial; if it does
not, a copy goes into web/api/_engine/valuation, with a test that it equals its source (ADR-0120, "Consequences").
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
LONGEST_BODY = 100_000
HERE = Path(__file__).resolve().parent
ENGINE_FOLDERS = (HERE / "_engine", HERE.parent.parent / "ingest")


def engine() -> Any:
    """The one engine of the repository, or its copy packed beside this file; it imports nothing but itself."""
    folder = next((one for one in ENGINE_FOLDERS if (one / "valuation" / "engine.py").is_file()), None)
    if folder is None:
        raise ModuleNotFoundError("the engine is not beside the calculation")
    if str(folder) not in sys.path:
        sys.path.insert(0, str(folder))
    return importlib.import_module("valuation")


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
    """The engine's whole answer as JSON; None when the body is not JSON. What the document says wrongly, the engine refuses in words."""
    try:
        document = json.loads(body)
    except (ValueError, RecursionError):
        return None
    valuation = engine()
    return json.dumps(valuation.to_plain(valuation.value_of_document(document)), ensure_ascii=False)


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
        except (ImportError, AttributeError):  # the engine, or its reading of a document, is not here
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
