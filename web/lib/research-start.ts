// Start and Delete of Research (SPEC-0025 REQ-2508, REQ-2509; ADR-0116 §8; PLAN-0016 T8): what the site's server works out
// before it starts `.github/workflows/research.yml` for one saved request, or deletes one.
// A file of its own, because the helpers of the other three buttons each fix their own workflow's name and limits, and
// none of them has units, closed hours, or a list that must be whole (lib/newsletter-generate.ts, lib/country-generate.ts,
// lib/regenerate.ts); the token's reader and the repository's name are theirs.
// The limits are those of ingest/research/prepare.py (`hold_the_limits`), which holds them again in the run and decides;
// here they are the same rules, read from GitHub's run list. One gap: GitHub lists a new run some seconds after its start;
// a second press, or a delete, in those seconds can pass here, and the job stops the second run. The token goes to api.github.com alone — a redirect is refused, not followed — and is never
// returned or logged.
import type { SupabaseClient } from "@supabase/supabase-js";
import { REPOSITORY } from "./dispatch";
import { isRecord } from "./issues";
import { tbilisiClock } from "./load-digest";

const WORKFLOW = "research.yml";
const APART_MS = 15 * 60_000;
const LOOK_BACK_MS = 3 * 24 * 60 * 60_000;
const UNITS_A_DAY = 2;
/** The owner's order of 2026-12-28 (PLAN-0016, deviations): six up to and including this day, then two again by itself. */
const UNITS_FOR_A_TIME = 6;
const LAST_DAY_OF_SIX = "2027-01-02";
const ONE_UNIT = ["research overview", "research probe", "research planted"];

// ── the saved request ──────────────────────────────────────────────────────────────────────────────────────────────
const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** Outside input: a request's id, or null. */
export const requestId = (raw: unknown): string | null => (typeof raw === "string" && ID.test(raw) ? raw : null);

/** What the browser sends: the id and nothing else. A mode sent along — `probe`, `planted`, any — is not a request. */
export function askedId(raw: unknown): string | null {
  return isRecord(raw) && Object.keys(raw).length === 1 ? requestId(raw.request) : null;
}

export type Saved = { mode: unknown; units: number; reported: boolean };

/** The saved request as the database holds it, or null when there is none. Throws when it cannot be read. */
export async function readSaved(supabase: SupabaseClient, id: string): Promise<Saved | null> {
  const table = (name: string) => supabase.schema("markets").from(name);
  const [requests, reports] = await Promise.all([
    table("research_requests").select("id, mode, standards").eq("id", id).limit(1),
    table("research_reports").select("id").eq("request_id", id).limit(1),
  ]);
  if (requests.error || reports.error) throw new Error("the saved request could not be read");
  const row = requests.data.at(0);
  if (!row) return null;
  return { mode: row.mode, units: Math.max(1, Array.isArray(row.standards) ? row.standards.length : 2), reported: reports.data.length > 0 };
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

// ── the limits ─────────────────────────────────────────────────────────────────────────────────────────────────────
type Run = { going: boolean; startedAt: number; name: string };
/** `cost` and `left` in units of the day; `refusal` says in one sentence why nothing may start now. */
export type StartState = { cost: number; left: number; limit: number; refusal: string | null };

const tbilisiDay = (at: number | Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tbilisi" }).format(at);

/** How many units a day in Tbilisi (YYYY-MM-DD) has. */
export const unitsADay = (day: string): number => (day <= LAST_DAY_OF_SIX ? UNITS_FOR_A_TIME : UNITS_A_DAY);

/** From the 2nd 14:00 to the 3rd 12:00 UTC the newsletter needs the plan's limits; a run may take six hours. */
export function isQuiet(at: Date): boolean {
  const [day, hour] = [at.getUTCDate(), at.getUTCHours()];
  return (day === 2 && hour >= 14) || (day === 3 && hour < 12);
}

/** May a report worth `cost` units start now? Every earlier start of the day counts, a probe and a failed one too. A run's
 *  name tells only its mode, so a Comparison counts as two here even when it had one standard. */
export function startState(runs: readonly Run[], cost: number, now: Date): StartState {
  const today = tbilisiDay(now);
  const limit = unitsADay(today);
  const used = runs.filter((r) => tbilisiDay(r.startedAt) === today).reduce((n, r) => n + (ONE_UNIT.includes(r.name) ? 1 : 2), 0);
  const left = Math.max(0, limit - used);
  const last = Math.max(0, ...runs.map((r) => r.startedAt));
  const more = "New ones come at midnight, Tbilisi time.";
  let refusal: string | null = null;
  if (isQuiet(now)) refusal = "Nothing starts from 18:00 on the 2nd to 16:00 on the 3rd, Tbilisi time: the monthly newsletter needs the plan then.";
  else if (runs.some((r) => r.going)) refusal = "Another Research run is going on. Start this one when it has ended.";
  else if (left === 0) refusal = `All ${limit} of today's units are used. ${more}`;
  else if (cost > left) refusal = `This report needs ${cost} units and ${left} is left today. ${more}`;
  else if (now.getTime() - last < APART_MS) {
    const next = new Date(Math.ceil((last + APART_MS) / 60_000) * 60_000).toISOString(); // a whole minute, never too early
    refusal = `The last Research run started less than 15 minutes ago. Start this one at ${tbilisiClock(next)} or later.`;
  }
  return { cost, left, limit, refusal };
}

// ── GitHub ─────────────────────────────────────────────────────────────────────────────────────────────────────────
function github(token: string, path: string, body?: unknown): Promise<Response> {
  return fetch(`https://api.github.com/repos/${REPOSITORY}/actions/workflows/${WORKFLOW}/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    redirect: "error",
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
}

/** The runs of the last three days, asked as prepare.py asks. A list that cannot be read whole throws: it is never "no
 *  runs". */
export async function listRuns(token: string, now: Date): Promise<Run[]> {
  const since = new Date(now.getTime() - LOOK_BACK_MS).toISOString().replace(/\.\d+Z$/, "Z");
  const res = await github(token, `runs?${new URLSearchParams({ event: "workflow_dispatch", per_page: "100", created: `>=${since}` })}`);
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  const whole: unknown = await res.json();
  if (!isRecord(whole) || !Array.isArray(whole.workflow_runs) || typeof whole.total_count !== "number" || whole.total_count > whole.workflow_runs.length) {
    throw new Error("the list of runs is not whole");
  }
  return whole.workflow_runs.map((r: unknown) => {
    const startedAt = isRecord(r) ? Date.parse(String(r.created_at)) : NaN;
    if (!isRecord(r) || Number.isNaN(startedAt) || typeof r.status !== "string" || typeof r.display_title !== "string") throw new Error("a run has another shape");
    return { going: r.status !== "completed", startedAt, name: r.display_title };
  });
}

/** Starts the workflow for one saved request, on the default branch. */
export async function startResearch(token: string, mode: "overview" | "comparison", request: string): Promise<boolean> {
  const res = await github(token, "dispatches", { ref: "main", inputs: { mode, request } });
  return res.status === 204 || res.status === 200;
}
