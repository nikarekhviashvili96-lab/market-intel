// Generate of a country page's "What is happening" (SPEC-0018 REQ-1810, REQ-1812; PLAN-0014 T6; ADR-0115 decisions 4, 5):
// what the site's server works out before it starts `.github/workflows/country-analysis.yml` for one country.
// - The job's own two refusals (ingest/analysis_facts.py), so that a press that cannot give a text uses no run.
// - The limits, over all countries together, read from the workflow's own list of runs: they hold however a run was
//   started, and the Digest's runs are not in it. The job holds them again (ingest/analysis_limits.py): two presses in the
//   same second can both pass here, and the second run is then refused there.
// The token goes to api.github.com alone — a redirect is refused, not followed — and is never returned or logged.
import type { SupabaseClient } from "@supabase/supabase-js";
import { REPOSITORY } from "./dispatch";
import analysis from "./economy/analysis.json";
import { addDays } from "./newsletter-new-items";
import { runPhase, type Phase } from "./regenerate";
import { monthsBefore } from "./transforms";

const WORKFLOW = "country-analysis.yml";
const DAILY_RUNS = 10;
/** From the END of the previous run to the start of the next. */
const PAUSE_MS = 5 * 60_000;
const MAX_AGE_MONTHS = 18;

export type AnalysisCountry = keyof typeof analysis.countries;

/** Outside input: one of the fixed list, or null. */
export function analysisCountry(asked: unknown): AnalysisCountry | null {
  return typeof asked === "string" && Object.hasOwn(analysis.countries, asked) ? (asked as AnalysisCountry) : null;
}

// ── the job's two refusals ─────────────────────────────────────────────────────────────────────────────────────────
const NO_FIGURE = "None of this page's figures may be given to the AI writer, so no analysis is written.";
const TOO_OLD = "The newest key figure is older than 18 months, so no analysis is written.";

/** Why no analysis can be written for the country today, or null. Database reads only, under the reader's own rights. */
export async function refusalOf(supabase: SupabaseClient, country: AnalysisCountry, now: Date): Promise<string | null> {
  const page = analysis.countries[country];
  const today = now.toISOString().slice(0, 10);
  const year = now.getUTCFullYear();
  const [figures, forecasts]: string[][] = [page.figures, page.forecasts].map((list: { id: string }[]) => list.map((f) => f.id));

  const registry = await supabase.schema("core").from("series").select("id, source_id").in("id", [...figures, ...forecasts]);
  if (registry.error) throw new Error("the registry could not be read");
  const may = new Set((registry.data as { id: string; source_id: string }[]).filter((s) => !analysis.withheldSources.includes(s.source_id)).map((s) => s.id));

  const stored = (ids: readonly string[]) =>
    supabase.schema("markets").from("observations_latest").select("series_id").in("series_id", ids.filter((id) => may.has(id))).not("value", "is", null);
  const answers = await Promise.all([
    stored(figures).limit(1),
    stored(forecasts).gte("observation_date", `${year}-01-01`).lt("observation_date", `${year + 2}-01-01`).limit(1), // this year's and the next
    supabase.schema("markets").from("observations_latest").select("series_id").in("series_id", page.key).not("value", "is", null)
      .gte("observation_date", monthsBefore(today, MAX_AGE_MONTHS)).limit(1),
  ]);
  const [figure, forecast, freshKey] = answers.map((answer) => {
    if (answer.error) throw new Error("the figures could not be read");
    return answer.data.length > 0;
  });
  if (!figure && !forecast) return NO_FIGURE;
  return freshKey ? null : TOO_OLD;
}

// ── the limits ─────────────────────────────────────────────────────────────────────────────────────────────────────
type Run = { id: number; status: string; startedAt: string; endedAt: string };
export type AnalysisAllowance = { remaining: number; nextAt: string | null; reason: "ok" | "cooldown" | "limit" | "running" };
export type AnalysisState = AnalysisAllowance & { phase: Phase | null };

const tbilisiDay = (at: string | Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tbilisi" }).format(new Date(at));

function allowance(runs: readonly Run[], now: Date): AnalysisAllowance {
  const today = tbilisiDay(now);
  const remaining = Math.max(0, DAILY_RUNS - runs.filter((r) => tbilisiDay(r.startedAt) === today).length);
  // while one is going, nobody knows when it ends
  if (runs.some((r) => r.status !== "completed")) return { remaining, nextAt: null, reason: "running" };
  const pauseEnds = Math.max(0, ...runs.map((r) => Date.parse(r.endedAt) + PAUSE_MS));
  // Tbilisi is UTC+4 all year: its next midnight, or later when the last run ended just before it
  if (remaining === 0) return { remaining, nextAt: new Date(Math.max(pauseEnds, Date.parse(`${addDays(today, 1)}T00:00:00+04:00`))).toISOString(), reason: "limit" };
  return pauseEnds > now.getTime() ? { remaining, nextAt: new Date(pauseEnds).toISOString(), reason: "cooldown" } : { remaining, nextAt: null, reason: "ok" };
}

// ── GitHub ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const noRedirect = (url: string, init: RequestInit) => fetch(url, { ...init, redirect: "error" });

function github(token: string, path: string, body?: unknown): Promise<Response> {
  return noRedirect(`https://api.github.com/repos/${REPOSITORY}/actions/workflows/${WORKFLOW}/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
}

/** The newest runs of this workflow; a list that cannot be read whole is an error, never "no runs". */
async function listRuns(token: string): Promise<Run[]> {
  const res = await github(token, "runs?per_page=100");
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  const { workflow_runs: runs } = (await res.json()) as { workflow_runs?: unknown };
  if (!Array.isArray(runs)) throw new Error("GitHub's answer holds no list of runs");
  return (runs as Record<string, unknown>[]).map((r) => {
    const run = { id: Number(r.id), status: String(r.status ?? ""), startedAt: String(r.created_at), endedAt: String(r.updated_at) };
    if (!run.status || Number.isNaN(Date.parse(run.startedAt)) || Number.isNaN(Date.parse(run.endedAt))) throw new Error("a run without its state or times");
    return run;
  });
}

/** The steps are read by the names digest.yml gives them (lib/regenerate.ts): country-analysis.yml uses the same. */
export async function analysisState(token: string, now: Date): Promise<AnalysisState> {
  const runs = await listRuns(token);
  const going = runs.find((r) => r.status === "in_progress") ?? runs.find((r) => r.status !== "completed");
  return { ...allowance(runs, now), phase: going ? await runPhase(token, going.id, noRedirect) : null };
}

/** `mode` is always the real run: the workflow's default, `probe`, only tests what the writer can read and stores no text. */
export async function startAnalysis(token: string, country: AnalysisCountry): Promise<boolean> {
  const res = await github(token, "dispatches", { ref: "main", inputs: { country, mode: "generate" } });
  return res.status === 204 || res.status === 200;
}
