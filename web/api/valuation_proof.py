"""PLAN-0018 T0 (a): the proof that Python can calculate beside the site (ADR-0120, points 2 and 5). A trial, not a feature.

Vercel serves this file at /api/valuation_proof. It adds up the numbers it is sent and knows nothing else. It answers only
a request the site's server signed at most 60 seconds ago, and only on a preview deployment; anything else gets "refused"
and no reason. Nothing is logged, stored or called. The site's side: web/lib/valuation-proof.ts.
"""

import hashlib
import hmac
import json
import os
import re
import time
from decimal import ROUND_HALF_UP, Context, Decimal, localcontext
from http.server import BaseHTTPRequestHandler

BASE_NAME = "VALUATION_BASE_KEY"
LABEL = b"valuation-service/request-signature/v1"
LEAST_BASE = 43  # characters: 32 random bytes written in base64 are 43 or 44
OLDEST, AHEAD = 60, 5  # seconds; "ahead" allows for two clocks that differ a little
LONGEST_BODY = 10_000
NUMBER = re.compile(r"-?[0-9]{1,20}(\.[0-9]{1,20})?")
calls = 0  # answers this running copy has given: 1 means the call had to start it


def calculate(numbers: list[str]) -> dict[str, str]:
    with localcontext(Context(prec=60)):
        total = sum((Decimal(n) for n in numbers), Decimal(0))
        shown = total.quantize(Decimal("0.01"), ROUND_HALF_UP) + 0  # + 0: never "-0.00"
        return {"value": format(total, "f"), "text": format(shown, "f")}


def signature(base: str, at: str, body: bytes) -> str:
    key = hmac.new(base.encode(), LABEL, hashlib.sha256).digest()
    return hmac.new(key, at.encode() + b"." + body, hashlib.sha256).hexdigest()


def is_genuine(at: str, given: str, body: bytes) -> bool:
    base = os.environ.get(BASE_NAME, "").strip()
    if os.environ.get("VERCEL_ENV") != "preview" or len(base) < LEAST_BASE or not re.fullmatch(r"[0-9]{10}", at):
        return False
    same = hmac.compare_digest(signature(base, at, body).encode(), given.encode("utf-8", "replace"))
    return same and -AHEAD <= time.time() - int(at) <= OLDEST


def read_numbers(body: bytes) -> list[str] | None:
    try:
        numbers = json.loads(body)["numbers"]
    except (ValueError, TypeError, KeyError, RecursionError):
        return None
    good = isinstance(numbers, list) and 0 < len(numbers) <= 100 and all(isinstance(n, str) and NUMBER.fullmatch(n) for n in numbers)
    return numbers if good else None


class handler(BaseHTTPRequestHandler):  # the name Vercel looks for
    def do_POST(self) -> None:
        global calls
        length = self.headers.get("Content-Length", "")
        if not re.fullmatch(r"[0-9]{1,5}", length):
            return self.refuse()
        body = self.rfile.read(int(length))
        if len(body) > LONGEST_BODY or not is_genuine(self.headers.get("X-Valuation-Time", ""), self.headers.get("X-Valuation-Signature", ""), body):
            return self.refuse()
        numbers = read_numbers(body)
        if numbers is None:
            return self.refuse()
        calls += 1
        self.answer(200, "application/json", json.dumps({**calculate(numbers), "calls": calls}))

    def refuse(self) -> None:
        self.answer(403, "text/plain; charset=utf-8", "refused")

    do_GET = do_PUT = do_DELETE = do_PATCH = do_OPTIONS = refuse

    def answer(self, status: int, kind: str, text: str) -> None:
        self.close_connection = True  # a refused body may be unread
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(text.encode())))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(text.encode())

    def log_message(self, format: str, *args: object) -> None:
        """Nothing of a request is written to a log."""
