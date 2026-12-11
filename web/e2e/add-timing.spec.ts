// How long adding a ticker takes, measured in the browser (owner, 2026-12-11): from the Add click to the row showing
// its price, its USD value and its 1-year line, for a new USD ticker, a ticker in a currency with no stored rate yet
// and a second ticker in a currency already loaded. Runs only with TIMING=1, against the production build, the fake
// Supabase (FAKE_LATENCY_MS per call) and its Yahoo/NBG stand-ins (FAKE_YAHOO_MS, FAKE_NBG_MS per call). Writes
// test-results/add-timing-<TIMING_LABEL>.json. A stage not reached within 15 s is recorded as null.
import { writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { FAKE_URL, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const LABEL = process.env.TIMING_LABEL ?? "run";
const CASES = [
  ["AAPL", "new ticker, USD"],
  ["SAP.DE", "new ticker, a currency with no stored rate (EUR)"],
  ["BARC.L", "new ticker, a currency already loaded (GBP)"],
] as const;

test.skip(!process.env.TIMING, "timing runs only with TIMING=1");

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

/** Watches the table from the click on: the first moment the row has a price, a USD value and a line of ≥ 200 points. */
async function addAndTime(page: Page, symbol: string) {
  await page.evaluate((sym) => {
    const w = window as unknown as { __t: Record<string, number | null>; __obs?: MutationObserver };
    w.__obs?.disconnect();
    w.__t = { start: null, price: null, usd: null, chart: null };
    const check = () => {
      const row = [...document.querySelectorAll('[data-testid="watchlist"] tbody tr')].find((tr) => tr.querySelector("th")?.textContent?.includes(sym));
      if (!row || w.__t.start === null) return;
      const now = performance.now() - w.__t.start;
      if (w.__t.price === null && row.querySelector('[data-testid="local-price"]')) w.__t.price = now;
      if (w.__t.usd === null && /\$/.test(row.querySelector('[data-testid="usd-value"]')?.textContent ?? "")) w.__t.usd = now;
      const n = Number(row.querySelector("svg[data-points]")?.getAttribute("data-points") ?? 0);
      if (w.__t.chart === null && n >= 200) w.__t.chart = now;
    };
    w.__obs = new MutationObserver(check);
    w.__obs.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
    document.addEventListener("click", (e) => {
      if ((e.target as HTMLElement).closest("button")?.textContent?.trim() === "Add") w.__t.start = performance.now();
    }, { capture: true, once: true });
  }, symbol);
  await page.locator("#watch-ticker").fill(symbol);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page
    .waitForFunction(() => {
      const t = (window as unknown as { __t: Record<string, number | null> }).__t;
      return t.price !== null && t.usd !== null && t.chart !== null;
    }, undefined, { timeout: 15_000 })
    .catch(() => undefined);
  return page.evaluate(() => {
    const t = (window as unknown as { __t: Record<string, number | null> }).__t;
    const r = (v: number | null) => (v === null ? null : Math.round(v));
    return { priceMs: r(t.price), usdMs: r(t.usd), chartMs: r(t.chart) };
  });
}

test("time from Add to a full row", async ({ page, request }) => {
  test.setTimeout(180_000);
  await request.post(`${FAKE_URL}/__fake/reset`);
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page);
  await page.goto("/portfolio");
  await expect(page.getByTestId("watchlist")).toBeVisible({ timeout: 20_000 });
  const out: Record<string, unknown>[] = [];
  for (const [symbol, what] of CASES) {
    out.push({ symbol, what, ...(await addAndTime(page, symbol)) });
  }
  await request.post(`${FAKE_URL}/__fake/reset`);
  writeFileSync(`test-results/add-timing-${LABEL}.json`, JSON.stringify(out, null, 1));
  console.log(JSON.stringify(out, null, 1));
});
