// Night N2 (2026-12-15): the Analytics tabs switch in the browser. Overview, Risk, Scenarios and Planning come with the
// page and a click on one asks the server for nothing; Performance and Exposures load their own block on first open
// (one request) and keep it. The address, Back, a copied address and a refresh keep working; every tab's text after an
// in-browser switch equals the text of the same tab opened by its address.
// The measurement at the end runs only when asked (N2_PHASE=before|after): it writes the click-to-content table and
// each tab's text to web/.tmp/night/n2/ — docs/perf/2026-12-15-analytics-tabs.md is made from it.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page, type Request } from "@playwright/test";
import { FAKE_URL, ONE_LOT_PORTFOLIO, SELL_PORTFOLIO, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const DEMO = "00000000-0000-4000-8000-0000000000d1";
const ANALYTICS = `/portfolio/analytics?p=${DEMO}`;
const OUT = path.resolve(__dirname, "../.tmp/night/n2");

/** [the tab's key, its label, the card that only this tab shows] */
const TABS = [
  ["overview", "Overview", "Risk"],
  ["performance", "Performance", "Performance"],
  ["risk", "Risk", "Risk decomposition"],
  ["exposures", "Exposures", "Concentration"],
  ["scenarios", "Scenarios", "Stress tests"],
  ["planning", "Planning", "Monte Carlo"],
] as const;
type Key = (typeof TABS)[number][0];
const IN_BROWSER: Key[] = ["overview", "risk", "scenarios", "planning"];
const tabOf = (key: Key) => TABS.find((t) => t[0] === key)!;
const hrefOf = (key: Key) => (key === "overview" ? ANALYTICS : `${ANALYTICS}&tab=${key}`);
/** The address a click on the tab writes: the tab row's links always name the window (analyticsHref), as before. */
const clickedSearch = (key: Key) => `?p=${DEMO}&w=3Y${key === "overview" ? "" : `&tab=${key}`}`;
const card = (page: Page, key: Key) => page.locator(`main section[aria-label="${tabOf(key)[2]}"]`).first();
const tabLink = (page: Page, key: Key) => page.locator('nav[aria-label="Analytics view"] a', { hasText: new RegExp(`^${tabOf(key)[1]}$`) });

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

/** Requests to the site itself that are not its static files: what "asking the server" means here. */
function serverRequests(page: Page) {
  const seen: string[] = [];
  const on = (r: Request) => {
    const u = new URL(r.url());
    if (u.origin !== new URL(page.url()).origin) return;
    if (u.pathname.startsWith("/_next/static/") || /\.(png|svg|ico|woff2?|css|js)$/.test(u.pathname)) return;
    // not the tab's doing: Next.js fetching another page ahead because its link (the header's) scrolled into view
    if (u.pathname !== "/portfolio/analytics" && r.headers()["next-router-prefetch"]) return;
    seen.push(`${r.method()} ${u.pathname}${u.search}`);
  };
  page.on("request", on);
  return { seen, reset: () => seen.splice(0), stop: () => page.off("request", on) };
}

async function open(page: Page, key: Key) {
  await page.goto(hrefOf(key));
  await expect(card(page, key)).toBeVisible({ timeout: 30_000 });
  await page.waitForLoadState("networkidle");
}

async function click(page: Page, key: Key) {
  const link = tabLink(page, key);
  await link.evaluate((el) => el.scrollIntoView({ block: "center", inline: "center" }));
  await link.click();
  await expect(card(page, key)).toBeVisible({ timeout: 30_000 });
}

/** The page's text, one space between words: every figure, caption and table cell of the open tab. */
const textOf = async (page: Page) => {
  await page.waitForLoadState("networkidle");
  await expect(page.locator("main [data-skeleton]")).toHaveCount(0);
  // without the tab row's scroll arrows (‹ ›): they show where the row is scrolled to, not what the tab says
  return page.locator("main").evaluate((el) => (el.textContent ?? "").replace(/[‹›]/g, "").replace(/\s+/g, " ").trim());
};

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

const PHASE = process.env.N2_PHASE;

for (const width of [375, 1440]) {
  test(`measure: click-to-content of every tab at ${width} px (N2_PHASE)`, async ({ browser }) => {
    test.skip(!PHASE, "a measurement, run on request: N2_PHASE=before|after");
    test.setTimeout(600_000);
    mkdirSync(OUT, { recursive: true });
    const context = await browser.newContext({ viewport: { width, height: 900 }, isMobile: width === 375, hasTouch: width === 375 });
    const page = await context.newPage();
    await logIn(page);

    // each tab opened by its address: its text, and how long the address takes to show the tab
    const texts: Record<string, string> = {};
    const load: Record<string, number[]> = {};
    for (const [key] of TABS) {
      load[key] = [];
      for (let i = 0; i < 5; i++) {
        const t0 = Date.now();
        await page.goto(hrefOf(key));
        await expect(card(page, key)).toBeVisible({ timeout: 30_000 });
        load[key].push(Date.now() - t0);
      }
      texts[key] = await textOf(page);
    }
    writeFileSync(path.join(OUT, `texts-${PHASE}-${width}.json`), JSON.stringify(texts, null, 1));

    // clicks: five rounds over the six tabs in one page view
    await open(page, "overview");
    const watch = serverRequests(page);
    const order: Key[] = ["performance", "risk", "exposures", "scenarios", "planning", "overview"];
    const ms: Record<string, number[]> = {};
    const requests: Record<string, number[]> = {};
    for (let round = 0; round < 5; round++) {
      for (const key of order) {
        await page.waitForLoadState("networkidle");
        watch.reset();
        const link = tabLink(page, key);
        await link.evaluate((el) => el.scrollIntoView({ block: "center", inline: "center" }));
        const t0 = Date.now();
        await link.click();
        await expect(card(page, key)).toBeVisible({ timeout: 30_000 });
        (ms[key] ??= []).push(Date.now() - t0);
        await page.waitForLoadState("networkidle");
        (requests[key] ??= []).push(watch.seen.length);
        if (watch.seen.length > 1) console.log(`${key}, round ${round}: ${watch.seen.join(" | ")}`);
      }
    }
    watch.stop();
    const table = TABS.map(([key]) => ({
      tab: key,
      clickMsMedian: median(ms[key]),
      clickMsFirst: ms[key][0],
      clickMsAll: ms[key],
      requestsPerClick: requests[key],
      addressMsMedian: median(load[key]),
    }));
    writeFileSync(path.join(OUT, `measure-${PHASE}-${width}.json`), JSON.stringify(table, null, 1));
    console.log(`N2 ${PHASE} ${width}px\n` + table.map((r) => `${r.tab}: click ${r.clickMsMedian} ms (first ${r.clickMsFirst}), requests ${r.requestsPerClick.join(",")}, by address ${r.addressMsMedian} ms`).join("\n"));
    await context.close();
  });
}

/** Counts, from now on, how often the header's mark was switched to "thinking". */
const watchMark = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __thinking: number };
    w.__thinking = 0;
    new MutationObserver((changes) => {
      for (const c of changes) if (c.target instanceof Element && c.target.classList.contains("is-thinking") && !(c.oldValue ?? "").includes("is-thinking")) w.__thinking++;
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["class"], attributeOldValue: true });
  });
