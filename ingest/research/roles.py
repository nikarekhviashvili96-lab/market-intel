"""The sessions of an Overview with a research plan (the owner's order of 2026-12-28; PLAN-0016, deviations): their names,
the reader's limits of each and the most each may cost. Plain values and nothing else, so that the reader, the tool
server, the search hook and the code steps say the same thing.

They run one after another in one job: the lead researcher's plan, five reading sessions, the lead researcher again, two
sessions with what is missing, a third round only when a main question is still open; then the reviewers, one session that
corrects what they doubted, a second look at that, the editor, and one that measures the plan. The caps are written out in
`research.yml` too; tests/test_research_workflow.py holds the two equal. The sessions of the first form of the Overview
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
REVIEWERS, REVIEWER_AGAIN = ("reviewer-1", "reviewer-2", "reviewer-3"), "reviewer-again"
CORRECT, EDITOR = "correct", "editor"
MEASURE = "measure"  # compares the plan with the owner's own questions, when the report is written; no part of it
REVIEWING = (*REVIEWERS, REVIEWER_AGAIN)  # they read and open nothing
READING_ALL = (*LATER, *REVIEWING, CORRECT)  # they may read every document of the run by its number
SEARCHING = (LEAD, *ROUNDS, CORRECT)  # the sessions that have WebSearch
ALL = (LEAD, *READING, LEAD_SECOND, *AGAIN, THIRD, *REVIEWERS, CORRECT, REVIEWER_AGAIN, EDITOR)
# Their steps in the workflow have no `continue-on-error`: a step that fails ends the job, and what was found until then is
# sealed (joined.py) and shown (report.why). Only without the lead researcher's plan there is nothing to show.
NEEDED = (LEAD, *REVIEWERS, EDITOR)

_READER = ("read_request", "open", "outline", "find", "read")
TOOLS: dict[str, tuple[str, ...]] = {
    LEAD: ("read_request",),  # it sees search results and opens no page
    **dict.fromkeys(ROUNDS, _READER),
    LEAD_SECOND: ("read_draft",),
    **dict.fromkeys(REVIEWING, ("read_draft", "outline", "find", "read")),
    CORRECT: ("read_request", "read_draft", "open", "outline", "find", "read"),
    EDITOR: ("read_draft",),
    MEASURE: ("read_draft",),
}
# Characters of a draft that `read_draft` hands over at once. The client keeps an answer above 25,000 tokens from the session
# (server.MOST_AN_ANSWER); a letter that is not Latin may be a token of its own, so a piece with its marks and names stays below.
MOST_A_PIECE = 20_000
# The most a session may cost, in US dollars at list prices: the literals of the workflow's `--max-budget-usd`.
# Measured so far (runs 52379827666 and 52463320639, and the Overview of 2026-12-29): lead 0.18 to 0.23, readings 1.12 to
# 2.23, lead-second 0.25 and 0.26, the second round 0.93 to 1.05, a reviewer 0.38 to 0.39 (0.55 for reading 33 pieces, without
# an answer), correct 0.66 for 10 statements, without an answer, editor 0.65, measure 0.07.
# Without a reviewer or the editor a report is a partial one (NEEDED): their caps leave room above that.
# Since the owner's order of 2026-12-30 a reading has 2.60. The run's 20.00 hold in the worst case: 0.35 for the plan, 5 x 2.60
# for the readings, 0.30 for the lead researcher again, 1.10 for one session of the second round and 4.45 for all that
# follows the rounds are 19.20. The client stops a session a little above its cap (a reading at most 0.14, measured), and five
# readings that do so leave that one session its room. The other session of the second round and the third round start only
# when what is left of the 20.00 allows it (rounds._has_room): all caps together are more than a run may cost.
MOST_USD = {LEAD: 0.35, **dict.fromkeys(READING, 2.60), LEAD_SECOND: 0.30, **dict.fromkeys(AGAIN, 1.10), THIRD: 0.80,
            **dict.fromkeys(REVIEWERS, 0.70), CORRECT: 1.00, REVIEWER_AGAIN: 0.25, EDITOR: 1.00, MEASURE: 0.10}
MOST_USD_A_RUN = 20.00
AFTER_THE_ROUNDS_USD = sum(MOST_USD[name] for name in (*REVIEWING, CORRECT, EDITOR, MEASURE))
SONNET = (*REVIEWING, MEASURE)  # every other session runs on Opus
SEARCHES = {LEAD: 8, **dict.fromkeys(READING, 40), **dict.fromkeys(AGAIN, 30), THIRD: 15, CORRECT: 10}
TURNS = {LEAD: 40, **dict.fromkeys(READING, 150), LEAD_SECOND: 20, **dict.fromkeys(AGAIN, 90), THIRD: 50, **dict.fromkeys(REVIEWERS, 60), CORRECT: 60,
         REVIEWER_AGAIN: 30, EDITOR: 20, MEASURE: 6}
MINUTES = {LEAD: 15, **dict.fromkeys(READING, 32), LEAD_SECOND: 10, **dict.fromkeys(AGAIN, 25), THIRD: 15, **dict.fromkeys(REVIEWERS, 20), CORRECT: 20,
           REVIEWER_AGAIN: 10, EDITOR: 25, MEASURE: 5}
JOB_MINUTES = 355  # GitHub ends a job after 360: what is not sealed by then is lost
_SPARE = 10  # the set-up before the clock starts, and the code steps


def latest_start(*sessions: str) -> int:
    """The last minute of the job at which these sessions may start, so that the review and the editor still fit."""
    return JOB_MINUTES - _SPARE - sum(MINUTES[name] for name in (*sessions, *REVIEWING, CORRECT, EDITOR, MEASURE))


@dataclass(frozen=True)
class Limits:
    """What the reader gives one session."""

    characters: int
    documents: int = 25
    requests: int = 90
    bytes: int = 200_000_000
    seconds: float = 1_500  # less than the session's step has (MINUTES): a step that runs out keeps no answer


LIMITS = {**dict.fromkeys(READING, Limits(180_000)), **dict.fromkeys(AGAIN, Limits(90_000, seconds=1_100)), THIRD: Limits(90_000, seconds=600),
          CORRECT: Limits(60_000, seconds=840),
          # beside the passages it is given; it opens nothing, so its seconds are never used
          **dict.fromkeys(REVIEWERS, Limits(60_000)), REVIEWER_AGAIN: Limits(40_000)}
