"""The text of one PDF with `pypdf` (SPEC-0019 REQ-1907): its first MAX_PAGES pages, within PDF_SECONDS.

A PDF is outside data that a large library takes apart, so it is read in a process of its own: only there can the time
limit really stop it and memory be limited, and whatever a broken file does to that process — an endless loop, no memory, a crash — ends as
a reason and never reaches the job. The process gets the file and nothing else: no secret from the environment.

This file is also that process's program (run by its path), so it imports the standard library and pypdf only.
"""

from __future__ import annotations

import io
import json
import os
import subprocess
import sys

MAX_PDF_BYTES = 10_000_000
MAX_PAGES = 15
PDF_SECONDS = 20.0
MAX_MEMORY = 1_000_000_000  # bytes of address space of the reading process; on Linux, where the job runs
_MOST_TEXT = 1_000_000  # characters handed back; the writer gets 12,000 of them

_KEPT_ENVIRONMENT = ("SYSTEMROOT", "PATH", "LD_LIBRARY_PATH")  # what Python itself needs to start


class PdfNotRead(Exception):
    """Why the PDF was not read; the text is stored as the record's reason."""


def pdf_text(data: bytes, seconds: float = PDF_SECONDS) -> str:
    """The raw text of the PDF's first MAX_PAGES pages (it may be empty), or PdfNotRead."""
    if len(data) > MAX_PDF_BYTES:
        raise PdfNotRead(f"larger than {MAX_PDF_BYTES // 1_000_000} MB")
    environment = {name: os.environ[name] for name in _KEPT_ENVIRONMENT if name in os.environ}
    try:
        done = subprocess.run([sys.executable, "-I", os.path.abspath(__file__), str(MAX_MEMORY)], input=data,
                              stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, env=environment, timeout=seconds, check=True)
        answer = json.loads(done.stdout)
    except subprocess.TimeoutExpired:
        raise PdfNotRead(f"reading the PDF took longer than {seconds:g} seconds") from None
    except (OSError, subprocess.CalledProcessError, ValueError) as exc:
        raise PdfNotRead(f"the PDF reader stopped: {type(exc).__name__}") from None
    if "reason" in answer:
        raise PdfNotRead(answer["reason"])
    return answer["text"]


def _limit_memory(size: int) -> None:
    """Linux only: past the limit Python gets no memory and the PDF is not read. Windows has no such call; there (the
    owner's computer, tests) only the time limit and pypdf's own limits on a stream's size hold."""
    if sys.platform == "linux":
        import resource

        resource.setrlimit(resource.RLIMIT_AS, (size, size))


def _read(data: bytes) -> dict[str, str]:
    from pypdf import PdfReader
    from pypdf.errors import DependencyError

    if b"%PDF-" not in data[:1024]:
        return {"reason": "not a PDF"}
    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted and not reader.decrypt(""):
            return {"reason": "the PDF needs a password"}
        pages = [reader.pages[i].extract_text() for i in range(min(len(reader.pages), MAX_PAGES))]
    except DependencyError:
        return {"reason": "the PDF needs a package this project does not install"}
    except Exception as exc:  # noqa: BLE001 — a broken file can make pypdf raise anything
        return {"reason": f"pypdf could not read the PDF: {type(exc).__name__}"}
    return {"text": "\n".join(pages)[:_MOST_TEXT]}


if __name__ == "__main__":
    _limit_memory(int(sys.argv[1]))
    sys.stdout.write(json.dumps(_read(sys.stdin.buffer.read())))  # ASCII only, whatever the text holds
