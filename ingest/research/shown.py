"""The addresses a run has been shown (ADR-0116 §3): only these may be opened, so that the model cannot compose an address
that carries words out.

They come from two places: the results of the run's own searches, written here by a hook on WebSearch
(`python -m ingest.research.shown <the reader's folder>`), and the links the reader hands over inside a document's text.
The hook takes the address field of each structured result and nothing else — not the search words, not a title, not an
address inside a text — and nothing at all on a shape it does not know. It never prints, but for one fixed sentence with
a fault's kind on the error stream. At each call it also writes "yes" or "no" on whether a database key's or a sealing
key's NAME stands in its own environment or in that of the processes above it (the model's step), and "yes" or "no" on
whether the NAME of the model's own token was seen up there — without that yes, the model's step was not what was read.
The probe's proof `no-database-key` is built from these lines.

A second hook stands BEFORE WebSearch (`python -m ingest.research.shown before <folder> <session> <cap>`): our own cap on
a session's searches, beside the client's (PLAN-0016, deviation of 2026-12-27). It writes one line for each search TRIED —
the session's fixed name and "let" or "refused", nothing of the search — and lets a search through only while a free place
of the session's cap can be taken; taking a place is one atomic file creation, so two searches asked for at once cannot
both take the last one. A search that was let through uses its place whether it was answered or not. Whatever goes wrong
inside it, the search is refused (exit code 2 and one fixed sentence): it fails closed.
The words of a search it lets through it keeps in a file of the reader's folder before the search runs (the owner's order
of 2026-12-28): code counts from them how many different searches stand behind a question (gaps.py). They are never
printed, and a search whose words cannot be read or kept is refused.
Since the owner's order of 2026-12-30 it also refuses every search of a session that must write its answer now (pace.py).

The shape of a WebSearch answer was read in this project's own session records on 2026-12-25; that the hook runs inside
the GitHub action is proven only by the first run (PLAN-0016 T7).
"""

from __future__ import annotations

import json
import os
import sys
from collections.abc import Iterable, Sequence
from pathlib import Path

import httpx

from ingest.research import fetch, pace, roles

NAME = "shown.jsonl"
SEARCHES = "searches"
TRIED = "tried"
QUERIES = "queries.jsonl"  # the searches let through: the session's fixed name and the words
MAX_QUERY = 400  # characters kept of a search
SESSIONS = ("probe", "fail", *roles.SEARCHING)  # the sessions that have WebSearch; a hook is given one of these names
_KNOWN = (*SESSIONS, "law", "sector", "assessments")  # with those of an Overview's first form, which no workflow starts any more
MOST_CAP = 200  # the client's own default cap; ours is never above it
REFUSED = "The search limit of this session is reached; go on with what you have."
BLOCK = 2  # "Exit with code 2 to block the action" (https://code.claude.com/docs/en/hooks, read 2026-12-27)
ENVIRONMENT = "environment"
FORBIDDEN = ("RESEARCH_RESULT_KEY", "RESEARCH_REQUEST_KEY", "SUPABASE_DB_PASSWORD", "DB_PASSWORD", "DB_URL", "PGPASSWORD")
CLIENT = "CLAUDE_CODE_OAUTH_TOKEN"  # the name the model's client must hold: seen above, it shows that its environment was read
ABOVE = 4  # processes above the hook whose variable names are read: the shell, the client, the action, its starter
MOST = 5_000  # addresses of one run; a page full of links must not fill the machine


class Shown:
    def __init__(self, folder: Path) -> None:
        self._file = folder / NAME

    def _all(self) -> list[str]:
        if not self._file.exists():
            return []
        *lines, _ = self._file.read_text(encoding="utf-8").split("\n")  # the last may be a line the hook is still writing
        return [json.loads(line) for line in lines]

    def add(self, addresses: Iterable[object]) -> None:
        """Keeps the plain https addresses among them, each in one spelling."""
        known = dict.fromkeys(self._all())
        new: dict[str, None] = {}
        for address in addresses:
            if len(known) + len(new) >= MOST:
                break
            try:
                spelled = str(fetch.plain(address))
            except fetch.NotRead:
                continue
            if spelled not in known:
                new[spelled] = None
        with self._file.open("a", encoding="utf-8", newline="\n") as file:
            file.writelines(json.dumps(address) + "\n" for address in new)

    def has(self, url: httpx.URL) -> bool:
        return str(url) in self._all()


