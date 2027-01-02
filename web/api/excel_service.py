"""The Excel file of a valuation (2027-01-02). The host serves this file at /api/excel_service, beside the calculation.

A function of its own, so that a fault of the file or of its one package (XlsxWriter, web/requirements.txt) cannot touch the calculation.
It is handed the request a valuation was calculated from and gives the file back (ingest/valuation_excel/site.py, packed in _engine). It
answers only a request the site's server signed, by the rules and with the base value of ./valuation_service.py but under a label of its
own: a request signed for one of the two is refused by the other. It is switched off as that one is. Nothing is logged, stored or called. The site's side: web/lib/companies/valuation-service.ts, `excelOf`.

Answers: 200 the file, its name in X-Valuation-File · 422 why there is none, in words · 403 "refused" · 503 "no engine".
"""

import importlib
import importlib.util
import json
import re
import sys
import warnings
from pathlib import Path
from typing import Any

LONGEST_BODY = 700_000  # the calculation's longest request, and the figures of a kept answer
LABEL = b"excel-service/request-signature/v1"  # the same in the site's file
NOT_MADE = "the Excel file of this valuation could not be made"  # of any fault, and nothing more: its text may hold figures
KIND = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

_spec = importlib.util.spec_from_file_location("valuation_service_door", Path(__file__).resolve().parent / "valuation_service.py")
assert _spec and _spec.loader
door: Any = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(door)


def maker() -> Any:
    """The module of `file_of`: the copy packed beside this file, or the repository's own."""
    folder = door.engine_folder()
    if str(folder) not in sys.path:
        sys.path.insert(0, str(folder))
    importlib.import_module("xlsxwriter")  # not there: said as such before anything is calculated
    return importlib.import_module("valuation_excel.site")


def file_of(body: bytes) -> tuple[bytes, str] | str | None:
    """The file and its name; a text: why there is none; None when the body is no such request."""
    try:
        plain = json.loads(body)
    except (ValueError, RecursionError):
        return None
    if not isinstance(plain, dict) or not isinstance(plain.get("request"), dict) or not isinstance(plain.get("company"), str):
        return None
    site = maker()
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")  # the package warns in words that go to the log
            return site.file_of(plain, door.code_print(door.engine_folder()))  # type: ignore[no-any-return]
    except site.NoValue as reason:
        return str(reason)
    except Exception:  # noqa: BLE001 - whatever it is, it is said in the fixed words and stands in no log
        return NOT_MADE


class handler(door.handler):  # type: ignore[misc,name-defined]  # the name the host looks for
    def do_POST(self) -> None:
        length = self.headers.get("Content-Length", "")
        if not re.fullmatch(r"[0-9]{1,6}", length) or int(length) > LONGEST_BODY:
            return self.refuse()
        body = self.rfile.read(int(length))
        if not door.is_genuine(self.headers.get("X-Valuation-Time", ""), self.headers.get("X-Valuation-Signature", ""), body, LABEL):
            return self.refuse()
        try:
            made = file_of(body)
        except (ImportError, OSError):
            return self.answer(503, "text/plain; charset=utf-8", "no engine")
        except Exception:  # noqa: BLE001 - a fault outside the making itself: the same words, and no line in the log
            made = NOT_MADE
        if made is None:
            return self.refuse()
        if isinstance(made, str):
            return self.answer(422, "text/plain; charset=utf-8", made)
        self.close_connection = True
        self.send_response(200)
        self.send_header("Content-Type", KIND)
        self.send_header("Content-Length", str(len(made[0])))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Valuation-File", made[1])
        self.end_headers()
        self.wfile.write(made[0])
