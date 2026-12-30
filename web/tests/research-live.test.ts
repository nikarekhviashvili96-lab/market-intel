// @vitest-environment node
// The owner's order of 2026-12-29 (PLAN-0016, deviations): the six steps of the live card held against the workflow's own
// step names, which run belongs to which request, and the usual time.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Entry } from "@/lib/research";
import { nowOf, usualMinutes } from "@/lib/research-live";
import { STAGES, stageOf, stageOfStep, type Stage } from "@/lib/research-stages";
import type { Run } from "@/lib/research-start";

describe("the six steps", () => {
  const FILE = readFileSync(path.resolve(import.meta.dirname, "../../.github/workflows/research.yml"), "utf-8");
  const NAMES = [...FILE.matchAll(/^ {6}- name: (.+)$/gm)].map((m) => m[1].trim());

  it("every step of research.yml has its place, in the order of the card; the rest is the run's own housekeeping", () => {
    const stages = NAMES.map((name) => [stageOfStep(name), name] as const);
    const order = stages.flatMap(([stage]) => (stage ? [STAGES.findIndex((s) => s.key === stage)] : []));
    expect(order, "never back to an earlier step").toEqual([...order].sort((a, b) => a - b));
    expect([...new Set(order)]).toEqual([0, 1, 2, 3, 4]);
    // a step renamed or added in the workflow lands here and turns this red: give it a place in lib/research-stages.ts
    const without = [...new Set(stages.filter(([stage]) => !stage).map(([, name]) => name))].filter((name) => !/^(Probe|Measure) — /.test(name));
    expect(without).toEqual([
      "Stop when this is a run again (a Research run is never run again)", "Stop when GitHub's debug log is on (the log is public)", "The two inputs are of the fixed forms",
      "The project's .venv from the pinned ingest/requirements.txt (no cache in this workflow)", "May this start run, and what was asked (fixed sentences only in the log)", "Hand on the sealed request",
      "Stop when GitHub's debug log is on (the log is public, and it could show what was read)", "Take the sealed request", "Open the request into the reader's folder",
      "Hand on the sealed result (the reader's folder is never uploaded)", "Remove what was read and Claude's output from the runner", "Take the sealed result, when there is one", "Remove the result from the runner",
    ]);
  });

  it("each step begins where the workflow's own part begins", () => {
    const first = (stage: Stage) => NAMES.find((name) => stageOfStep(name) === stage);
    expect((["planning", "reading", "second", "checking", "writing"] as const).map(first)).toEqual([
      "The research plan — the instructions", "Reading 1 of 5 — the instructions", "What is missing — the instructions",
      "The check by code, then the drafts for the reviewers (counts only in the log)", "What stands, for the editor (counts only in the log)",
    ]);
    expect(stageOfStep("Overview — open the result, check it whole, store the report or the reason (counts only in the log)")).toBe("writing");
  });

  const step = (name: string, status = "completed", conclusion: string | null = "success") => ({ name, status, conclusion });
  it("the furthest step that has begun; one that is skipped, still to come or unknown changes nothing", () => {
    expect(stageOf([])).toBe("planning");
    expect(stageOf([step("Set up job"), step("Hand on the sealed request", "in_progress", null)])).toBe("planning");
    const read = [step("The research plan — the session"), step("Reading 5 of 5 — the session")];
    expect(stageOf(read)).toBe("reading");
    expect(stageOf([...read, step("What is missing — the session", "queued", null)])).toBe("reading");
    expect(stageOf([...read, step("Second round 1 of 2 — the session", "completed", "skipped")])).toBe("reading");
    expect(stageOf([...read, step("A step nobody knows", "in_progress", null)])).toBe("reading");
    expect(stageOf([step("Review 1 of 3 — the session", "in_progress", null), ...read]), "whatever the order of the answer").toBe("checking");
    expect(stageOf([step("The text — the session"), step("Measure — the session", "in_progress", null)])).toBe("writing");
  });
});

