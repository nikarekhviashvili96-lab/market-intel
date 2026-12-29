// What stands on top of Regulatory → Research (the owner's order of 2026-12-29, points 1, 3 and 4; PLAN-0016, deviations):
// the form, a run that is going, a report just finished, or the newest attempt that failed. All of it is worked out from
// what is stored and from GitHub's list of runs, so another tab, another device and a page opened again show the same.
//
// GitHub's list does not say which request a run is for. One run goes at a time, so the newest request without a report
// belongs to the newest overview run that started after it was stored.
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadNewest, NEVER_STARTED, requestTitle, STOPPED, type Entry } from "./research";
import type { Stage } from "./research-stages";
import { listRuns, OVERVIEW, PRESS_MS, readStage, startState, type Run, type StartState } from "./research-start";

/** GitHub's clock and the database's may differ by so much. */
const CLOCKS_MS = 60_000;
/** The run's three jobs may take 5, 355 and 10 minutes, and it may wait a little: after this nothing is on its way. */
const LONGEST_MS = 7 * 60 * 60_000;
/** The list of runs goes back three days; before that it cannot be said whether a run ever started. */
const LISTED_MS = 3 * 24 * 60 * 60_000;
/** So long a finished report stands on top, for an owner who left the page while it was made. */
const READY_MS = 3 * 60 * 60_000;
/** The first full report took 43 minutes from the press to the stored report (2026-12-29). */
const USUAL_MINUTES = 45;

export type Now =
  | { kind: "form" }
  /** `stage` null: how far it is could not be read now. */
  | { kind: "running"; title: string; since: string; stage: Stage | null }
  | { kind: "ready"; title: string; href: string }
  | { kind: "failed"; request: string; title: string; reason: string };
/** `asked` false: GitHub's list of runs was not read for this answer. */
export type ResearchState = StartState & { now: Now; usual: number; asked: boolean };

/** The newest overview run that started after the request was stored. */
const runOf = (createdAt: string, runs: readonly Run[]) =>
  runs.filter((r) => r.name === OVERVIEW && r.startedAt >= Date.parse(createdAt) - CLOCKS_MS).sort((a, b) => b.startedAt - a.startedAt).at(0);

const FINISHING = "The last run is just finishing. The next report can start in a moment.";
/** May a report start now? As startState, but a run that has already given its result and only tidies up is not called
 *  "another report". */
export function heldState(entry: Entry | null, runs: readonly Run[], now: Date): StartState {
  const held = startState(runs, now);
  const given = entry?.outcome === "finished" || entry?.outcome === "failed";
  const own = given && entry.request.createdAt ? runOf(entry.request.createdAt, runs) : undefined;
  return own?.going && runs.every((r) => r === own || !r.going) ? { ...held, refusal: FINISHING } : held;
}

/** What stands on top, and the run it is about when one is going. `runs` null: not known. */
export function nowOf(entry: Entry | null, runs: readonly Run[] | null, now: Date): { now: Now; run: Run | null } {
  const only = (what: Now) => ({ now: what, run: null });
  if (!entry || entry.outcome === "first-form") return only({ kind: "form" });
  const title = requestTitle(entry.request);
  const since = (iso: string | null) => (iso ? now.getTime() - Date.parse(iso) : Infinity);
  if (entry.outcome === "finished") return only(entry.href && since(entry.madeAt) < READY_MS ? { kind: "ready", title, href: entry.href } : { kind: "form" });
  const failed = (reason: string) => only({ kind: "failed", request: entry.request.id, title, reason });
  if (entry.outcome === "failed") return failed(entry.reason ?? STOPPED);

  const { createdAt } = entry.request;
  const age = since(createdAt);
  if (createdAt === null || age >= LISTED_MS) return failed(STOPPED);
  const going = (stage: Stage | null, startedAt = createdAt): Now => ({ kind: "running", title, since: startedAt, stage });
  if (runs === null) return age < LONGEST_MS ? only(going(null)) : failed(STOPPED);
  const run = runOf(createdAt, runs);
  if (!run) return age < PRESS_MS ? only(going("planning")) : failed(NEVER_STARTED);
  return run.going ? { now: going(null, new Date(run.startedAt).toISOString()), run } : failed(STOPPED);
}

/** The middle one of the times the listed runs took from their start to the stored report, to five minutes. */
export function usualMinutes(runs: readonly Run[], made: readonly number[]): number {
  const took = runs.flatMap((r) => {
    const stored = r.name === OVERVIEW && !r.going ? made.find((m) => m > r.startedAt && m <= r.endedAt + CLOCKS_MS) : undefined;
    return stored === undefined ? [] : [(stored - r.startedAt) / 60_000];
  });
  if (!took.length) return USUAL_MINUTES;
  return Math.max(5, Math.round(took.sort((a, b) => a - b)[Math.floor(took.length / 2)] / 5) * 5);
}

/** What the page shows before GitHub is asked: from what is stored alone. */
export const storedState = (entry: Entry | null, now: Date): ResearchState => ({ now: nowOf(entry, null, now).now, usual: USUAL_MINUTES, asked: false, refusal: null, nextAt: null });

export const NOT_SET_UP = "Start is not set up on this site.";
export const NO_LIST = "GitHub, where the reports are made, cannot be reached just now. Try again in a few minutes.";

/** Throws when what is stored cannot be read. */
export async function researchState(supabase: SupabaseClient, token: string | null, now: Date): Promise<ResearchState> {
  // the runs first: a run that has ended has stored its report before that, so the read after it finds the report
  const runs = token ? await listRuns(token, now).catch(() => null) : null;
  const { entry, made } = await loadNewest(supabase);
  if (!token || !runs) return { ...storedState(entry, now), refusal: token ? NO_LIST : NOT_SET_UP };
  const found = nowOf(entry, runs, now);
  if (found.run && found.now.kind === "running") found.now.stage = await readStage(token, found.run.id);
  return { ...heldState(entry, runs, now), now: found.now, usual: usualMinutes(runs, made), asked: true };
}