def addresses(event: object) -> list[str]:
    """The addresses of a WebSearch answer's results, or none when any part of it has another shape."""
    if not isinstance(event, dict) or event.get("tool_name") != "WebSearch":
        return []
    answer = event.get("tool_response")
    results = answer.get("results") if isinstance(answer, dict) else None
    if not isinstance(results, list):
        return []
    found = []
    for result in results:
        if isinstance(result, str):
            continue  # the search's own words about the results
        entries = result.get("content") if isinstance(result, dict) else None
        if not isinstance(entries, list):
            return []
        for entry in entries:
            if not (isinstance(entry, dict) and isinstance(entry.get("title"), str) and isinstance(entry.get("url"), str)):
                return []
            found.append(entry["url"])
    return found


def is_forbidden(name: str) -> bool:
    """A variable's NAME that the machine that reads the web must not hold: a database key or one of the two sealing keys."""
    return "DATABASE" in name.upper() or name in FORBIDDEN


def above(proc: Path, pid: int) -> list[set[str]]:
    """The variable names — never a value — of the processes above this one, nearest first, at most ABOVE of them.
    The hook's own environment is emptied by the workflow, so the model step's environment is seen only up there."""
    found: list[set[str]] = []
    for _ in range(ABOVE):
        try:
            status = (proc / str(pid) / "status").read_text(encoding="utf-8", errors="replace")
            pid = int(next(line for line in status.splitlines() if line.startswith("PPid:")).split()[1])
            if pid <= 1:
                break
            raw = (proc / str(pid) / "environ").read_bytes()
        except (OSError, ValueError, StopIteration, IndexError):
            break
        found.append({entry.split(b"=", 1)[0].decode("utf-8", errors="replace") for entry in raw.split(b"\0") if entry})
    return found


def environment(folder: Path) -> list[tuple[str, int, str]]:
    """What the hook wrote, a line for each call: "yes" or "no" on a forbidden name, how many processes above were read,
    and "yes" or "no" on whether one of them held the name of the model's own token (the positive control)."""
    file = folder / ENVIRONMENT
    if not file.exists():
        return []
    found = []
    for line in file.read_text(encoding="utf-8").splitlines():
        parts = line.split(" ")
        known = len(parts) == 3 and parts[0] in ("yes", "no") and parts[1].isdecimal() and parts[2] in ("yes", "no")
        found.append((parts[0], int(parts[1]), parts[2]) if known else ("other", 0, "other"))
    return found


def hook(given: str, folder: Path, proc: Path = Path("/proc"), pid: int | None = None, session: str | None = None) -> int:
    if session is not None and session not in _KNOWN:
        raise ValueError("no session of this name")
    seen = above(proc, os.getpid() if pid is None else pid)
    held = any(is_forbidden(name) for names in (set(os.environ), *seen) for name in names)
    client = any(CLIENT in names for names in seen)
    with (folder / ENVIRONMENT).open("a", encoding="utf-8", newline="\n") as file:
        # fixed words and a count: never a name, never a value
        file.write(f"{'yes' if held else 'no'} {len(seen)} {'yes' if client else 'no'}\n")
    try:
        event = json.loads(given)
    except (ValueError, RecursionError):
        return 0
    if isinstance(event, dict) and event.get("tool_name") == "WebSearch":
        with (folder / SEARCHES).open("a", encoding="utf-8", newline="\n") as file:
            file.write(f"{session or '1'}\n")  # one line for each search that was answered: the session's fixed name, nothing of the search
    Shown(folder).add(addresses(event))
    return 0