const NOW = new Date("2026-12-28T12:00:00Z");
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();
const entry = (minutes: number, more: Partial<Entry> = {}): Entry => ({ request: { id: "r", createdAt: ago(minutes), country: "Meridia", topic: "Resolution" }, outcome: "none", reason: null, madeAt: null, href: null, point: null, isPartial: false, ...more });
const run = (minutes: number, going = false, name = "research overview", lasted = 40): Run => ({ id: minutes, going, startedAt: NOW.getTime() - minutes * 60_000, endedAt: NOW.getTime() - (minutes - lasted) * 60_000, name });
const kind = (e: Entry | null, runs: Run[] | null) => nowOf(e, runs, NOW).now;

describe("which run is which request's", () => {
  it("the newest overview run that started after the request, a minute between two clocks allowed", () => {
    expect(nowOf(entry(30), [run(29.9, true)], NOW)).toMatchObject({ now: { kind: "running", title: "Meridia — Resolution", since: ago(29.9) }, run: { id: 29.9 } });
    expect(nowOf(entry(30), [run(30.5, true)], NOW).run).not.toBeNull();
    expect(nowOf(entry(30), [run(90), run(29, true)], NOW).run!.id).toBe(29);
    expect(kind(entry(30), [run(32, true)]), "a run from before the request is another's").toMatchObject({ kind: "failed", reason: "The work never started." });
    expect(kind(entry(30), [run(20, true, "research probe")]), "a test run is nobody's report").toMatchObject({ kind: "failed" });
  });

  it("no run yet: going for two minutes after the press, then it never started", () => {
    expect(kind(entry(1.9), [])).toMatchObject({ kind: "running", stage: "planning", since: ago(1.9) });
    expect(kind(entry(2.1), [])).toEqual({ kind: "failed", request: "r", title: "Meridia — Resolution", reason: "The work never started." });
  });

  it("a run that ended without any row, and a request too old for the list, stopped", () => {
    expect(kind(entry(60), [run(59)])).toMatchObject({ kind: "failed", reason: "The work stopped before the report was ready." });
    expect(kind(entry(4 * 24 * 60), [])).toMatchObject({ kind: "failed", reason: "The work stopped before the report was ready." });
  });

  it("GitHub not asked or not reached: it is on its way as long as a run can last, and how far is not known", () => {
    expect(kind(entry(60), null)).toMatchObject({ kind: "running", stage: null });
    expect(kind(entry(8 * 60), null)).toMatchObject({ kind: "failed" });
  });

  it("a finished one stands on top for three hours, then only in the list; a failed one until something newer", () => {
    const done = (minutes: number) => entry(200, { outcome: "finished", madeAt: ago(minutes), href: "/regulatory/research/4" });
    expect(kind(done(170), [run(199)])).toEqual({ kind: "ready", title: "Meridia — Resolution", href: "/regulatory/research/4" });
    expect(kind(done(181), [run(199)])).toEqual({ kind: "form" });
    expect(kind(entry(9000, { outcome: "failed", reason: "Why." }), [])).toMatchObject({ kind: "failed", reason: "Why." });
    expect(kind(entry(9000, { outcome: "first-form" }), [])).toEqual({ kind: "form" });
    expect(kind(null, [])).toEqual({ kind: "form" });
  });
});

describe("the usual time", () => {
  const at = (minutes: number) => NOW.getTime() - minutes * 60_000;
  it("the middle one of the runs that stored a report, to five minutes; 45 where there is none", () => {
    expect(usualMinutes([], [])).toBe(45);
    expect(usualMinutes([run(100)], []), "a run without a report tells nothing").toBe(45);
    expect(usualMinutes([run(100)], [at(62)])).toBe(40);
    expect(usualMinutes([run(100), run(300, false, "research overview", 70), run(500, false, "research overview", 60)], [at(62), at(231), at(441)])).toBe(60);
    expect(usualMinutes([run(100, true), run(400, false, "research probe")], [at(62), at(362)]), "one still going and a test run do not count").toBe(45);
  });
});