const markRuns = (page: Page) => page.evaluate(() => (window as unknown as { __thinking: number }).__thinking);

/** Marks the picker, the top figures and the tab row, to see later that they are the same elements (never taken away). */
const FRAME = ["main select >> nth=0", '[data-testid="kpi-strip"]', 'nav[aria-label="Analytics view"]'];
const stamp = async (page: Page) => {
  for (const s of FRAME) await page.locator(s).first().evaluate((el) => ((el as unknown as { __n2: boolean }).__n2 = true));
};
const stamped = async (page: Page) => Promise.all(FRAME.map((s) => page.locator(s).first().evaluate((el) => (el as unknown as { __n2?: boolean }).__n2 === true)));

for (const width of [375, 1440]) {
  test(`tabs switch in the browser at ${width} px: no request for four of them, one for Performance and Exposures, the same text as by address`, async ({ browser }) => {
    test.setTimeout(180_000);
    const context = await browser.newContext({ viewport: { width, height: 900 }, isMobile: width === 375, hasTouch: width === 375 });
    const page = await context.newPage();
    await logIn(page);
    await open(page, "overview");
    await stamp(page);
    await watchMark(page);
    const watch = serverRequests(page);
    const switched: Partial<Record<Key, string>> = {};

    // the four tabs that came with the page
    for (const key of ["risk", "scenarios", "planning", "overview"] as const) {
      watch.reset();
      await click(page, key);
      await expect(tabLink(page, key)).toHaveAttribute("aria-current", "page");
      expect(new URL(page.url()).search, `${key}: the address`).toBe(clickedSearch(key));
      switched[key] = await textOf(page);
      expect(watch.seen, `${key}: the server was not asked`).toEqual([]);
    }
    expect(await markRuns(page), "the header's mark did not run for a tab that was already in the browser").toBe(0);

    // Performance and Exposures: one request the first time — held back here, to see the page while it waits
    for (const key of ["performance", "exposures"] as const) {
      let release = () => {};
      const held = new Promise<void>((r) => (release = r));
      await page.route("**/portfolio/analytics**", async (route) => {
        if (route.request().method() === "POST") await held;
        await route.continue();
      });
      watch.reset();
      const link = tabLink(page, key);
      await link.evaluate((el) => el.scrollIntoView({ block: "center", inline: "center" }));
      await link.click();
      await expect(page.locator("main [data-skeleton]"), `${key}: a skeleton in the tab's area`).toHaveCount(1);
      await expect(tabLink(page, key)).toHaveAttribute("aria-current", "page");
      await expect(page.getByTestId("kpi-strip")).toBeVisible();
      await expect(page.locator(".is-thinking").first(), `${key}: the header's mark runs while the block loads`).toBeVisible();
      expect(await stamped(page), `${key}: the picker, the top figures and the tab row stayed while it loaded`).toEqual([true, true, true]);
      release();
      await expect(card(page, key)).toBeVisible({ timeout: 30_000 });
      await page.unroute("**/portfolio/analytics**");
      switched[key] = await textOf(page);
      expect(watch.seen, `${key}: one request on the first open`).toEqual([`POST /portfolio/analytics${clickedSearch(key)}`]);
      await expect(page.locator(".is-thinking")).toHaveCount(0);
    }
    // … and none later
    for (const key of ["risk", "performance", "overview", "exposures"] as const) {
      watch.reset();
      await click(page, key);
      await page.waitForLoadState("networkidle");
      expect(watch.seen, `${key}: nothing asked on a later open`).toEqual([]);
    }
    expect(await stamped(page), "the picker, the top figures and the tab row were never taken away").toEqual([true, true, true]);
    watch.stop();

    // the same tab opened by its address (a copied link, in a new tab): the same text, character for character
    const direct = await context.newPage();
    for (const [key] of TABS) {
      await open(direct, key);
      await expect(tabLink(direct, key)).toHaveAttribute("aria-current", "page");
      expect(switched[key], `${key}: switched in the browser vs opened by its address`).toBe(await textOf(direct));
    }
    await context.close();
  });
}

