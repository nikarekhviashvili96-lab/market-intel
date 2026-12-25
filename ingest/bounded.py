"""A hard limit on how long one piece of outside work may hold the daily job (ADR-0113 decision 2; the owner's condition
of 2026-12-25 for the Pension Fund: "at most a few seconds").

An HTTP timeout is per step — each connection attempt, each read — so a name that does not resolve, a host with several
addresses or an answer that arrives a byte at a time can last far longer than the number says. Here the work runs in a
thread of its own and the job waits for it at most the given time, whatever the work is doing. A thread left behind is a
daemon: it cannot hold the job open at its end, and what it still brings is dropped.
"""

from __future__ import annotations

import queue
import threading
from collections.abc import Callable
from typing import Any, TypeVar

T = TypeVar("T")


class DeadlinePassed(RuntimeError):
    """The work was not done in its time."""


def within(seconds: float, work: Callable[[], T]) -> T:
    """What `work` returns (or raises), or DeadlinePassed after `seconds`."""
    done: queue.Queue[tuple[bool, Any]] = queue.Queue(maxsize=1)

    def run() -> None:
        try:
            done.put((True, work()))
        except Exception as exc:  # noqa: BLE001 — handed to the caller, who raises it below
            done.put((False, exc))

    threading.Thread(target=run, daemon=True).start()
    try:
        ok, got = done.get(timeout=max(seconds, 0))
    except queue.Empty:
        raise DeadlinePassed(f"no answer within {seconds:.0f} s") from None
    if not ok:
        raise got
    return got
