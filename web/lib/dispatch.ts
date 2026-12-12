// Starts the ingest workflow's backfill after the owner adds a ticker (SPEC-0005 REQ-503): GitHub's workflow_dispatch
// with `backfill: true`, so the history arrives within minutes instead of with the next daily run. The run finds the
// tracked tickers still without their history itself: no ticker name is sent, because the repository and its Actions
// logs are public (REQ-508). Server-only. The token (GITHUB_DISPATCH_TOKEN: fine-grained, Actions read and write, this
// repository only) is read here and sent only to api.github.com; it is never logged or returned.

export const REPOSITORY = "nikarekhviashvili96-lab/market-intel";
export const WORKFLOW = "ingest.yml";

export type Backfill = "started" | "no-token" | "failed";
type FetchLike = (url: string, init: RequestInit) => Promise<{ status: number }>;

export async function startBackfill(fetchFn: FetchLike = fetch): Promise<Backfill> {
  const token = process.env.GITHUB_DISPATCH_TOKEN?.trim();
  if (!token) return "no-token";
  try {
    const res = await fetchFn(`https://api.github.com/repos/${REPOSITORY}/actions/workflows/${WORKFLOW}/dispatches`, {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ref: "main", inputs: { backfill: "true" } }),
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    return res.status === 200 || res.status === 204 ? "started" : "failed";
  } catch {
    return "failed";
  }
}

/** What the page says after a ticker was saved. */
export function backfillMessage(ticker: string, outcome: Backfill): string {
  if (outcome === "started") return `Added ${ticker}. Loading its prices — usually 2–5 minutes.`;
  if (outcome === "no-token") return `Added ${ticker}. Its prices arrive with the next daily update (22:30 UTC, 02:30 Tbilisi).`;
  return `Added ${ticker}, but the price download could not be started; prices arrive with the next daily update (22:30 UTC, 02:30 Tbilisi).`;
}
