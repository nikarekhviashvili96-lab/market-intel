// ADR-0106: database calls per page, counted by the fake (`/__fake/counts`) while one plain request for the
// page's HTML is answered — the same count as e2e/speed.spec.ts, without its timings, so it is cheap enough to run
// every time. Each page is asked twice: the first request of the run (nothing cached) and a second one.
// With CLOSES_RPC on (the default) the three portfolio pages must read their closes through `markets.closes` and page
// through `markets.observations_latest` no more; with CLOSES_RPC=off nothing may call the function.
// The two country pages of the Economy section also have limits (SPEC-0017 AC-1709): see PAGES.
// Writes test-results/closes-calls-<on|off>.json (docs/perf/2026-12-15-closes-one-answer.md is made from two of them).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { FAKE_URL, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const ON = process.env.CLOSES_RPC !== "off";
// ADR-0104 part two (2026-12-21): the portfolio pages are kept between requests, so their second request reads
// almost nothing — how the closes are read shows on the first one (every entry is stale after the reset below).
const CACHE_ON = /^export const CACHE_ON = true;$/m.test(readFileSync(path.resolve(__dirname, "../lib/cached.ts"), "utf-8"));
const DEMO_PORTFOLIO = "00000000-0000-4000-8000-0000000000d1";

// SPEC-0017 AC-1709 / M-003: `limit` — a country page of the Economy section makes no more database reads than the
// page it replaced. The limits are the old pages' counts in this same run of pages, read by this check on 2026-12-21
// before the move (PLAN-0004 T1: US Economy 5 then 1, Georgia 16 then 1); until then they were only printed.
const PAGES: { name: string; path: string; portfolio?: true; limit?: { cold: number; warm: number } }[] = [
  { name: "Today", path: "/" },
  { name: "Overview", path: "/markets" },
  // PLAN-0014 T7: every country page makes one more read, cold and warm alike — the newest text of "What is happening",
  // which is never kept between requests (PLAN-0014 §4) — so each limit below is the old one plus one.
  { name: "US Economy", path: "/economy/united-states", limit: { cold: 6, warm: 2 } },
  { name: "Georgia", path: "/economy/georgia", limit: { cold: 17, warm: 2 } },
  // PLAN-0010 T12: the group's countries, their figures switched on below; the counts measured on 2026-12-25. The first
  // one opened also reads which countries the reader has; the others find that kept. Armenia's page came on 2026-12-26
  // with its central bank's rate (D-144): the same limits as its neighbours, not measured on the build machine.
  // PLAN-0013 T8: one more on a cold start, the country's news.
  // PLAN-0012 T5: one more on the owner's cold start — when the page of the country's policy rate last gave an accepted
  // read (`core.last_success`), kept between requests, so the warm limits stay. The rate's own rows ride in a read the
  // page made before. Not measured on the build machine (this check runs in CI): each limit is the old one plus one.
  { name: "Kazakhstan", path: "/economy/kazakhstan", limit: { cold: 17, warm: 2 } },
  { name: "Uzbekistan", path: "/economy/uzbekistan", limit: { cold: 10, warm: 2 } },
  { name: "Kyrgyzstan", path: "/economy/kyrgyzstan", limit: { cold: 10, warm: 2 } },
  { name: "Armenia", path: "/economy/armenia", limit: { cold: 10, warm: 2 } },
  { name: "Azerbaijan", path: "/economy/azerbaijan", limit: { cold: 10, warm: 2 } },
  { name: "News", path: "/news/global" },
  { name: "Radar", path: "/regulatory/radar" },
  { name: "Digest", path: "/markets/digest" },
  { name: "Company (MSFT)", path: "/company/MSFT" },
  { name: "Series (DGS10)", path: "/series/DGS10" },
  { name: "Watchlist", path: "/portfolio" },
  { name: "Portfolios", path: "/portfolio/portfolios", portfolio: true },
  { name: "Analytics", path: `/portfolio/analytics?p=${DEMO_PORTFOLIO}`, portfolio: true },
  { name: "Factsheet", path: `/portfolio/analytics/factsheet?p=${DEMO_PORTFOLIO}`, portfolio: true },
];

type Counts = { rest: number; auth: number; detail: Record<string, number> };
const sum = (detail: Record<string, number>, has: (shape: string) => boolean) =>
  Object.entries(detail).reduce((n, [shape, calls]) => (has(shape) ? n + calls : n), 0);

test.afterEach(async () => {
  await fetch(`${FAKE_URL}/__fake/economy?emerging=0`, { method: "POST" });
});

test("database calls per page: the portfolio pages read closes in one answer", async ({ page, context }) => {
  test.setTimeout(600_000);
  await fetch(`${FAKE_URL}/__fake/economy?emerging=1`, { method: "POST" });
  await fetch(`${FAKE_URL}/__fake/reset`, { method: "POST" });
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  await page.goto("about:blank"); // no prefetch of a link blurs the count
  await page.waitForTimeout(1000);

  const ask = async (path: string): Promise<Counts> => {
    await fetch(`${FAKE_URL}/__fake/counts`, { method: "POST" });
    const response = await context.request.get(path, { timeout: 120_000 });
    expect(response.status(), path).toBe(200);
    await response.body();
    return (await (await fetch(`${FAKE_URL}/__fake/counts`)).json()) as Counts;
  };

  const rows = [];
  for (const def of PAGES) {
    const first = await ask(def.path);
    const second = await ask(def.path);
    const read = CACHE_ON ? first : second; // the request that reads the closes from the database
    const closes = sum(read.detail, (s) => s.startsWith("markets.rpc/closes"));
    const pages = sum(read.detail, (s) => s.startsWith("markets.observations_latest"));
    rows.push({ page: def.name, path: def.path.replace(DEMO_PORTFOLIO, "<demo>"), first: first.rest, second: second.rest, closes, observationPages: pages, detail: second.detail });
    console.log(`${ON ? "on " : "off"} ${def.name}: ${first.rest} then ${second.rest} data calls (markets.closes ${closes}, observations_latest ${pages})`);
    if (def.limit && CACHE_ON) {
      expect(first.rest, `${def.name}: database reads on a cold start, not above the old page's — ${JSON.stringify(first.detail)}`).toBeLessThanOrEqual(def.limit.cold);
      expect(first.rest, `${def.name}: the cold request reads its data`).toBeGreaterThan(1);
      expect(second.rest, `${def.name}: database reads of a second request — ${JSON.stringify(second.detail)}`).toBeLessThanOrEqual(def.limit.warm);
    }
    if (!ON) expect(closes, `${def.name}: CLOSES_RPC is off, nothing calls the function`).toBe(0);
    else if (def.portfolio) {
      expect(closes, `${def.name}: closes come through markets.closes`).toBeGreaterThan(0);
      expect(sum(read.detail, (s) => s.startsWith("markets.observations_latest") && / \+\d+$/.test(s)), `${def.name}: no later page of observations_latest — ${JSON.stringify(read.detail)}`).toBe(0);
      expect(second.rest, `${def.name}: data calls for one request — ${JSON.stringify(second.detail)}`).toBeLessThanOrEqual(20);
    }
  }
  mkdirSync("test-results", { recursive: true });
  writeFileSync(`test-results/closes-calls-${ON ? "on" : "off"}.json`, JSON.stringify({ closesRpc: ON, at: new Date().toISOString(), rows }, null, 1));
});
