// "Generate newsletter" (SPEC-0022; SPEC-0019 REQ-1904, REQ-1914): what the server works out for the form and what it
// does at a press. The form asks what a choice holds (the project's own database, under the owner's session); a press
// checks the choice again, stores one request row and starts `.github/workflows/newsletter.yml` with that row's id —
// no date, no tick and no other choice ever leaves the site, because the repository's run pages are public.
// The limits are read from the workflow's own list of runs, as the digest's are (lib/regenerate.ts), so they hold
// however a run was started. The token goes to api.github.com alone — a redirect is refused, not followed — and is never
// returned or logged.
import type { SupabaseClient } from "@supabase/supabase-js";
import { REPOSITORY } from "./dispatch";
import type { IssueKind } from "./issues";
import { addDays, COPY_DAYS, itemsOf, say, utcDay, type Earlier, type StoredItem } from "./newsletter-new-items";
import { earliestDay, MAX_DAYS, olderLine, pastMonths, periodWords, resolveChoice, type PastMonth } from "./newsletter-period";
import { chunked, readAllRows, type PageAnswer } from "./paged";
import { RADAR_IDS } from "./radar-institutions";

const WORKFLOW = "newsletter.yml";
const KIND: IssueKind = "regulatory";
export const PAUSE_MS = 30 * 60_000;
export const DAILY_RUNS = 3;
/** GitHub lists a run some seconds after it was started; a second press inside this time is held by the stored rows. */
const PRESS_MS = 60_000;

// ── the limits ─────────────────────────────────────────────────────────────────────────────────────────────────────
export type NewsletterRun = { id: number; status: string; conclusion: string | null; url: string; createdAt: string; scheduled: boolean };
export type Allowance = { remaining: number; nextAt: string | null; reason: "ok" | "cooldown" | "limit" | "running" };
export type GenerateState = Allowance & { latest: NewsletterRun | null; phase: Phase | null };