test("tabs keep the address: Back and Forward, a refresh, and the window switch keeps the open tab", async ({ page }) => {
  test.setTimeout(120_000);
  await logIn(page);
  await open(page, "overview");
  await click(page, "risk");
  await click(page, "performance");
  await click(page, "planning");
  await expect(page).toHaveURL(/&tab=planning$/);

  await page.goBack();
  await expect(card(page, "performance")).toBeVisible();
  await expect(page).toHaveURL(/&tab=performance$/);
  await expect(tabLink(page, "performance")).toHaveAttribute("aria-current", "page");
  await page.goBack();
  await expect(card(page, "risk")).toBeVisible();
  await expect(page).toHaveURL(/&tab=risk$/);
  await page.goBack();
  await expect(card(page, "overview")).toBeVisible();
  expect(new URL(page.url()).search).toBe(`?p=${DEMO}`);
  await expect(tabLink(page, "overview")).toHaveAttribute("aria-current", "page");
  await page.goForward();
  await expect(card(page, "risk")).toBeVisible();
  await expect(tabLink(page, "risk")).toHaveAttribute("aria-current", "page");

  // a refresh stays on the tab
  await page.goForward();
  await expect(card(page, "performance")).toBeVisible();
  await page.reload();
  await expect(card(page, "performance")).toBeVisible({ timeout: 30_000 });
  await expect(tabLink(page, "performance")).toHaveAttribute("aria-current", "page");
  await page.goBack();
  await expect(card(page, "risk")).toBeVisible({ timeout: 30_000 });
});

