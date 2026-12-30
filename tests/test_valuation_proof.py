"""PLAN-0018 T0 (a), ADR-0120 point 2: the calculation beside the site answers a signed request and refuses every other.

The handler runs on a real local port. The key is INVENTED (web/tests/fixtures/valuation-proof-vector.json); the site's own
signature over the same words is checked against the same file in web/tests/valuation-proof.test.ts, so both sides agree.
"""

import http.client
import importlib.util
import json
import re
import shutil
import sys
import threading
import time
from http.server import HTTPServer
from pathlib import Path

import pytest

WEB = Path(__file__).resolve().parents[1] / "web"
VECTOR = json.loads((WEB / "tests/fixtures/valuation-proof-vector.json").read_text(encoding="utf-8"))
BODY = VECTOR["body"].encode()

ENGINE_BODY = VECTOR["body"].replace("}", ',"engine":true}').encode()
INGEST, COPY = WEB.parent / "ingest", WEB / "api/_engine"
FOLDERS = ("valuation", "valuation_inputs")


def served_from(file):
    spec = importlib.util.spec_from_file_location("valuation_proof", file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


service = served_from(WEB / "api/valuation_proof.py")


def forget_engines():
    for name in [n for n in sys.modules if n.startswith("proof_")]:
        del sys.modules[name]


@pytest.fixture(autouse=True)
def nothing_loaded_yet():
    forget_engines()
    service.engines.clear()
    yield
    forget_engines()


@pytest.fixture
def ask(monkeypatch):
    monkeypatch.setenv("VERCEL_ENV", "preview")
    monkeypatch.setenv(service.BASE_NAME, VECTOR["base"])
    server = HTTPServer(("127.0.0.1", 0), service.handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()

    def call(body=BODY, method="POST", **headers):
        for _ in range(20):
            connection = http.client.HTTPConnection(*server.server_address, timeout=10)
            try:
                connection.request(method, "/api/valuation_proof", body, headers)
                answer = connection.getresponse()
                return answer.status, answer.read().decode()
            except ConnectionError:  # Windows: the service closed with the refused body unread before we read its word; ask again
                continue
            finally:
                connection.close()
        raise AssertionError("no answer in twenty tries")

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
    assert imports <= {"hashlib", "hmac", "json", "os", "re", "time", "decimal", "http", "dataclasses", "importlib", "pathlib", "sys", "typing"}
    assert [p.name for p in (WEB / "api").glob("*.py")] == ["valuation_proof.py"]  # each file there is a public address


def test_only_this_branch_and_the_site_itself_are_deployed_and_the_function_carries_nothing_else():
    config = json.loads((WEB / "vercel.json").read_text(encoding="utf-8"))
    assert config["git"]["deploymentEnabled"] == {"**": False, "main": True, "valuation-proof-service": True}
    left_out = config["functions"]["api/valuation_proof.py"]["excludeFiles"].strip("{}").split(",")
    folders = {p.name for p in WEB.iterdir() if p.is_dir()} - {"api", "test-results", "playwright-report"}
    assert {f"{name}/**" for name in folders | {"node_modules", ".next"}} <= set(left_out)
    # the engine's copy must travel with the function: every exclusion is a whole folder of web/ other than api
    assert all(re.fullmatch(r"[.\w-]+/\*\*", one) and one != "api/**" for one in left_out)


# ------------------------------------------------- the engine: from the project's own folder, and from the copy beside the service
def files(folder):
    return {p.relative_to(folder).as_posix(): p.read_bytes() for p in folder.rglob("*") if p.is_file() and "__pycache__" not in p.parts}


def test_the_copy_beside_the_service_equals_the_project_s_own_folders_byte_for_byte():
    own = {f"{name}/{path}": data for name in FOLDERS for path, data in files(INGEST / name).items()}
    assert {"valuation/engine.py", "valuation_inputs/rules.py", "valuation_inputs/settings.json"} <= set(own)
    assert files(COPY) == own


def test_a_signed_request_that_asks_for_the_engine_hears_of_both_folders_and_the_time(ask):
    status, text = ask(ENGINE_BODY, **signed(ENGINE_BODY))
    answer = json.loads(text)
    assert status == 200 and answer["value"] == VECTOR["value"]
    engine = answer["engine"]
    works = {"state": "works", "value": VECTOR["engine"]}
    assert (engine["outside"], engine["beside"]) == (works, works)
    assert engine["python"] == f"{sys.version_info.major}.{sys.version_info.minor}"
    assert engine["ms"] > 0 and engine["load_ms"] > 0
    assert set(engine) == {"outside", "beside", "python", "ms", "load_ms"}
    again = json.loads(ask(ENGINE_BODY, **signed(ENGINE_BODY))[1])["engine"]
    assert again["ms"] > 0 and again["load_ms"] is None  # loaded once


def test_the_invented_company_s_value_is_the_one_made_by_hand():
    """SPEC-0027 §4k, second example: 2,405.780 for the operating assets at 9%; plus 200, minus 500 and 50; 100 shares; carried 120 days at
    the cost of equity, which at 30% of debt is 4% + (1 + 0.8 x 30/70) x 5%."""
    equity_cost = 0.04 + (1 + 0.8 * 30 / 70) * 0.05
    assert f"{(2405.780 + 200 - 500 - 50) / 100 * (1 + equity_cost) ** (120 / 365):.2f}" == VECTOR["engine"]


def test_no_refused_request_and_no_small_calculation_loads_the_engine(ask):
    assert ask(ENGINE_BODY) == REFUSED
    assert ask(ENGINE_BODY, **{**signed(ENGINE_BODY), "X-Valuation-Signature": "0" * 64}) == REFUSED
    assert ask(ENGINE_BODY, **signed()) == REFUSED
    assert ask(ENGINE_BODY, **signed(ENGINE_BODY, age=62)) == REFUSED
    bad = b'{"numbers":[],"engine":true}'
    assert ask(bad, **signed(bad)) == REFUSED
    assert "engine" not in json.loads(ask(**signed())[1])
    assert service.engines == {} and not [n for n in sys.modules if n.startswith("proof_")]


@pytest.fixture
def host(tmp_path):
    """The service as a host might pack it: with either folder, both, or none."""

    def pack(outside, beside):
        api = tmp_path / "web/api"
        api.mkdir(parents=True)
        shutil.copy(WEB / "api/valuation_proof.py", api)
        for there, target in ((outside, tmp_path / "ingest"), (beside, api / "_engine")):
            for name in FOLDERS if there else ():
                shutil.copytree(INGEST / name, target / name, ignore=shutil.ignore_patterns("__pycache__"))
        return served_from(api / "valuation_proof.py"), tmp_path

    return pack


@pytest.mark.parametrize(("outside", "beside"), [(True, True), (True, False), (False, True), (False, False)])
def test_each_folder_is_reported_for_itself_even_when_the_project_is_importable_by_name(host, outside, beside):
    packed, _ = host(outside, beside)
    said = packed.engine_report()
    assert (said["outside"]["state"], said["beside"]["state"]) == tuple("works" if there else "absent" for there in (outside, beside))
    assert (said["ms"] is not None) == (outside or beside)


def test_each_folder_runs_its_own_files_and_shares_no_module(host):
    packed, root = host(True, True)
    with (root / "ingest/valuation/model.py").open("a", encoding="utf-8") as file:
        file.write("\nMARK = 'outside'\n")
    packed.engine_report()
    for name, folder in (("outside", root / "ingest"), ("beside", root / "web/api/_engine")):
        mine = [m for n, m in sys.modules.items() if n.startswith(f"proof_{name}_")]
        assert len(mine) > 8 and all(Path(m.__file__).resolve().is_relative_to(folder.resolve()) for m in mine)
    assert hasattr(sys.modules["proof_outside_valuation.model"], "MARK") and not hasattr(sys.modules["proof_beside_valuation.model"], "MARK")


@pytest.mark.parametrize(
    ("file", "text", "error"),
    [("valuation/core.py", "raise RuntimeError('words of the host /var/x')", "RuntimeError"), ("valuation/core.py", "def (", "SyntaxError"), ("valuation_inputs/settings.json", None, "FileNotFoundError")],
)
def test_a_folder_that_does_not_load_is_named_by_the_class_of_the_error_only(host, file, text, error):
    packed, root = host(True, True)
    broken = root / "ingest" / file
    broken.unlink() if text is None else broken.write_text(text, encoding="utf-8")
    said = packed.engine_report()
    assert said["outside"] == {"state": "failed", "error": error}
    assert said["beside"]["state"] == "works" and said["ms"] > 0
    assert "/var" not in json.dumps(said) and str(root) not in json.dumps(said)


def test_the_engine_s_answer_is_not_logged(ask, capfd):
    ask(ENGINE_BODY, **signed(ENGINE_BODY))
    out = capfd.readouterr()
    assert (out.out, out.err) == ("", "")
