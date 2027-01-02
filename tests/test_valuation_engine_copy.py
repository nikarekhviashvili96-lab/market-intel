"""ADR-0120: the copy of the rules and the engine that travels with the calculation is the project's own, and works alone."""

from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

from tests import valuation_engine_copy as copy
from tests import valuation_page_sample as sample

WEB = copy.ROOT / "web"


def test_the_copy_beside_the_calculation_is_the_projects_own() -> None:
    own = copy.wanted()
    assert {"valuation/engine.py", "valuation/peers.py", "valuation_inputs/document.py", "valuation_inputs/settings.json", "valuation_excel/site.py"} <= set(own)
    assert copy.files(copy.COPY) == own, "out of date: run  python -m tests.valuation_engine_copy"


def test_what_is_left_out_is_there_and_named_rightly() -> None:
    assert all((copy.SOURCE / name).is_file() for name in copy.LEFT_OUT)


def test_the_copy_alone_gives_the_whole_answer(tmp_path: Path) -> None:
    """As on the host: another folder, no repository in reach, only the copy and Python's own library."""
    company = json.loads(sample.OUT.read_text(encoding="utf-8"))["companies"]["NOGROUP"]
    (tmp_path / "asked.json").write_text(json.dumps(sample.request(company["request"], {})), encoding="utf-8")
    code = ("import json, sys; sys.path[:0] = [sys.argv[1]]; from valuation_inputs.document import answer; "
            "print(json.dumps(answer(json.load(open('asked.json', encoding='utf-8')))))")
    done = subprocess.run([sys.executable, "-I", "-c", code, str(copy.COPY)], cwd=tmp_path, capture_output=True, text=True, timeout=60)
    assert done.returncode == 0, done.stderr
    assert sample.shown(json.loads(done.stdout)) == company["answers"][0]["answer"]


def test_the_function_carries_nothing_else_of_the_site_and_the_copy_is_not_left_out() -> None:
    config = json.loads((WEB / "vercel.json").read_text(encoding="utf-8"))
    assert config["git"]["deploymentEnabled"] == {"**": False, "main": True}
    assert len({one["excludeFiles"] for one in config["functions"].values()}) == 1  # the Excel file's function carries the same
    left_out = config["functions"]["api/valuation_service.py"]["excludeFiles"].strip("{}").split(",")
    folders = {one.name for one in WEB.iterdir() if one.is_dir()} - {"api", "test-results", "playwright-report"}
    assert {f"{name}/**" for name in folders | {"node_modules", ".next"}} <= set(left_out)
    assert all(re.fullmatch(r"[.\w-]+/\*\*", one) and one != "api/**" for one in left_out)
