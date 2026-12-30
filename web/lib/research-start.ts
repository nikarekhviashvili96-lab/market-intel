// Start and Delete of Research (SPEC-0025 REQ-2508, REQ-2509; ADR-0116 §8; PLAN-0016 T8 and its deviations of 2026-12-29):
// what the site's server works out before one press stores a request and starts `.github/workflows/research.yml` for it, or
// before it deletes one. The limits are those of ingest/research/prepare.py (`hold_the_limits`), which holds them again in
// the run and decides; here they are the same rules, read from GitHub's run list. GitHub lists a new run some seconds after
// its start; a second press in those seconds is held by the stored rows. The token goes to api.github.com alone — a
// redirect is refused, not followed (lib/newsletter-generate.ts `github`) — and is never returned or logged.
import type { SupabaseClient } from "@supabase/supabase-js";
import { isRecord } from "./issues";
import { tbilisiClock } from "./load-digest";
import { github } from "./newsletter-generate";
import type { NewRequest } from "./research-request";
import { stageOf, type Stage } from "./research-stages";

const WORKFLOW = "research.yml";
const APART_MS = 15 * 60_000;
const LOOK_BACK_MS = 3 * 24 * 60 * 60_000;
const UNITS_A_DAY = 2;
/** The owner's order of 2026-12-28 (PLAN-0016, deviations): six up to and including this day, then two again by itself. */
const UNITS_FOR_A_TIME = 6;
const LAST_DAY_OF_SIX = "2027-01-02";
export const OVERVIEW = "research overview";
const PROBES = ["research probe", "research planted"];
/** A request stored so short a time ago counts as going, though GitHub's list does not show its run yet. */
export const PRESS_MS = 2 * 60_000;

// ── the saved request ──────────────────────────────────────────────────────────────────────────────────────────────
const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** Outside input: a body that names one saved request under `key` and holds nothing else, or null. */
export function idIn(raw: unknown, key: "request" | "again"): string | null {
  const id = isRecord(raw) && Object.keys(raw).length === 1 ? raw[key] : null;
  return typeof id === "string" && ID.test(id) ? id : null;
}

const requestsOf = (supabase: SupabaseClient) => supabase.schema("markets").from("research_requests");

/** Whether the saved request has a report, good or refused; null when there is no such request. Throws when it cannot be read. */
export async function readSaved(supabase: SupabaseClient, id: string): Promise<{ reported: boolean } | null> {
  const [requests, reports] = await Promise.all([
    requestsOf(supabase).select("id").eq("id", id).limit(1),
    supabase.schema("markets").from("research_reports").select("id").eq("request_id", id).limit(1),
  ]);
  if (requests.error || reports.error) throw new Error("the saved request could not be read");
  return requests.data.length ? { reported: reports.data.length > 0 } : null;
}

/** Deletes a request and, before it, its report: "done", "report" when only the report went, "none" when nothing did. */
export async function deleteSaved(supabase: SupabaseClient, id: string, reported: boolean): Promise<"done" | "report" | "none"> {
  // a delete that a row rule refuses gives no error and no row, so the rows are asked back
  const gone = async (name: string, column: string) => {
    try {
      const answer = await supabase.schema("markets").from(name).delete().eq(column, id).select("id");
      return !answer.error && answer.data.length > 0;
    } catch {
      return false; // caught here, so that a report already gone is still told
    }
  };
  if (reported && !(await gone("research_reports", "request_id"))) return "none";
  return (await gone("research_requests", "id")) ? "done" : reported ? "report" : "none";
}

/** Stores the request under the owner's own session and gives its id, or null when another press stored one moments before.
 *  Asked before the row is stored, so that a press that stands down leaves none, and again after it, for a press made at the
 *  same moment: then the later one takes its row away. Throws when it could not be stored. */
export async function storeOnce(supabase: SupabaseClient, owner: string, asked: NewRequest): Promise<string | null> {
  const storedSince = async (from: number) => {
    const near = await requestsOf(supabase).select("id, created_at").gte("created_at", new Date(from).toISOString());
    if (near.error) throw new Error("the requests could not be read");
    return near.data as { id: string; created_at: string }[];
  };
  if ((await storedSince(Date.now() - PRESS_MS)).length) return null;
  const stored = await requestsOf(supabase).insert({ ...asked, created_by: owner }).select("id, created_at").single();
  const row = stored.data as { id: string; created_at: string } | null;
  if (stored.error || !row || !ID.test(row.id)) throw new Error("the request could not be stored");
  const mine = Date.parse(row.created_at);
  const before = (r: { id: string; created_at: string }) => Date.parse(r.created_at) < mine || (Date.parse(r.created_at) === mine && r.id < row.id);
  // when this second look fails nothing has started: the row goes, and the press ends as one that could not be stored
  const near = await storedSince(mine - PRESS_MS).catch(() => null);
  if (near && !near.some(before)) return row.id;
  await deleteSaved(supabase, row.id, false);
  if (near) return null;
  throw new Error("the requests could not be read");
}

