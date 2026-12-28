"""The sessions of an Overview with a research plan (the owner's order of 2026-12-28; PLAN-0016, deviations): their names,
the reader's limits of each and the most each may cost. Plain values and nothing else, so that the reader, the tool
server, the search hook and the code steps say the same thing.

They run one after another in one job: the lead researcher's plan, six reading sessions, the lead researcher again, two
sessions with what is missing, a third round only when a main question is still open; then the reviewers, one session that
corrects what they doubted, a second look at that, and the editor. `research.yml` does not start them yet: until it does, the sessions of today's Overview (form.OVERVIEW_READING) stand beside these.
"""

from __future__ import annotations

from dataclasses import dataclass

LEAD, LEAD_SECOND = "lead", "lead-second"
READING = tuple(f"reading-{n}" for n in range(1, 7))
AGAIN = ("again-1", "again-2")
THIRD = "third"
ROUNDS = (*READING, *AGAIN, THIRD)  # the sessions that answer questions, in the order they run
LATER = (*AGAIN, THIRD)
# "review-1" and "review-2" are a Comparison's reviews (reader.REVIEWS), with another budget
REVIEWERS, REVIEWER_AGAIN = ("reviewer-1", "reviewer-2", "reviewer-3"), "reviewer-again"
CORRECT, EDITOR = "correct", "editor"
REVIEWING = (*REVIEWERS, REVIEWER_AGAIN)  # they read and open nothing
READING_ALL = (*LATER, *REVIEWING, CORRECT)  # they may read every document of the run by its number
SEARCHING = (LEAD, *ROUNDS, CORRECT)  # the sessions that have WebSearch
ALL = (LEAD, *READING, LEAD_SECOND, *AGAIN, THIRD, *REVIEWERS, CORRECT, REVIEWER_AGAIN, EDITOR)
NEEDED = (LEAD, *REVIEWERS, EDITOR)  # without an answer of one of them there is no report

_READER = ("read_request", "open", "outline", "find", "read")
TOOLS: dict[str, tuple[str, ...]] = {
    LEAD: ("read_request",),  # it sees search results and opens no page
    **dict.fromkeys(ROUNDS, _READER),
    LEAD_SECOND: ("read_draft",),
    **dict.fromkeys(REVIEWING, ("read_draft", "outline", "find", "read")),
    CORRECT: ("read_request", "read_draft", "open", "outline", "find", "read"),
    EDITOR: ("read_draft",),
}
# The most a session may cost, in US dollars at list prices: the literals of the workflow's `--max-budget-usd`.
MOST_USD = {LEAD: 1.00, **dict.fromkeys(READING, 2.00), LEAD_SECOND: 0.50, **dict.fromkeys(AGAIN, 1.10), THIRD: 0.55,
            **dict.fromkeys(REVIEWERS, 0.50), CORRECT: 0.50, REVIEWER_AGAIN: 0.20, EDITOR: 1.40}
MEASURE_USD = 0.15  # the session that compares a plan with the owner's own questions, after the report
MOST_USD_A_RUN = 20.00
AFTER_THE_ROUNDS_USD = sum(MOST_USD[name] for name in (*REVIEWING, CORRECT, EDITOR)) + MEASURE_USD


@dataclass(frozen=True)
class Limits:
    """What the reader gives one session."""

    characters: int
    documents: int = 25
    requests: int = 90
    bytes: int = 200_000_000
    seconds: float = 1_500


LIMITS = {**dict.fromkeys(READING, Limits(180_000)), **dict.fromkeys(LATER, Limits(90_000)), CORRECT: Limits(60_000),
          **dict.fromkeys(REVIEWERS, Limits(150_000)), REVIEWER_AGAIN: Limits(40_000)}