const tbilisiDay = (at: string | Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tbilisi" }).format(new Date(at));

/** May the owner start a run now? Every kind counts together; a scheduled run counts neither for the day's three nor
 *  for the pause, but while any run is going or waiting nothing starts. Runs newest first, as GitHub lists them. */
export function allowance(runs: readonly NewsletterRun[], now: Date): Allowance {
  const generated = runs.filter((r) => !r.scheduled);
  const today = tbilisiDay(now);
  const remaining = Math.max(0, DAILY_RUNS - generated.filter((r) => tbilisiDay(r.createdAt) === today).length);
  const pauseEnds = generated.length ? Date.parse(generated[0].createdAt) + PAUSE_MS : 0;
  const pause = pauseEnds > now.getTime() ? new Date(pauseEnds).toISOString() : null;
  if (runs.some((r) => r.status !== "completed")) return { remaining, nextAt: pause, reason: "running" };
  // Tbilisi is UTC+4 all year: its next midnight
  if (remaining === 0) return { remaining, nextAt: new Date(Date.parse(`${addDays(today, 1)}T00:00:00+04:00`)).toISOString(), reason: "limit" };
  return pause ? { remaining, nextAt: pause, reason: "cooldown" } : { remaining, nextAt: null, reason: "ok" };
}

function github(token: string, path: string, body?: unknown): Promise<Response> {
  return fetch(`https://api.github.com/repos/${REPOSITORY}/actions/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    redirect: "error",
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
}

async function listRuns(token: string): Promise<NewsletterRun[]> {
  const res = await github(token, `workflows/${WORKFLOW}/runs?per_page=30`);
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  const { workflow_runs = [] } = (await res.json()) as { workflow_runs?: Record<string, unknown>[] };
  return workflow_runs.map((r) => ({
    id: Number(r.id),
    status: String(r.status),
    conclusion: r.conclusion ? String(r.conclusion) : null,
    url: String(r.html_url),
    createdAt: String(r.created_at),
    // the run's name is made from its kind and origin (newsletter.yml `run-name`); GitHub's own schedule is a backup
    scheduled: r.event === "schedule" || /^newsletter \S+ scheduled\b/.test(String(r.display_title ?? "")),
  }));
}

// ── the steps of a run ─────────────────────────────────────────────────────────────────────────────────────────────
export type Phase = "starting" | "reading" | "writing" | "retry" | "checking";
type Step = { name: string; status: string };

/** The weekly job's steps are the writer job's with "Weekly: " before a small letter (PLAN-0011 T9), and one more: the
 *  facts-only step (T16), which reads the database and calls no writer. */
function phaseOfStep(step: string): Phase {
  const weekly = /^Weekly: (.)(.*)/.exec(step);
  const name = weekly ? weekly[1].toUpperCase() + weekly[2] : step;
  if (weekly && /^Facts only/.test(name)) return "reading";
  if (/^Reading sources/.test(name)) return "reading";
  if (/^Writing, the second attempt/.test(name)) return "retry";
  if (/^(The writer's instructions|Writing)/.test(name)) return "writing";
  if (/^(Checking|Remove the sources|Post |Complete job)/.test(name)) return "checking";
  return "starting";
}

/** The writer job's step in progress, else its last finished one. */
export function phaseOf(steps: readonly Step[]): Phase {
  const step = steps.find((s) => s.status === "in_progress") ?? steps.filter((s) => s.status === "completed").at(-1);
  return step ? phaseOfStep(step.name) : "starting";
}

async function runPhase(token: string, id: number): Promise<Phase> {
  const res = await github(token, `runs/${id}/jobs`);
  if (!res.ok) return "starting";
  const { jobs = [] } = (await res.json()) as { jobs?: { name: string; steps?: Step[] }[] };
  // one run has one writer job with steps: `write`, or `weekly` for a letter (the other one is skipped and has none)
  return phaseOf(jobs.find((j) => (j.name === "write" || j.name === "weekly") && j.steps?.length)?.steps ?? []);
}

export async function generateState(token: string, now: Date): Promise<GenerateState> {
  const runs = await listRuns(token);
  const latest = runs.at(0) ?? null;
  const going = latest !== null && latest.status !== "completed";
  return { ...allowance(runs, now), latest, phase: going ? await runPhase(token, latest.id) : null };
}

// ── what a choice holds ────────────────────────────────────────────────────────────────────────────────────────────
type Row = Record<string, unknown>;
type Query = ReturnType<ReturnType<ReturnType<SupabaseClient["schema"]>["from"]>["select"]>;

/** Every row of one table of the markets schema that `narrow` keeps, in the order it sets (lib/paged.ts). */
export function readMarkets(supabase: SupabaseClient, table: string, columns: string, narrow: (query: Query) => Query): Promise<Row[]> {
  return readAllRows<Row>((from, to, counted) => {
    const query = supabase.schema("markets").from(table).select(columns, counted ? { count: "exact" } : {}) as unknown as Query;
    return narrow(query).range(from, to) as unknown as PromiseLike<PageAnswer<Row>>;
  }, table);
}

/** The good issues of the kind — period and the moment asked for — and the items they wrote about. */
async function earlierIssues(supabase: SupabaseClient): Promise<{ issues: Earlier[]; summarised: Set<string> }> {
  const rows = await readMarkets(supabase, "issues", "id, period_start, period_end, request_id", (q) => q.eq("kind", KIND).eq("status", "ok").order("id"));
  const asked = new Map<string, string>();
  const summarised = new Set<string>();
  await Promise.all(
    chunked(rows, 100).map(async (part) => {
      const [requests, records] = await Promise.all([
        readMarkets(supabase, "issue_requests", "id, created_at", (q) => q.in("id", part.map((r) => r.request_id)).order("id")),
        readMarkets(supabase, "issue_sources", "item_link", (q) => q.in("issue_id", part.map((r) => r.id)).eq("used", true).order("issue_id").order("position")),
      ]);
      for (const r of requests) asked.set(String(r.id), String(r.created_at));
      for (const r of records) if (r.item_link) summarised.add(String(r.item_link));
    }),
  );
  const issues = rows.map((r) => ({ start: String(r.period_start), end: String(r.period_end), askedAt: asked.get(String(r.request_id)) ?? "" }));
  return { issues, summarised };
}

/** The Radar items published on or after a day. */
async function itemsSince(supabase: SupabaseClient, day: string, summarised: ReadonlySet<string>): Promise<StoredItem[]> {
  const rows = await readMarkets(supabase, "feed_items", "source_id, title, link, published_at, as_of", (q) =>
    q.eq("kind", "radar").gte("published_at", `${day}T00:00:00Z`).order("published_at").order("link"));
  return rows.map((r) => ({
    sourceId: String(r.source_id), title: String(r.title), link: String(r.link),
    publishedAt: String(r.published_at), storedAt: String(r.as_of), summarised: summarised.has(String(r.link)),
  }));
}

async function loadMonths(supabase: SupabaseClient, today: string): Promise<PastMonth[]> {
  const rows = await readMarkets(supabase, "feed_items", "source_id, published_at", (q) => q.eq("kind", "radar").order("published_at").order("link"));
  return pastMonths(rows.map((r) => ({ sourceId: String(r.source_id), publishedAt: String(r.published_at) })), today, RADAR_IDS);
}

export type Choice = Awaited<ReturnType<typeof describeChoice>>;

function describeChoice(period: { start: string; end: string }, skip: boolean, said: { count: string; refusal: string | null }, notes: string[], months: PastMonth[]) {
  return { start: period.start, end: period.end, skip, words: periodWords(period.start, period.end), count: said.count, refusal: said.refusal, notes, months };
}

/** What a choice means today, or what is wrong with it. `asked` is outside input (lib/newsletter-period.ts checks it).
 *  Database reads only. */
export async function readChoice(supabase: SupabaseClient, asked: object, now: Date): Promise<Choice | { error: string }> {
  const { choice, skip } = asked as Row;
  if (typeof skip !== "boolean") return { error: "The tick box is neither on nor off." };
  const today = utcDay(now);
  const [{ issues, summarised }, months] = await Promise.all([
    earlierIssues(supabase),
    choice === "range" ? [] : loadMonths(supabase, today), // the form opens with "since" and keeps the list it then got
  ]);
  const known = { issues, today, months };
  let first: string;
  if (choice === "since") {
    const reach = addDays(today, 1 - MAX_DAYS);
    const earliest = earliestDay(issues) ?? reach;
    first = earliest < reach ? earliest : reach;
  } else {
    const period = resolveChoice(asked, { ...known, items: [] }); // these two do not depend on the items
    if ("error" in period) return period;
    first = period.start;
  }
  const items = await itemsSince(supabase, addDays(first, -COPY_DAYS), summarised);
  const period = resolveChoice(asked, { ...known, items });
  if ("error" in period) return period;
  const said = say(itemsOf(items, issues, period, skip), skip);
  const notes = [period.noEarlierIssue ? "No earlier issue. This covers the last 30 days." : null, period.older ? olderLine(period.older) : null, said.short];
  return describeChoice(period, skip, said, notes.filter((n) => n !== null), months);
}

// ── the start ──────────────────────────────────────────────────────────────────────────────────────────────────────
/** Stores the owner's request under the owner's own session: the database's rule decides whether it may be stored.
 *  Null when another press stored one moments before — GitHub's list may not show that run yet. Asked before the row is
 *  stored, so that a press that stands down leaves no row to hold the next one, and again after it, for a press made at
 *  the same moment. Presses of both kinds hold each other: the stored rows are asked by their owner, not by their kind.
 *  A weekly request (PLAN-0011 T11) is the week's Saturday and Friday and nothing else — the tick is the regulatory
 *  kind's. The kind is the calling route's own word, never the browser's. */
export function storeRequest(supabase: SupabaseClient, owner: string, choice: Choice): Promise<string | null>;
export function storeRequest(supabase: SupabaseClient, owner: string, choice: { start: string; end: string }, kind: "weekly"): Promise<string | null>;
export async function storeRequest(supabase: SupabaseClient, owner: string, choice: { start: string; end: string; skip?: boolean }, kind: IssueKind = KIND): Promise<string | null> {
  const requests = () => supabase.schema("markets").from("issue_requests");
  const storedSince = async (from: number) => {
    const near = await requests().select("id, created_at").eq("created_by", owner).gte("created_at", new Date(from).toISOString());
    if (near.error) throw new Error("the requests could not be read");
    return near.data as { id: string; created_at: string }[];
  };
  if ((await storedSince(Date.now() - PRESS_MS)).length) return null;
  const stored = await requests()
    .insert({ kind, origin: "generated", period_start: choice.start, period_end: choice.end, ...(kind === KIND ? { skip_covered: choice.skip } : {}), created_by: owner })
    .select("id, created_at")
    .single();
  const row = stored.data as { id: string; created_at: string } | null;
  if (stored.error || !row || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(row.id)) throw new Error("the request could not be stored");
  const mine = Date.parse(row.created_at);
  const before = (r: { id: string; created_at: string }) => {
    const theirs = Date.parse(r.created_at);
    return theirs < mine || (theirs === mine && r.id < row.id);
  };
  return (await storedSince(mine - PRESS_MS)).some(before) ? null : row.id;
}

/** Starts the workflow with its four inputs: the kind, the fixed origin, an empty period and the request's id. */
export async function startNewsletter(token: string, request: string, kind: IssueKind = KIND): Promise<boolean> {
  const res = await github(token, `workflows/${WORKFLOW}/dispatches`, { ref: "main", inputs: { kind, origin: "generated", period: "", request } });
  return res.status === 204 || res.status === 200;
}
