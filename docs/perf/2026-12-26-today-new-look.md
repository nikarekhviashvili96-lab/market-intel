# Today rebuilt in the new layout (2026-12-26): all ten lines are within their limits

[PLAN-0008](../plans/PLAN-0008-today-home-page.md) T17, SPEC-0023 REQ-2313 / AC-2321 / M-2301 as reopened on 2026-12-26:
the owner's order of that day says "stop looking for the cause of its slow line, rebuild it in this layout and measure
speed once on the result". This is that one measurement: one session of three runs, on commit `2bad2c1` of the branch
`design-new-look-2` (the joined branch of pull request #254, after Today's fix round), with no search for a cause
afterwards.

**The first session is void.** A session of three runs was taken at 11:41 on commit `5ad159b`, while another builder
was running browser tests on the same machine: none of its runs was valid by the 25 % rule, and it was taken before the
fix round. Its numbers are replaced by the ones below and count for nothing.

**Lab numbers:** the production build on one Windows machine against the stand-in Supabase, not the live site. The
limits are those of [the first pull request's record](2026-12-25-today-pr1.md): the median before plus the spread
before. No limit and no test was changed.

Command, in `web/`, three times: the speed test with
`SPEED=1 SPEED_PAGES=Today SPEED_STORY=picture FAKE_LATENCY_MS=40 FAKE_YAHOO_MS=300`.

**The load, said plainly.** No other builder was running. By the rule of
[the record of 2026-12-25](2026-12-25-today-pr2.md) a run is valid when the processor is under 25 % before it and
right after it. Runs 1 and 3 are valid; run 2 is not (32 % right after it). The medians are of all three runs of the
session, as measured.

| Run | Time | Processor before / after | Valid by the 25 % rule |
|---|---|---|---|
| 1 | 13:09 | 20 % / 19 % | **yes** |
| 2 | 13:10 | 21 % / 32 % | no |
| 3 | 13:11 | 18 % / 0 % | **yes** |

| Milliseconds | Limit | Run 1 | Run 2 | Run 3 | Median | Over the limit |
|---|---|---|---|---|---|---|
| Phone, first: time to first byte | 151 | 151 | 151 | 151 | 151 | no |
| Phone, first: largest paint | 1016 | 652 | 724 | 656 | 656 | no |
| Phone, warm: time to first byte | 201 | 151 | 152 | 190 | 152 | no |
| Phone, warm: largest paint | 828 | 664 | 972 | 688 | 688 | no |
| Phone: response to the tap | 88 | 48 | 32 | 32 | 32 | no |
| Computer, first: time to first byte | 66 | 56 | 61 | 56 | 56 | no |
| Computer, first: largest paint | 448 | 408 | 412 | 420 | 412 | no |
| Computer, warm: time to first byte | 63 | 59 | 47 | 62 | 59 | no |
| Computer, warm: largest paint | 436 | 408 | 392 | 404 | 404 | no |
| Computer: response to the tap | 16 | 16 | 16 | 16 | 16 | no |

**Result: all ten medians are within their limits.** Two are exactly at the limit (the phone's first byte, 151 against
151; the computer's response to the tap, 16 against 16). The phone's warm largest paint, the line that was over on
2026-12-25 and 26 (then 1,140 ms), has a median of 688 ms against 828. One single value is over its line's limit: run 2,
the run that is not valid by the 25 % rule, measured 972 ms there (over by 144); the two valid runs measured 664 and
688. The cause of the earlier slowness was not looked for, as the order says; between the two sessions the fix round
changed two things that bear on speed: the main story's headline and text no longer wait for the read that only the
picture needs, and the picture is asked for with high priority.

Database calls for one request of Today with nothing cached were counted by `web/e2e/today.spec.ts` in the whole
browser run before this session (it passed: at most 20, outside calls 0); the exact count of that run was not written
down here. Nothing was measured on the live site. The three runs' own files were kept only in the builder's scratch
folder, not in the repository.
