// SPEC-0008 REQ-810: the digest's Regenerate — server-only. The owner's button starts `.github/workflows/regenerate.yml`
// (the latest News and Radar, then that day's digest again, in place) through GitHub's workflow_dispatch with GITHUB_DISPATCH_TOKEN
// (ADR-0102: fine-grained, this repository only, Actions read and write; the same token starts the ticker backfill).
// The limits are read from that workflow's own run list on GitHub, so they hold however the run was started: at most
// 6 runs a Tbilisi day and 15 minutes between two. The token is sent only to api.github.com and never returned.
import { REPOSITORY } from "./dispatch";

export const REGEN_WORKFLOW = "regenerate.yml";
export const COOLDOWN_MS = 15 * 60_000;
export const DAILY_LIMIT = 6;

export type Run = { id: number; status: string; conclusion: string | null; url: string; createdAt: string };
export type Allowance = { remaining: number; nextAt: string | null; reason: "ok" | "cooldown" | "limit" | "running" };
export type RegenState = Allowance & { latest: Run | null; phase?: Phase | null };

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

function tbilisiDay(iso: string | Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tbilisi" }).format(new Date(iso));
}

/** May the owner start another run now? Runs newest first, as GitHub lists them. */
export function allowance(runs: Run[], now: Date): Allowance {
  const today = runs.filter((r) => tbilisiDay(r.createdAt) === tbilisiDay(now));
  const remaining = Math.max(0, DAILY_LIMIT - today.length);
  const latest = runs[0];
  if (latest && latest.status !== "completed") return { remaining, nextAt: null, reason: "running" };
  if (remaining === 0) return { remaining, nextAt: null, reason: "limit" };
  if (latest) {
    const next = new Date(latest.createdAt).getTime() + COOLDOWN_MS;
    if (next > now.getTime()) return { remaining, nextAt: new Date(next).toISOString(), reason: "cooldown" };
  }
  return { remaining, nextAt: null, reason: "ok" };
}

function headers(token: string): HeadersInit {
  return {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "X-GitHub-Api-Version": "2022-11-28",
    "Content-Type": "application/json",
  };
}

export function dispatchToken(): string | null {
  return process.env.GITHUB_DISPATCH_TOKEN?.trim() || null;
}

/** The workflow's recent runs, newest first. */
export async function listRuns(token: string, fetchFn: FetchLike = fetch): Promise<Run[]> {
  const res = await fetchFn(`https://api.github.com/repos/${REPOSITORY}/actions/workflows/${REGEN_WORKFLOW}/runs?per_page=20`, {
    headers: headers(token),
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  const body = (await res.json()) as { workflow_runs?: Record<string, unknown>[] };
  return (body.workflow_runs ?? []).map((r) => ({
    id: Number(r.id),
    status: String(r.status),
    conclusion: r.conclusion === null || r.conclusion === undefined ? null : String(r.conclusion),
    url: String(r.html_url),
    createdAt: String(r.created_at),
  }));
}

export async function startRegenerate(token: string, fetchFn: FetchLike = fetch): Promise<boolean> {
  const res = await fetchFn(`https://api.github.com/repos/${REPOSITORY}/actions/workflows/${REGEN_WORKFLOW}/dispatches`, {
    method: "POST",
    headers: headers(token),
    body: JSON.stringify({ ref: "main" }),
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  return res.status === 204 || res.status === 200;
}

// SPEC-0008 REQ-813: the run's step as it happens — Fetching news → Writing → Checking → Done — read from the run's
// job steps (GitHub names them after digest.yml's step names).
export type Phase = "starting" | "news" | "writing" | "retry" | "checking" | "done";
export const PHASES: { key: Exclude<Phase, "retry">; label: string }[] = [
  { key: "news", label: "Fetching news" },
  { key: "writing", label: "Writing" },
  { key: "checking", label: "Checking" },
  { key: "done", label: "Done" },
];
type Step = { name: string; status: string };

function phaseOfStep(name: string): Phase {
  if (/^News and the Radar/.test(name)) return "news";
  if (/^Claude.s second attempt/.test(name)) return "retry";
  if (/^(Facts from|The writer|Claude writes)/.test(name)) return "writing";
  if (/^(Check the first|Guard every|Remove the facts|Post |Complete job)/.test(name)) return "checking";
  return "starting";
}

/** The phase of a running job: its step in progress, else the last finished one. */
export function phaseOf(steps: Step[]): Phase {
  const going = steps.find((s) => s.status === "in_progress");
  if (going) return phaseOfStep(going.name);
  const finished = steps.filter((s) => s.status === "completed");
  return finished.length ? phaseOfStep(finished[finished.length - 1].name) : "starting";
}

export async function runPhase(token: string, runId: number, fetchFn: FetchLike = fetch): Promise<Phase> {
  const res = await fetchFn(`https://api.github.com/repos/${REPOSITORY}/actions/runs/${runId}/jobs`, {
    headers: headers(token),
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (!res.ok) return "starting";
  const body = (await res.json()) as { jobs?: { status: string; steps?: Step[] }[] };
  const job = (body.jobs ?? []).find((j) => j.status === "in_progress") ?? body.jobs?.[0];
  return job ? phaseOf(job.steps ?? []) : "starting";
}
