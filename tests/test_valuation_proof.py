"""PLAN-0018 T0 (a), ADR-0120 point 2: the calculation beside the site answers a signed request and refuses every other.

The handler runs on a real local port. The key is INVENTED (web/tests/fixtures/valuation-proof-vector.json); the site's own
signature over the same words is checked against the same file in web/tests/valuation-proof.test.ts, so both sides agree.
"""

import http.client
import importlib.util
import json
import threading
import time
from http.server import HTTPServer
from pathlib import Path

import pytest

WEB = Path(__file__).resolve().parents[1] / "web"
VECTOR = json.loads((WEB / "tests/fixtures/valuation-proof-vector.json").read_text(encoding="utf-8"))
BODY = VECTOR["body"].encode()

spec = importlib.util.spec_from_file_location("valuation_proof", WEB / "api/valuation_proof.py")
service = importlib.util.module_from_spec(spec)
spec.loader.exec_module(service)


@pytest.fixture
def ask(monkeypatch):
    monkeypatch.setenv("VERCEL_ENV", "preview")
    monkeypatch.setenv(service.BASE_NAME, VECTOR["base"])
    server = HTTPServer(("127.0.0.1", 0), service.handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()

    def call(body=BODY, method="POST", **headers):
        connection = http.client.HTTPConnection(*server.server_address, timeout=10)
        connection.request(method, "/api/valuation_proof", body, headers)
        answer = connection.getresponse()
        got = answer.status, answer.read().decode()
        connection.close()
        return got

    yield call
    server.shutdown()
    server.server_close()


def signed(body=BODY, age=0, base=None):
    at = str(int(time.time()) - age)
    return {"X-Valuation-Time": at, "X-Valuation-Signature": service.signature(base or VECTOR["base"], at, body)}


REFUSED = (403, "refused")


def test_a_signed_request_gets_the_exact_value_and_its_text(ask):
    status, text = ask(**signed())
    answer = json.loads(text)
    assert status == 200
    assert (answer["value"], answer["text"]) == (VECTOR["value"], VECTOR["text"])
    assert answer["calls"] >= 1


def test_refusal_1_no_signature(ask):
    assert ask() == REFUSED
    assert ask(**{"X-Valuation-Time": str(int(time.time()))}) == REFUSED


def test_refusal_2_a_wrong_signature(ask):
    good = signed()
    right = good["X-Valuation-Signature"]
    for wrong in ("0" * 64, right[:-1], right + "0", right.upper() if right.upper() != right else "x", "é"):
        assert ask(**{**good, "X-Valuation-Signature": wrong.encode("utf-8")}) == REFUSED
    assert ask(**signed(base="another-invented-line-for-tests-only-0123456789")) == REFUSED


def test_refusal_3_a_right_signature_over_another_body(ask):
    assert ask(b'{"numbers":["1","2"]}', **signed()) == REFUSED


def test_refusal_4_older_than_60_seconds(ask):
    assert ask(**signed(age=62)) == REFUSED
    assert ask(**signed(age=50))[0] == 200


def test_a_time_ahead_or_changed_or_not_a_number_is_refused(ask):
    assert ask(**signed(age=-30)) == REFUSED
    good = signed()
    assert ask(**{**good, "X-Valuation-Time": str(int(good["X-Valuation-Time"]) - 1)}) == REFUSED
    for at in ("", "now", "1e9", "-1", "9" * 400):
        assert ask(**{"X-Valuation-Time": at, "X-Valuation-Signature": service.signature(VECTOR["base"], at, BODY)}) == REFUSED


@pytest.mark.parametrize("environment", ["production", "development", "", None])
def test_outside_a_preview_even_a_signed_request_is_refused(ask, monkeypatch, environment):
    if environment is None:
        monkeypatch.delenv("VERCEL_ENV")
    else:
        monkeypatch.setenv("VERCEL_ENV", environment)
    assert ask(**signed()) == REFUSED


@pytest.mark.parametrize("base", ["", "short", "x" * 42])
def test_without_a_base_value_of_enough_length_everything_is_refused(ask, monkeypatch, base):
    monkeypatch.setenv(service.BASE_NAME, base)
    assert ask(**signed(base=base)) == REFUSED


@pytest.mark.parametrize(
    "body",
    [b"", b"not json", b"[]", b"{}", b'{"numbers":[]}', b'{"numbers":[1.5]}', b'{"numbers":["NaN"]}', b'{"numbers":["1e999999"]}', b'{"numbers":["1\\n"]}', b"\xff", b"[" * 5000],
)
def test_a_signed_body_that_is_no_list_of_numbers_is_refused_with_no_reason(ask, body):
    assert ask(body, **signed(body)) == REFUSED


def test_a_body_too_long_and_every_other_method_are_refused(ask):
    long = b'{"numbers":["1"]' + b" " * 20_000 + b"}"
    assert ask(long, **signed(long)) == REFUSED
    for method in ("GET", "PUT", "DELETE", "PATCH", "OPTIONS"):
        assert ask(method=method, **signed()) == REFUSED


def test_the_signature_is_the_one_of_the_common_file():
    assert service.signature(VECTOR["base"], VECTOR["time"], BODY) == VECTOR["signature"]


def test_the_sum_is_exact_and_its_text_is_rounded_half_up():
    assert service.calculate(["0.1", "0.2"]) == {"value": "0.3", "text": "0.30"}
    assert service.calculate(["1.005"]) == {"value": "1.005", "text": "1.01"}
    assert service.calculate(["-0.001"])["text"] == "0.00"


def test_nothing_of_a_request_is_logged(ask, capfd):
    ask(**signed())
    ask(**{**signed(), "X-Valuation-Signature": "0" * 64})
    ask(b"\xff", **signed(b"\xff"))
    out = capfd.readouterr()
    assert (out.out, out.err) == ("", "")


def test_the_comparison_is_constant_time_and_only_the_standard_library_is_used():
    code = (WEB / "api/valuation_proof.py").read_text(encoding="utf-8")
    assert "hmac.compare_digest(" in code
    imports = {line.split()[1].split(".")[0] for line in code.splitlines() if line.startswith(("import ", "from "))}
    assert imports <= {"hashlib", "hmac", "json", "os", "re", "time", "decimal", "http"}
    assert [p.name for p in (WEB / "api").glob("*.py")] == ["valuation_proof.py"]  # each file there is a public address


def test_only_this_branch_and_the_site_itself_are_deployed_and_the_function_carries_nothing_else():
    config = json.loads((WEB / "vercel.json").read_text(encoding="utf-8"))
    assert config["git"]["deploymentEnabled"] == {"**": False, "main": True, "valuation-proof-service": True}
    left_out = config["functions"]["api/valuation_proof.py"]["excludeFiles"].strip("{}").split(",")
    folders = {p.name for p in WEB.iterdir() if p.is_dir()} - {"api", "test-results", "playwright-report"}
    assert {f"{name}/**" for name in folders | {"node_modules", ".next"}} <= set(left_out)
