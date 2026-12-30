"""The sessions of an Overview with a research plan (the owner's order of 2026-12-28; PLAN-0016, deviations): their names,
the reader's limits of each and the most each may cost. Plain values and nothing else, so that the reader, the tool
server, the search hook and the code steps say the same thing.

They run one after another in one job: the lead researcher's plan, five reading sessions, the lead researcher again, two
sessions with what is missing, a third round only when a main question is still open, three reviewers and the editor: fourteen
at most. The caps are written out in
`research.yml` too; tests/test_research_workflow.py holds the two equal. Taken out by the owner's order of 2026-12-30 (point 9):
the session that corrected what was doubted, its second look, and the one that measured the plan. The third round stays: in the
run of that day it gave 6 statements that passed, 3 of them with a figure, for 0.41 US dollars. The three reviewers stay: they share the statements out among them (28, 31 and 31 of 90 in the run of that day), and none repeats another. The sessions of the first form of the Overview
(form.OVERVIEW_READING) are still in the code and no workflow starts them.
"""

from __future__ import annotations

from dataclasses import dataclass

LEAD, LEAD_SECOND = "lead", "lead-second"
READING = tuple(f"reading-{n}" for n in range(1, 6))
AGAIN = ("again-1", "again-2")
THIRD = "third"
ROUNDS = (*READING, *AGAIN, THIRD)  # the sessions that answer questions, in the order they run
LATER = (*AGAIN, THIRD)
# "review-1" and "review-2" are a Comparison's reviews (reader.REVIEWS), with another budget
REVIEWERS = ("reviewer-1", "reviewer-2", "reviewer-3")  # they read and open nothing
EDITOR = "editor"
READING_ALL = (*LATER, *REVIEWERS)  # they may read every document of the run by its number
SEARCHING = (LEAD, *ROUNDS)  # the sessions that have WebSearch
ALL = (LEAD, *READING, LEAD_SECOND, *AGAIN, THIRD, *REVIEWERS, EDITOR)
# Only without the lead researcher's plan is there nothing to show, so its step alone has no `continue-on-error` in the
# workflow: what a reviewer did not look at and what no editor wrote is shown as that (report.why), and the others still run.
NEEDED = (LEAD,)

_READER = ("read_request", "open", "outline", "find", "read")
TOOLS: dict[str, tuple[str, ...]] = {
    LEAD: ("read_request",),  # it sees search results and opens no page
    **dict.fromkeys(ROUNDS, _READER),
    LEAD_SECOND: ("read_draft",),
    **dict.fromkeys(REVIEWERS, ("read_draft", "outline", "find", "read")),
    EDITOR: ("read_draft",),
}
# Characters of a draft that `read_draft` hands over at once. The client keeps an answer above 25,000 tokens from the session
# (server.MOST_AN_ANSWER); a letter that is not Latin may be a token of its own, so a piece with its marks and names stays below.
MOST_A_PIECE = 20_000
# The most a session may cost, in US dollars at list prices: the literals of the workflow's `--max-budget-usd`.
# Measured so far (runs 52379827666 and 52463320639, and the Overview of 2026-12-29): lead 0.18 to 0.23, readings 1.12 to
# 2.23, lead-second 0.25 and 0.26, the second round 0.93 to 1.05, a reviewer 0.38 to 0.39 (0.55 for reading 33 pieces, without
# an answer), editor 0.65.
# Without a reviewer or the editor a report is a partial one: their caps leave room above that.
# Since the owner's order of 2026-12-30 a reading has 2.60. All caps together are 19.75: 0.35 for the plan, 5 x 2.60 for the
# readings, 0.30 for the lead researcher again, 2 x 1.10 for the second round, 0.80 for the third, 3 x 0.70 for the reviewers and 1.00 for the
# text. The client stops a session a little above its cap (a reading at most 0.14, measured): then
# a later round starts only when the 20.00 and the job's time allow all that follows it (rounds._has_room). What the
# sessions that were taken out had is given to no other.
MOST_USD = {LEAD: 0.35, **dict.fromkeys(READING, 2.60), LEAD_SECOND: 0.30, **dict.fromkeys(AGAIN, 1.10), THIRD: 0.80, **dict.fromkeys(REVIEWERS, 0.70),
            EDITOR: 1.00}
MOST_USD_A_RUN = 20.00
AFTER_THE_ROUNDS_USD = sum(MOST_USD[name] for name in (*REVIEWERS, EDITOR))
SONNET = REVIEWERS  # every other session runs on Opus
SEARCHES = {LEAD: 8, **dict.fromkeys(READING, 40), **dict.fromkeys(AGAIN, 30), THIRD: 15}
TURNS = {LEAD: 40, **dict.fromkeys(READING, 150), LEAD_SECOND: 20, **dict.fromkeys(AGAIN, 90), THIRD: 50, **dict.fromkeys(REVIEWERS, 60), EDITOR: 20}
# All of them at their slowest are 335 minutes, with the set-up and the code steps 345
MINUTES = {LEAD: 15, **dict.fromkeys(READING, 32), LEAD_SECOND: 10, **dict.fromkeys(AGAIN, 25), THIRD: 15, **dict.fromkeys(REVIEWERS, 20), EDITOR: 25}
JOB_MINUTES = 355  # GitHub ends a job after 360: what is not sealed by then is lost
_SPARE = 10  # the set-up before the clock starts, and the code steps


def latest_start(*sessions: str) -> int:
    """The last minute of the job at which these sessions may start, so that the review and the editor still fit."""
    return JOB_MINUTES - _SPARE - sum(MINUTES[name] for name in (*sessions, *REVIEWERS, EDITOR))


@dataclass(frozen=True)
class Limits:
    """What the reader gives one session."""

    characters: int
    documents: int = 25
    requests: int = 90
    bytes: int = 200_000_000
    seconds: float = 1_500  # less than the session's step has (MINUTES): a step that runs out keeps no answer


LIMITS = {**dict.fromkeys(READING, Limits(180_000)), **dict.fromkeys(AGAIN, Limits(90_000, seconds=1_100)), THIRD: Limits(90_000, seconds=600),
          # beside the passages it is given; it opens nothing, so its seconds are never used
          **dict.fromkeys(REVIEWERS, Limits(60_000))}
