"""Microsoft's stored rows for the pictures of the company's page (D-759 point 4, D-762): from the root of the repository, with it on PYTHONPATH:
python company-page-pictures/make_fixture.py <folder>

<folder> holds the SEC's real answers of run 52877886940, which are NOT in the repository: figures-MSFT.json (the company's collected
figures), record-MSFT.json (its record) and segments-MSFT*.xml (the data files of its three newest annual reports). The real job
(ingest/companies/job.py) runs on them, as tests/companies_site_sample.py runs it on an invented SEC, and what the tables would then
hold is written to web/tests/fixtures/companies-msft-sample.json. No figure is typed here. No closing price is given to the job, so
nothing that rests on a price is in the file. The definitions carry one column more than the stored table has today: `expression`,
the formula the job calculates with (ingest/companies/measures.json), which the formula panel draws.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from typing import Any

import httpx

from ingest.companies import sec
from tests.companies_made_up import REGISTRY
from tests.companies_site_sample import COLUMNS, QUARTERS, run, written
from tests.companies_stand_ins import Memory, Sec

CIK = 789019
OUT = Path(__file__).parent.parent / "web" / "tests" / "fixtures" / "companies-msft-sample.json"
REPORTS = {"000119312526323660": "segments-MSFT.xml", "000095017025100235": "segments-MSFT-2.xml", "000095017024087843": "segments-MSFT-3.xml"}


class RealAnswers(Sec):
    """The stand-in SEC, answering with the kept files; the data file of a report by the report's number."""

    def __init__(self, folder: Path) -> None:
        super().__init__()
        self.folder = folder
        self.listed["MSFT"] = CIK
        self.answers[sec.submissions(CIK)] = json.loads((folder / "record-MSFT.json").read_text(encoding="utf-8"))
        self.answers[sec.company_facts(CIK)] = json.loads((folder / "figures-MSFT.json").read_text(encoding="utf-8"))

    def _answer(self, request: httpx.Request) -> httpx.Response:
        found = re.search(rf"/data/{CIK}/(\d+)/[^/]+_htm\.xml$", str(request.url))
        if found and found[1] in REPORTS:
            self.asked.append(str(request.url))
            return httpx.Response(200, content=iter([(self.folder / REPORTS[found[1]]).read_bytes()]))
        return super()._answer(request)


def main(folder: str) -> None:
    answers, db = RealAnswers(Path(folder)), Memory()
    db.ask("MSFT")
    run(db, answers)
    tables: dict[str, Any] = json.loads(written(db, COLUMNS | QUARTERS, 0xF0000000, 2_000_000))
    expressions = {(m["id"], m["version"]): m["expression"] for m in json.loads((Path(sec.__file__).parent / "measures.json").read_text(encoding="utf-8"))["measures"]}
    definitions = tables["measure_definitions"]
    definitions["rows"] = [[*row, expressions.get((row[0], row[1]))] for row in definitions["rows"]]
    definitions["columns"] = [*definitions["columns"], "expression"]
    assert REGISTRY.measures, "the registry the job ran with"
    text = ",\n".join(f' {json.dumps(name)}: {{"columns": {json.dumps(list(table["columns"]))}, "rows": [\n  '
                      + ",\n  ".join(json.dumps(row, ensure_ascii=False, separators=(",", ":")) for row in table["rows"]) + "]}" for name, table in tables.items())
    OUT.write_text("{\n" + text + "\n}\n", encoding="utf-8", newline="\n")
    print(OUT.name, {name: len(table["rows"]) for name, table in tables.items()}, len(text), "asked:", len(answers.asked), db.ends())


if __name__ == "__main__":
    main(sys.argv[1])
