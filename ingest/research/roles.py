"""The sessions of an Overview with a research plan (the owner's order of 2026-12-28; PLAN-0016, deviations): their names,
the reader's limits of each and the most each may cost. Plain values and nothing else, so that the reader, the tool
server, the search hook and the code steps say the same thing.

They run one after another in one job: the lead researcher's plan, six reading sessions, the lead researcher again, two
sessions with what is missing, and a third round only when a main question is still open. `research.yml` does not start them
yet: until it does, the sessions of today's Overview (form.OVERVIEW_READING) stand beside these.
"""

from __future__ import annotations

from dataclasses import dataclass

LEAD, LEAD_SECOND = "lead", "lead-second"
READING = tuple(f"reading-{n}" for n in range(1, 7))
AGAIN = ("again-1", "again-2")
THIRD = "third"
ROUNDS = (*READING, *AGAIN, THIRD)  # the sessions that answer questions, in the order they run
LATER = (*AGAIN, THIRD)  # they may read every document of the run by its number
SEARCHING = (LEAD, *ROUNDS)  # the sessions that have WebSearch
ALL = (LEAD, *READING, LEAD_SECOND, *AGAIN, THIRD)

_READER = ("read_request", "open", "outline", "find", "read")
TOOLS: dict[str, tuple[str, ...]] = {
    LEAD: ("read_request",),  # it sees search results and opens no page
    **dict.fromkeys(ROUNDS, _READER),
    LEAD_SECOND: ("read_draft",),
}
# The most a session may cost, in US dollars at list prices: the literals of the workflow's `--max-budget-usd`.
MOST_USD = {LEAD: 1.00, **dict.fromkeys(READING, 2.00), LEAD_SECOND: 0.50, **dict.fromkeys(AGAIN, 1.10), THIRD: 0.55}
MOST_USD_A_RUN = 20.00
AFTER_THE_ROUNDS_USD = 3.75  # three reviews 1.50, the corrections 0.50, their review 0.20, the editor 1.40, the measure 0.15


@dataclass(frozen=True)
class Limits:
    """What the reader gives one session."""

    characters: int
    documents: int = 25
    requests: int = 90
    bytes: int = 200_000_000
    seconds: float = 1_500


LIMITS = {**dict.fromkeys(READING, Limits(180_000)), **dict.fromkeys(LATER, Limits(90_000))}
