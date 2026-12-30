"""When a session that answers questions must stop reading and write (the owner's order of 2026-12-30, point 1): at three
quarters of its money, its turns or its time, whichever comes first. Code holds it: from then on the reader's tools
(server.py) and the hook before a search (shown.py) answer with one sentence and hand over nothing.

What our code can see while a session runs is each call of a tool of ours, each search, and the clock. Turns and money it
cannot: a hook is told neither (https://code.claude.com/docs/en/hooks, "Common input fields", read 2026-12-30), and the tool
server gets the call alone. So each has a stand-in:

- turns: every turn that is not the session's last calls at least one tool, so there are never more of them than calls;
- money: USD_A_CALL for each call and USD_A_SECOND for each second in which none of our tools was at work: a download or a
  long PDF costs time and no money. The two rates were laid over all 17 sessions that answered questions in the runs
  52496552705 and 52595013846: for none is the sum below what it really cost. How long our own tools took in them was not
  written down, so the sum may lie below the money by those seconds; the quarter that is left for writing is the room for it.
  tests/test_research_never_lost.py holds the table. It is measured, not proven: a dearer or a faster model needs new rates.

The time counts from the start of the session's tool server and leaves nothing out. What is kept is one small file a
session in the reader's folder: the start, a line for each call, and a line for the seconds each of our tools took.
"""

from __future__ import annotations

import time
from pathlib import Path

from ingest.research import roles

SHARE = 0.75
USD_A_SECOND, USD_A_CALL = 0.0048, 0.011
_WAITED = "waited "
WRITE_NOW = ("Three quarters of this session's money, turns or time are used. Nothing more is handed over and no search is made:"
             " write your answer now, with what you have read. Every other question stays open.")


def _file(folder: Path, session: str) -> Path:
    return folder / f"pace-{session}"


def begin(folder: Path, session: str, now: float | None = None) -> None:
    """The session's clock starts, once: a tool server that is started again finds the first start."""
    if session in roles.ROUNDS:
        try:
            with _file(folder, session).open("x", encoding="utf-8", newline="\n") as file:
                file.write(f"{time.time() if now is None else now}\n")
        except FileExistsError:
            pass


def is_over(folder: Path, session: str, now: float | None = None) -> bool:
    """Counts one more call, and says whether the session must write now. A fault goes up, and nothing is handed over."""
    if session not in roles.ROUNDS:
        return False
    begin(folder, session, now)
    with _file(folder, session).open("a", encoding="utf-8", newline="\n") as file:
        file.write("call\n")
    started, *lines = _file(folder, session).read_text(encoding="utf-8").splitlines()
    waited = sum(float(line.removeprefix(_WAITED)) for line in lines if line.startswith(_WAITED))
    return must_write(session, (time.time() if now is None else now) - float(started), lines.count("call"), waited)


def waited(folder: Path, session: str, seconds: float) -> None:
    """The seconds one of our tools took: the model did nothing meanwhile."""
    if session in roles.ROUNDS:
        with _file(folder, session).open("a", encoding="utf-8", newline="\n") as file:
            file.write(f"{_WAITED}{max(0.0, seconds):.1f}\n")


def must_write(session: str, seconds: float, calls: int, waited: float = 0.0) -> bool:
    return (at_most_spent(seconds - waited, calls) >= SHARE * roles.MOST_USD[session] or calls >= SHARE * roles.TURNS[session]
            or seconds >= SHARE * 60 * roles.MINUTES[session])


def at_most_spent(seconds: float, calls: int) -> float:
    """US dollars at list prices, the stand-in for the money. The seconds are those without our own tools."""
    return USD_A_SECOND * seconds + USD_A_CALL * calls