// Found on the night of 2026-12-15: after a refresh and then Back, the next click on a tab switched nothing, because the
// router's copy of the address had fallen behind the address bar. The open tab is now read from the address bar
// itself (open-tab.ts).
test("after a refresh and Back, a tab click still switches; the window switch keeps the open tab", async ({ page }) => {
  test.setTimeout(120_000);
  await logIn(page);
  await open(page, "overview");
  await click(page, "risk");
  await click(page, "performance");
  await page.reload();
  await expect(card(page, "performance")).toBeVisible({ timeout: 30_000 });
  await page.goBack();
  await expect(card(page, "risk")).toBeVisible({ timeout: 30_000 });
  await page.waitForLoadState("networkidle"); // Back after a refresh reads the page again: let it arrive

  // the window switch carries the tab that is open now, not the one the page was loaded on
  await click(page, "scenarios");
  await expect(page.locator('nav[aria-label="Window"] a', { hasText: "1Y" })).toHaveAttribute("href", /w=1Y&tab=scenarios$/);
  await page.locator('nav[aria-label="Window"] a', { hasText: "1Y" }).click();
  await expect(page).toHaveURL(/w=1Y&tab=scenarios$/, { timeout: 30_000 });
  await expect(card(page, "scenarios")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('nav[aria-label="Window"] [aria-current]')).toHaveText("1Y");
});

// ---------------------------------------------------------------- SPEC-0015 (PLAN-0003 T23): Analytics reads the book with sales
const performanceOf = (id: string) => `/portfolio/analytics?p=${id}&tab=performance`;
const SHOTS = ".tmp/night2/p2c/c5";

async function openPerformance(page: Page, id: string) {
  await page.goto(performanceOf(id));
  await expect(page.getByTestId("performance")).toBeVisible({ timeout: 30_000 });
}
const inception = (page: Page) => page.getByTestId("performance-row").filter({ hasText: "Since inception" });
/** "+29.41 % Total return…" and "29.41%" → 29.41 */
const percentOf = (text: string) => Number(text.replace("−", "-").replace(/[+\s]/g, "").match(/-?\d+\.\d+(?=%)/)?.[0]);