// ── the limits ─────────────────────────────────────────────────────────────────────────────────────────────────────
export type Run = { id: number; going: boolean; startedAt: number; endedAt: number; name: string };
/** `refusal` says in one sentence why nothing may start now and when it can; `nextAt` is that moment, when it is known. */
export type StartState = { refusal: string | null; nextAt: string | null };

export const tbilisiDay = (at: number | Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tbilisi" }).format(at);

/** How many units a day in Tbilisi (YYYY-MM-DD) has. */
export const unitsADay = (day: string): number => (day <= LAST_DAY_OF_SIX ? UNITS_FOR_A_TIME : UNITS_A_DAY);

/** From the 2nd 14:00 to the 3rd 12:00 UTC the newsletter needs the plan's limits; a run may take six hours. */
export function isQuiet(at: Date): boolean {
  const [day, hour] = [at.getUTCDate(), at.getUTCHours()];
  return (day === 2 && hour >= 14) || (day === 3 && hour < 12);
}

/** May a report start now? Every earlier start of the day counts, a probe and a failed one too; a Comparison counts as two
 *  units and an Overview as one, as in the job. */
export function startState(runs: readonly Run[], now: Date): StartState {
  const going = runs.find((r) => r.going);
  if (going) {
    const refusal = PROBES.includes(going.name)
      ? "A test run is going on. You can start when it has ended, usually within 5 minutes."
      : "Another report is being made. You can start the next one when that one has ended, usually within 45 minutes.";
    return { refusal, nextAt: null };
  }
  const today = tbilisiDay(now);
  const used = runs.filter((r) => tbilisiDay(r.startedAt) === today).reduce((n, r) => n + (r.name === OVERVIEW || PROBES.includes(r.name) ? 1 : 2), 0);
  const full = used >= unitsADay(today);
  // the first moment at which every rule lets a report start; a whole minute, never too early
  let at = Math.max(now.getTime(), ...runs.map((r) => r.startedAt + APART_MS).filter((end) => end > now.getTime()).map((end) => Math.ceil(end / 60_000) * 60_000));
  if (full) at = Math.max(at, Date.parse(`${today}T00:00:00+04:00`) + 24 * 60 * 60_000); // Tbilisi is UTC+4 all year
  const quiet = isQuiet(new Date(at));
  if (quiet) {
    const day = new Date(at);
    at = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), 3, 12);
  }
  if (at === now.getTime()) return { refusal: null, nextAt: null };
  const next = new Date(at).toISOString();
  const midnight = tbilisiClock(next) === "00:00";
  const when = quiet ? "after 16:00 on the 3rd" : midnight ? "after midnight" : `at ${tbilisiClock(next)}`;
  const why = full ? "Today's reports are used up." : quiet ? "No report starts while the monthly newsletter is being written." : "Two reports start at least 15 minutes apart.";
  return { refusal: `${why} The next can start ${when}.`, nextAt: next };
}

// ── GitHub ─────────────────────────────────────────────────────────────────────────────────────────────────────────
/** The runs of the last three days, asked as prepare.py asks. A list that cannot be read whole throws: it is never "no
 *  runs". */
export async function listRuns(token: string, now: Date): Promise<Run[]> {
  const since = new Date(now.getTime() - LOOK_BACK_MS).toISOString().replace(/\.\d+Z$/, "Z");
  const res = await github(token, `workflows/${WORKFLOW}/runs?${new URLSearchParams({ event: "workflow_dispatch", per_page: "100", created: `>=${since}` })}`);
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  const whole: unknown = await res.json();
  if (!isRecord(whole) || !Array.isArray(whole.workflow_runs) || typeof whole.total_count !== "number" || whole.total_count > whole.workflow_runs.length) {
    throw new Error("the list of runs is not whole");
  }
  return whole.workflow_runs.map((r: unknown) => {
    const startedAt = isRecord(r) ? Date.parse(String(r.created_at)) : NaN;
    if (!isRecord(r) || Number.isNaN(startedAt) || typeof r.status !== "string" || typeof r.display_title !== "string") throw new Error("a run has another shape");
    return { id: Number(r.id), going: r.status !== "completed", startedAt, endedAt: Date.parse(String(r.updated_at)), name: r.display_title };
  });
}

/** The stage of a run that is going, by the names of its own steps; null when it cannot be read now. */
export async function readStage(token: string, run: number): Promise<Stage | null> {
  try {
    const res = await github(token, `runs/${run}/jobs?per_page=100`);
    const { jobs } = (res.ok ? await res.json() : {}) as { jobs?: { steps?: { name: string; status: string; conclusion: string | null }[] }[] };
    return jobs ? stageOf(jobs.flatMap((job) => job.steps ?? [])) : null;
  } catch {
    return null;
  }
}

/** Starts the workflow for one saved request, on the default branch. False: GitHub refused. Throws when it is not known
 *  whether it started: no answer, or an error of GitHub's own. */
export async function startResearch(token: string, request: string): Promise<boolean> {
  const res = await github(token, `workflows/${WORKFLOW}/dispatches`, { ref: "main", inputs: { mode: "overview", request } });
  if (res.status >= 500) throw new Error(`GitHub answered ${res.status}`);
  return res.status === 204 || res.status === 200;
}
