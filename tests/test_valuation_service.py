"""PLAN-0018 T4, ADR-0120 point 2 (SPEC-0027 AC-2701, identity 13): the calculation beside the site answers a signed request with the
engine's own answer and refuses every other. The handler runs on a real local port. The base value is one letter repeated, no key;
the site's own signature is held to the same file (web/tests/companies-valuation-service.test.ts)."""

from __future__ import annotations

import http.client
import importlib.util
import json
import os
import socket
import threading
import time
import types
from collections.abc import Callable, Iterator
from http.server import HTTPServer
from pathlib import Path
from typing import Any

import pytest

ROOT = Path(__file__).resolve().parent.parent
VECTOR = json.loads((ROOT / "web/tests/fixtures/valuation-signature.json").read_text(encoding="utf-8"))
BASE = VECTOR["letter"] * VECTOR["times"]
BODY = VECTOR["body"].encode()
REFUSED = (403, "refused")

spec = importlib.util.spec_from_file_location("valuation_service", ROOT / "web/api/valuation_service.py")
assert spec and spec.loader
service = importlib.util.module_from_spec(spec)
spec.loader.exec_module(service)

Ask = Callable[..., tuple[int, str]]


def stand_in() -> types.SimpleNamespace:
    """In place of the engine, where only the door is tested."""
    return types.SimpleNamespace(value_of_document=lambda document: {"asked": document}, to_plain=lambda node: node)


@pytest.fixture
def ask(monkeypatch: pytest.MonkeyPatch) -> Iterator[Ask]:
    monkeypatch.setenv(service.BASE_NAME, BASE)
    monkeypatch.setattr(service, "engine", stand_in)
    server = HTTPServer(("127.0.0.1", 0), service.handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()

    def call(body: bytes = BODY, method: str = "POST", **headers: Any) -> tuple[int, str]:
        connection = http.client.HTTPConnection("127.0.0.1", server.server_address[1], timeout=10)
        connection.request(method, "/api/valuation_service", body, headers)
        answer = connection.getresponse()
        got = answer.status, answer.read().decode()
        connection.close()
        return got

    call.address = server.server_address  # type: ignore[attr-defined]
    yield call
    server.shutdown()
    server.server_close()


def signed(body: bytes = BODY, age: int = 0, base: str = BASE) -> dict[str, str]:
    at = str(int(time.time()) - age)
    return {"X-Valuation-Time": at, "X-Valuation-Signature": service.signature(base, at, body)}


def test_the_signature_is_the_one_the_site_makes() -> None:
    assert service.signature(BASE, VECTOR["time"], BODY) == VECTOR["signature"]


def test_a_signed_request_gets_the_answer(ask: Ask) -> None:
    status, text = ask(**signed())
    assert (status, json.loads(text)) == (200, {"asked": json.loads(BODY)})


def test_the_four_refusals_give_no_number_and_no_reason(ask: Ask) -> None:
    good = signed()
    right = good["X-Valuation-Signature"]
    assert ask() == REFUSED  # none
    for wrong in ("0" * 64, right[:-1], right + "0", "\u00e9"):
        assert ask(**{**good, "X-Valuation-Signature": wrong.encode("utf-8")}) == REFUSED
    assert ask(**signed(base="b" * 43)) == REFUSED
    assert ask(BODY + b" ", **good) == REFUSED  # a right one over another body
    assert ask(**signed(age=62)) == REFUSED
    assert ask(**signed(age=-60)) == REFUSED  # a time ahead


def test_switched_off_without_the_base_value(ask: Ask, monkeypatch: pytest.MonkeyPatch) -> None:
    good = signed()
    for base in ("", BASE[1:]):
        monkeypatch.setenv(service.BASE_NAME, base)
        assert ask(**good) == REFUSED
        assert ask(**signed(base=base)) == REFUSED
    monkeypatch.delenv(service.BASE_NAME)
    assert ask(**good) == REFUSED


def test_another_method_no_json_and_a_body_too_long(ask: Ask) -> None:
    for method in ("GET", "PUT", "DELETE", "PATCH", "OPTIONS"):
        # no body: one that is never read may make the system reset the line before the answer is read
        assert ask(b"", method=method, **signed(b"")) == REFUSED
    for body in (b"{", b"[" * 60_000, b"\xff"):
        assert ask(body, **signed(body)) == REFUSED
    # refused by its declared length, before a byte is read (so none is sent here: an unread body may reset the line)
    assert ask(b"", **{**signed(b""), "Content-Length": str(service.LONGEST_BODY + 1)}) == REFUSED


def test_head_trace_and_unknown_methods_say_no_more(ask: Ask) -> None:
    assert ask(b"", method="HEAD", **signed(b"")) == (403, "")  # an answer to HEAD carries no body
    for method in ("TRACE", "CONNECT", "BREW"):
        assert ask(b"", method=method, **signed(b"")) == REFUSED
    with socket.create_connection(ask.address, timeout=10) as line:  # type: ignore[attr-defined]
        line.sendall(b"not a request at all\r\n\r\n")
        said = b"".join(iter(lambda: line.recv(4096), b"")).decode()
    assert said.endswith("refused") and "<" not in said and "syntax" not in said


def test_a_body_that_never_comes_does_not_hold_the_function(ask: Ask, monkeypatch: pytest.MonkeyPatch) -> None:
    assert service.handler.timeout == 5
    monkeypatch.setattr(service.handler, "timeout", 0.3)
    with socket.create_connection(ask.address, timeout=5) as line:  # type: ignore[attr-defined]
        line.sendall(b"POST /api/valuation_service HTTP/1.1\r\nHost: x\r\nContent-Length: 10\r\n\r\n")
        assert line.recv(4096) == b""  # closed, no answer; without the limit this waits until the test's own five seconds
    config = json.loads((ROOT / "web/vercel.json").read_text(encoding="utf-8"))
    assert config["functions"] == {"api/valuation_service.py": {"maxDuration": 10}}


def test_an_engine_that_is_not_there_gives_no_number(ask: Ask, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(service, "engine", lambda: types.SimpleNamespace())
    assert ask(**signed()) == (503, "no engine")
    monkeypatch.undo()
    monkeypatch.setattr(service, "ENGINE_FOLDERS", ())
    with pytest.raises(ModuleNotFoundError):
        service.engine()


# ------------------------------------------------------------------------------------------------ with the real engine
SOURCES = Path(os.environ.get("VALUATION_SOURCES") or ROOT) / "ingest"
READS_A_DOCUMENT = "def value_of_document" in (SOURCES / "valuation" / "engine.py").read_text(encoding="utf-8")


@pytest.mark.skipif(not READS_A_DOCUMENT, reason="the engine's value_of_document comes with another pull request; VALUATION_SOURCES=<folder with ingest/> runs this on its code")
def test_the_answer_equals_the_engine_called_directly(ask: Ask, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.undo()
    monkeypatch.setenv(service.BASE_NAME, BASE)
    monkeypatch.setattr(service, "ENGINE_FOLDERS", (SOURCES,))
    engine = service.engine()
    companies = json.loads((ROOT / "web/tests/fixtures/valuation-sample.json").read_text(encoding="utf-8"))["companies"]
    for company in companies.values():
        for one in company["answers"]:
            document = {**company["stored"]["request"], **({"document": one["mine"]} if one["mine"] else {})}
            body = json.dumps(document).encode()
            status, text = ask(body, **signed(body))
            assert status == 200
            assert json.loads(text) == json.loads(json.dumps(engine.to_plain(engine.value_of_document(document))))
            assert json.loads(text)["refusals"] == one["answer"]["refusals"]
