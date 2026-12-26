# Today rebuilt in the new layout (2026-12-26): one line of ten is over, measured under load

[PLAN-0008](../plans/PLAN-0008-today-home-page.md) T17, SPEC-0023 REQ-2313 / AC-2321 / M-2301 as reopened on 2026-12-26:
the owner's order of that day says "stop looking for the cause of its slow line, rebuild it in this layout and measure
speed once on the result". This is that one measurement: one session of three runs, on commit `5ad159b` of the branch
`design-new-look-2-today`, with no search for a cause afterwards.

**Lab numbers:** the production build on one Windows machine against the stand-in Supabase, not the live site. The
limits are those of [the first pull request's record](2026-12-25-today-pr1.md): the median before plus the spread
before. No limit and no test was changed.

Command, in `web/`, three times: the speed test with
`SPEED=1 SPEED_PAGES=Today SPEED_STORY=picture FAKE_LATENCY_MS=40 FAKE_YAHOO_MS=300`.

**The load, said plainly.** Another builder was running browser tests on the same machine all through the session;
the runs were started in the gaps between that builder's runs. By the rule of
[the record of 2026-12-25](2026-12-25-today-pr2.md) a run is valid when the processor is under 25 % before it and
right after it. **None of the three runs is valid by that rule.**

| Run | Time | Processor before / after | Valid by the 25 % rule |
|---|---|---|---|
| 1 | 11:41 | 11 % / 40 % | no |
| 2 | 11:42 | 15 % / 59 % | no |
| 3 | 11:42 | 74 % / 48 % | no |

| Milliseconds | Limit | Run 1 | Run 2 | Run 3 | Median | By the rule |
|---|---|---|---|---|---|---|
| Phone, first: time to first byte | 151 | 151 | 151 | 152 | 151 | no |
| Phone, first: largest paint | 1016 | 736 | 780 | 996 | 780 | no |
| Phone, warm: time to first byte | 201 | 151 | 152 | 151 | 151 | no |
| Phone, warm: largest paint | 828 | 1056 | 872 | 840 | 872 | **slower, by 44 ms** |
| Phone: response to the tap | 88 | 56 | 64 | 48 | 56 | no |
| Computer, first: time to first byte | 66 | 60 | 57 | 60 | 60 | no |
| Computer, first: largest paint | 448 | 424 | 408 | 424 | 424 | no |
| Computer, warm: time to first byte | 63 | 59 | 61 | 64 | 61 | no |
| Computer, warm: largest paint | 436 | 412 | 436 | 408 | 412 | no |
| Computer: response to the tap | 16 | 16 | 16 | 16 | 16 | no |

**Result: nine lines of ten are within their limit; the phone's warm largest paint is over by 44 ms (872 against
828).** It is the same line that was over on 2026-12-25 and 26 (then 1,140 ms, over by 312). It is reported as a miss:
by SPEC-0023 section 10a ("Measure speed once") a missed limit holds the merge until the owner accepts it in words. The
cause was not looked for, as the order says. Because no run was taken on a quiet machine, these numbers cannot say
whether the line would pass there.

Database calls for one request of Today with nothing cached, from `web/e2e/today.spec.ts`: 16 (limit 20); outside
calls 0. Nothing was measured on the live site. The three runs' own files were kept only in the builder's scratch
folder, not in the repository.
