// SPEC-0008 REQ-810: the digest's Regenerate — server-only. The owner's button starts `.github/workflows/regenerate.yml`
// (the latest News and Radar, then a new digest version) through GitHub's workflow_dispatch with GITHUB_DISPATCH_TOKEN
// (ADR-0102: fine-grained, this repository only, Actions read and write; the same token starts the ticker backfill).
// The limits are read from that workflow's own run list on GitHub, so they hold however the run was started: at most
// 6 runs a Tbilisi day and 15 minutes between two. The token is sent only to api.github.com and never returned.
import { REPOSITORY } from "./dispatch";

export const REGEN_WORKFLOW = "regenerate.yml";
export const COOLDOWN_MS = 15 * 60_000;
export const DAILY_LIMIT = 6;

export type Run = { id: number; status: string; conclusion: string | null; url: string; createdAt: string };
export type Allowance = { remaining: number; nextAt: string | null; reason: "ok" | "cooldown" | "limit" | "running" };
export type RegenState = Allowance & { latest: Run | null };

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