test.describe("Analytics after SPEC-0015", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test.afterEach(async ({ request }) => {
    await request.post(`${FAKE_URL}/__fake/reset`);
  });

  test("the single lot: the TWR since inception equals the lot's return on the Portfolios tab", async ({ page }) => {
    test.setTimeout(120_000);
    await logIn(page);
    // Portfolios: the dividend case's one lot — 10 at 100, adjusted entry 85, latest close 110
    await page.goto(`/portfolio/portfolios?p=${ONE_LOT_PORTFOLIO}&period=10Y`);
    const label = page.getByTestId("holdings").locator('tbody tr[data-symbol="ZDIV"]').getByTestId("holding-return-label");
    await expect(label).toHaveText("+29.41 % Total return, dividends reinvested", { timeout: 20_000 });
    const onPortfolios = percentOf(await label.innerText());
    // the Performance chart draws the same book: over a period that reaches back to the first day its line ends there too
    await expect(page.locator('[data-testid="performance"]')).toContainText("Portfolio over the period: +29.41%");

    await openPerformance(page, ONE_LOT_PORTFOLIO);
    const row = inception(page);
    const twr = percentOf(await row.locator("td").first().innerText());
    expect(twr).toBe(29.41);
    expect(twr).toBe(onPortfolios);
    // the money is what was paid, the adjustment its own line (AC-1517): never the adjusted cost of 850
    await expect(row.getByTestId("performance-start")).toHaveText("$1,000.00");
    await expect(row.getByTestId("performance-price-gain")).toHaveText("+$100.00");
    await expect(row.getByTestId("performance-adjustments")).toHaveText("+$150.00");
    await expect(row.getByTestId("performance-total-gain")).toHaveText("+$250.00");
    await expect(row).not.toContainText("850");
    await expect(page.getByTestId("basis-unavailable")).toHaveCount(0);
    await expect(page.getByTestId("sale-pending")).toHaveCount(0);
  });

  test("the labels and the notes: money taken out, dividends reinvested, adjusted basis unavailable, sale pending", async ({ page }) => {
    test.setTimeout(180_000);
    await logIn(page);
    await openPerformance(page, SELL_PORTFOLIO);
    const table = page.getByTestId("performance");
    // every return column says what it is; the old note is gone
    await expect(table.locator("thead th").filter({ hasText: "dividends reinvested" })).toHaveCount(3);
    await expect(table).toContainText("total return, dividends reinvested");
    await expect(table).not.toContainText("Withdrawals are 0");
    await expect(table.locator("thead")).toContainText("Dividends and adjustments (approx.)");
    await expect(table).toContainText("not the cash dividends you received");
    // the main example's sale: 4 at 112 = 448 taken out; ZDIV 1 000 on the first day; ZSPL 2 000 and ZMAIN 1 000 after it
    const row = inception(page);
    await expect(row.getByTestId("performance-start")).toHaveText("$1,000.00");
    await expect(row.getByTestId("performance-put-in")).toHaveText("$3,000.00");
    await expect(row.getByTestId("performance-taken-out")).toHaveText("$448.00");
    // price gain 100 + 100 + 90 held and 48 sold; the dividend lot's adjustment 150; together 488
    await expect(row.getByTestId("performance-price-gain")).toHaveText("+$338.00");
    await expect(row.getByTestId("performance-adjustments")).toHaveText("+$150.00");
    await expect(row.getByTestId("performance-total-gain")).toHaveText("+$488.00");
    await expect(page.getByTestId("withdrawals-by-year")).toContainText("$448.00");
    // the lot without a raw close is named, with its date, and left out
    const unavailable = page.getByTestId("basis-unavailable");
    await expect(unavailable).toContainText("ZNOB");
    await expect(unavailable).toContainText("adjusted basis unavailable");
    await expect(page.getByTestId("contribution")).not.toContainText("ZNOB");
    await expect(page.getByTestId("sale-pending")).toHaveCount(0);

    // the methodology drawer states the sale flow convention, FIFO and the adjusted basis
    await page.getByRole("button", { name: "Methodology" }).click();
    const drawer = page.getByTestId("methodology");
    await expect(drawer).toBeVisible();
    await expect(drawer).toContainText("Sales (the flow convention)");
    await expect(drawer).toContainText("money leaving the portfolio at the close of its sale date");
    await expect(drawer).toContainText("first in, first out");
    await expect(drawer).toContainText("adjusted price = entered price × adjusted close ÷ unadjusted close");
    await expect(drawer).not.toContainText("withdrawals are 0");
    await page.keyboard.press("Escape");

    // a sale dated today has no close yet: Analytics names it as pending and the figures do not move
    await page.goto(`/portfolio/portfolios?p=${SELL_PORTFOLIO}`);
    await page.getByTestId("holdings").locator('tbody tr[data-symbol="ZDIV"]').getByTestId("holding-sell").click({ timeout: 20_000 });
    const form = page.getByTestId("sell-form");
    await form.getByLabel("Quantity").fill("1");
    await form.getByLabel("Sale price (USD)").fill("111");
    await form.getByRole("button", { name: "Sell", exact: true }).click();
    await expect(page.getByTestId("sales-list").getByTestId("sale-row")).toHaveCount(2, { timeout: 20_000 });
    await openPerformance(page, SELL_PORTFOLIO);
    await expect(page.getByTestId("sale-pending")).toContainText("ZDIV");
    await expect(inception(page).getByTestId("performance-taken-out")).toHaveText("$448.00");
  });

  for (const [width, height, mobile] of [[375, 812, true], [1440, 900, false]] as const) {
    test.describe(`${width} px`, () => {
      test.use({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });
      test(`screenshots of the Performance tab with the Sell cases at ${width} px, light and dark`, async ({ page }) => {
        test.setTimeout(120_000);
        mkdirSync(SHOTS, { recursive: true });
        await logIn(page);
        for (const scheme of ["light", "dark"] as const) {
          await page.emulateMedia({ colorScheme: scheme });
          await openPerformance(page, SELL_PORTFOLIO);
          await page.waitForLoadState("networkidle");
          await expect(page.locator("main [data-skeleton]")).toHaveCount(0);
          // nothing wider than the screen: the wide table scrolls inside its own box
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
          await page.screenshot({ path: `${SHOTS}/analytics-performance-${width}-${scheme}.png`, fullPage: true });
        }
      });
    });
  }
});

test("measured after the change, every tab's text is the text recorded before it (N2_PHASE=after)", () => {
  test.skip(PHASE !== "after", "compares the files the measurement wrote: run with N2_PHASE=after, after a run with N2_PHASE=before");
  for (const width of [375, 1440]) {
    const before = JSON.parse(readFileSync(path.join(OUT, `texts-before-${width}.json`), "utf8")) as Record<string, string>;
    const after = JSON.parse(readFileSync(path.join(OUT, `texts-after-${width}.json`), "utf8")) as Record<string, string>;
    for (const [key] of TABS) {
      expect(before[key].length, `${key} at ${width}: the recorded text is not empty`).toBeGreaterThan(500);
      expect(after[key].replace(/[‹›]/g, ""), `${key} at ${width}: the same text as before the change`).toBe(before[key].replace(/[‹›]/g, ""));
    }
  }
});

void IN_BROWSER;