def searches(folder: Path, session: str | None = None) -> int:
    """How many answered searches the hook saw in this run, or those of one session."""
    file = folder / SEARCHES
    lines = file.read_text(encoding="utf-8").splitlines() if file.exists() else []
    return len(lines) if session is None else lines.count(session)


def tried(folder: Path, session: str) -> int:
    """How many searches the hook before WebSearch saw this session try, let through or refused."""
    file = folder / TRIED
    lines = file.read_text(encoding="utf-8").splitlines() if file.exists() else []
    return sum(1 for line in lines if line in (f"{session} let", f"{session} refused"))


def _take_a_place(folder: Path, session: str, cap: int) -> bool:
    """Takes one free place of the session's cap. Creating the file is atomic: of two calls at once only one gets a place."""
    for place in range(cap):
        try:
            os.close(os.open(folder / f"place-{session}-{place}", os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600))
        except FileExistsError:
            continue
        return True
    return False


def before(folder: Path, session: str, cap: str) -> int:
    """The hook before WebSearch: 0 lets the search through, BLOCK refuses it. A fault goes up, and `main` refuses."""
    if session not in _KNOWN or not (cap.isascii() and cap.isdecimal()) or not 1 <= int(cap) <= MOST_CAP or not folder.is_dir():
        raise ValueError("the hook before a search was not started as the workflow starts it")
    let = searches(folder, session) < int(cap) and _take_a_place(folder, session, int(cap))
    with (folder / TRIED).open("a", encoding="utf-8", newline="\n") as file:
        file.write(f"{session} {'let' if let else 'refused'}\n")  # fixed words: never anything of the search
    return 0 if let else BLOCK


def query(given: str) -> str:
    """The words of the search the client is about to run, on one line and cut at MAX_QUERY. A fault goes up when there
    are none."""
    said = " ".join(json.loads(given)["tool_input"]["query"].split())[:MAX_QUERY]
    if not said:
        raise ValueError("a search without words")
    return said


def _keep_query(folder: Path, session: str, said: str) -> None:
    with (folder / QUERIES).open("a", encoding="utf-8", newline="\n") as file:
        file.write(json.dumps([session, said]) + "\n")


def queries(folder: Path, session: str) -> list[str]:
    """The searches of one session that were let through, in their order."""
    file = folder / QUERIES
    if not file.exists():
        return []
    *lines, _ = file.read_text(encoding="utf-8").split("\n")  # the last may be a line the hook is still writing
    return [said for name, said in map(json.loads, lines) if name == session]


def main_before(arguments: Sequence[str]) -> int:
    """Fails closed: whatever goes wrong, the search is refused with the fixed sentence, and nothing else is said."""
    try:
        folder, session, cap = arguments
        said = query(sys.stdin.read())
        if pace.is_over(Path(folder), session):
            print(pace.WRITE_NOW, file=sys.stderr)
            return BLOCK
        code = before(Path(folder), session, cap)
        if code == 0:
            _keep_query(Path(folder), session, said)
    except BaseException:  # noqa: BLE001 — a hook that cannot count or keep a search must not let it through
        code = BLOCK
    if code != 0:
        print(REFUSED, file=sys.stderr)
        return BLOCK
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    """Whatever goes wrong, one fixed sentence and the fault's kind on the error stream: never its text, never a trace."""
    arguments = sys.argv[1:] if argv is None else list(argv)
    if arguments[:1] == ["before"]:
        return main_before(arguments[1:])
    try:
        folder, *session = arguments
        if len(session) > 1:
            raise ValueError("too many arguments")
        return hook(sys.stdin.read(), Path(folder), session=session[0] if session else None)
    except Exception as exc:  # noqa: BLE001 — a fault's text may hold an address or a search's words
        print(f"research: the search hook stopped ({type(exc).__name__})", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.stdin.reconfigure(encoding="utf-8", errors="replace")  # type: ignore[union-attr]
    sys.exit(main())
