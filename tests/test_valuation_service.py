"""PLAN-0018 T4, ADR-0120 point 2 (SPEC-0027 AC-2701, identity 13): the calculation beside the site answers a signed request with the
engine's own answer and refuses every other. The handler runs on a real local port. The base value is one letter repeated, no key;
the site's own signature is held to the same file (web/tests/companies-valuation-service.test.ts)."""

from __future__ import annotations

import http.client
import importlib.util
import json
import re
import socket
import threading
import time
import types
from collections.abc import Callable, Iterator
from http.server import HTTPServer
from pathlib import Path
from typing import Any

import pytest

from tests import valuation_page_sample as sample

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
    """In place of the calculation, where only the door is tested."""
    return types.SimpleNamespace(answer=lambda plain: {"asked": plain})


@pytest.fixture
def ask(monkeypatch: pytest.MonkeyPatch) -> Iterator[Ask]:
    monkeypatch.setenv(service.BASE_NAME, BASE)
    monkeypatch.setattr(service, "calculation", stand_in)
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
    assert list(config["functions"]) == ["api/valuation_service.py", "api/excel_service.py"] and config["functions"]["api/valuation_service.py"]["maxDuration"] == 10


def test_an_engine_that_is_not_there_gives_no_number(ask: Ask, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(service, "calculation", lambda: types.SimpleNamespace())
    assert ask(**signed()) == (503, "no engine")
    monkeypatch.undo()
    monkeypatch.setattr(service, "ENGINE_FOLDERS", ())
    with pytest.raises(ModuleNotFoundError):
        service.calculation()


def test_a_signed_answer_names_the_version_of_the_engines_code_and_a_refusal_does_not(ask: Ask) -> None:
    def version(headers: dict[str, str]) -> str | None:
        connection = http.client.HTTPConnection(*ask.address, timeout=10)  # type: ignore[attr-defined]
        connection.request("POST", "/api/valuation_service", BODY, headers)
        answer = connection.getresponse()
        answer.read()
        connection.close()
        return answer.getheader("X-Valuation-Engine")

    assert version(signed()) == service.code_print(service.engine_folder())
    assert version({}) is None


def test_the_engines_version_changes_with_its_code_and_with_nothing_else(tmp_path: Path) -> None:
    def made(name: str, **other: bytes) -> str:
        files = {"valuation/engine.py": b"A = 1\n", "valuation_inputs/document.py": b"B = 2\n", "valuation_inputs/settings.json": b"{}", **other}
        for path, text in files.items():
            (tmp_path / name / path).parent.mkdir(parents=True, exist_ok=True)
            (tmp_path / name / path).write_bytes(text)
        return service.code_print(tmp_path / name)

    first = made("first")
    assert re.fullmatch(r"[0-9a-f]{16}", first)
    assert made("the_same") == first
    assert made("other_line_ends", **{"valuation/engine.py": b"A = 1\r\n"}) == first
    assert made("other_tables", **{"valuation_inputs/settings.json": b'{"version": 9}'}) == first  # the tables have a version of their own
    changed = {made("a_digit", **{"valuation/engine.py": b"A = 2\n"}), made("a_rule", **{"valuation_inputs/document.py": b"B = 3\n"}),
               made("one_more_file", **{"valuation/more.py": b""}), made("moved", **{"valuation/engine.py": b"", "valuation/enginf.py": b"A = 1\n"})}
    assert len(changed) == 4 and first not in changed


# ------------------------------------------------------------------------------------------------ with the real rules and engine
COMPANIES = json.loads(sample.OUT.read_text(encoding="utf-8"))["companies"]


@pytest.fixture
def real(ask: Ask, monkeypatch: pytest.MonkeyPatch) -> Any:
    monkeypatch.undo()
    monkeypatch.setenv(service.BASE_NAME, BASE)
    return service.calculation()


def answered(ask: Ask, plain: Any) -> Any:
    body = json.dumps(plain).encode()
    status, text = ask(body, **signed(body))
    assert status == 200
    return json.loads(text)


def test_a_request_signed_as_the_site_signs_it_gets_the_answer_the_page_is_tested_with(ask: Ask, real: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    """The site's tests read this very file (web/tests/companies-valuation-service.test.ts), so page and calculation meet in one shape."""
    known = sample.held(real.settings)  # the invented companies' groups
    monkeypatch.setattr(real, "_held", lambda: known)
    healthy = COMPANIES["ZZFORG"]
    got = answered(ask, sample.request(healthy["request"], {}))
    assert got["kind"]["name"] == "steady" and got["answer"]["cases"]["base"]["per_share_price_day"]["text"]
    assert {"kind", "missing", "price_day", "growth_cut", "growth_cut_cases", "answer"} <= set(got)
    for ticker, company in COMPANIES.items():
        for one in company["answers"]:
            whole = answered(ask, sample.request(company["request"], one["mine"]))
            assert sample.shown(whole) == one["answer"] and all(whole[key] == company[key] for key in ("suggestions", "reasons")), (ticker, one["mine"])


def test_with_the_repositorys_own_settings_file_too(ask: Ask, real: Any) -> None:
    # NOGROUP has no group in either, so the file as it is gives the sample's answer
    assert sample.shown(answered(ask, sample.request(COMPANIES["NOGROUP"]["request"], {}))) == COMPANIES["NOGROUP"]["answers"][0]["answer"]


def test_the_longest_document_the_table_takes_fits_into_a_request() -> None:
    table = (ROOT / "supabase/migrations/20261230130000_spec0027_valuation_inputs.sql").read_text(encoding="utf-8")
    longest = re.search(r"length\(document::text\) <= (\d+)", table)
    assert longest and int(longest[1]) + 50_000 <= service.LONGEST_BODY <= 999_999


def test_what_the_calculation_cannot_read_is_said_in_words(ask: Ask, real: Any) -> None:
    got = answered(ask, {**COMPANIES["ZZFORG"]["request"], "document": {"shape": 7}})
    assert got["kind"]["name"] == "not read" and got["answer"]["cases"] == {} and "shape 7" in got["answer"]["refusals"][0]["sentence"]
