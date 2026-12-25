// SPEC-0016 REQ-1601 / AC-1601 — every main page, measured, not guessed. Runs only with SPEED=1, against the production
// build and the fake Supabase, whose answers wait FAKE_LATENCY_MS each (a stand-in for the network between Vercel and
// Supabase) and whose Yahoo stand-in waits FAKE_YAHOO_MS more. Two profiles: a throttled phone (375 px, 4G-like
// network, 4× slower CPU) and a 1440 px desktop. Per page:
//   - time to first byte (TTFB) and largest paint (LCP), on the first visit of the run and on a second, warm one;
//   - the response to a tap (INP: the longest event the tap caused, from the browser's Event Timing; the browser
//     reports nothing under 16 ms, written as 16);
//   - the JavaScript the page loaded, as sent (gzip);
//   - per request: Supabase data-API calls, auth calls (the proxy's session check), and outside calls
//     (Yahoo/Finnhub stand-in, NBG, French's library) — counted by the fake while one plain request for the page's
//     HTML is answered, so link prefetches do not blur the count. Outside calls are also counted over each page's
//     first open in the browser (nothing kept in memory yet; link prefetches included).
// Two server-action buttons (the Watchlist's Add and Remove) are timed as well: tap → next paint (INP) and tap → the
// result on screen.
// Writes test-results/speed-<SPEED_LABEL>.json; `node scripts/speed-table.mjs` turns one or two of them into the
// markdown table. Live pages need the owner's login and are not measured here (scripts/measure-live.mjs measures what
// is reachable without it).
//
//   SPEED=1 SPEED_LABEL=before FAKE_LATENCY_MS=40 FAKE_YAHOO_MS=300 npx playwright test speed
import { writeFileSync } from "node:fs";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { FAKE_URL, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const LABEL = process.env.SPEED_LABEL ?? "run";
const DEMO_PORTFOLIO = "00000000-0000-4000-8000-0000000000d1";

type Tap = { what: string; selector: string; before?: (page: Page) => Promise<void> };
type PageDef = { name: string; path: string; ready: string; tap?: Tap };

const tab = (href: string): Tap => ({ what: `tab ${href}`, selector: `nav a[href="${href}"]` });

/** `ready`: a selector that is on screen only once the page's data has arrived. */
const ALL_PAGES: PageDef[] = [
  // the home page (SPEC-0023 AC-2321): the same two marks before and after its rebuild — the Radar block and the link "Full digest"
  { name: "Today", path: "/", ready: '[data-testid="today-radar"]', tap: { what: "link Full digest", selector: 'main a:has-text("Full digest")' } },
  { name: "Overview", path: "/markets", ready: '[data-testid="tile"]', tap: tab("/news/global") },
  { name: "US Economy", path: "/economy/united-states", ready: '[data-testid="key-figure"]', tap: tab("/economy/georgia") },
  { name: "Georgia", path: "/economy/georgia", ready: '[data-testid="tile"]', tap: tab("/economy/united-states") },
  { name: "News", path: "/news/global", ready: '[data-testid="news-donut"]', tap: { what: "region tab", selector: 'nav[aria-label="News"] a[href="/news/ai"]' } },
  { name: "Radar", path: "/regulatory/radar", ready: '[data-testid="radar-count"]', tap: { what: "theme filter", selector: 'nav[aria-label="Themes"] a >> nth=1' } },
  { name: "Digest", path: "/markets/digest", ready: '[data-testid="digest-full"]', tap: { what: "archive day", selector: '[data-testid="digest-archive"] a >> nth=1' } },
  { name: "Company (MSFT)", path: "/company/MSFT", ready: '[data-testid="company-header"]', tap: { what: "chart range", selector: '[data-testid="range-1Y"]' } },
  { name: "Series (DGS10)", path: "/series/DGS10", ready: '[data-testid="series-chart"]', tap: { what: "chart range", selector: '[aria-label="Chart range"] button >> nth=1' } },
  { name: "Watchlist", path: "/portfolio", ready: '[data-testid="watchlist"]', tap: { what: "list button", selector: 'main button[type="button"] >> nth=0' } },
  { name: "Portfolios", path: "/portfolio/portfolios", ready: '[data-testid="holdings"]', tap: { what: "portfolio button", selector: 'main button[type="button"] >> nth=0' } },
  { name: "Analytics", path: `/portfolio/analytics?p=${DEMO_PORTFOLIO}`, ready: '[data-testid="kpi-strip"]', tap: { what: "analytics tab", selector: 'nav[aria-label="Analytics view"] a >> nth=1' } },
  {
    name: "Factsheet", path: `/portfolio/analytics/factsheet?p=${DEMO_PORTFOLIO}`, ready: '[data-testid="factsheet"]',
    tap: { what: "print button", selector: 'button:has-text("Print")', before: (page) => page.evaluate(() => { window.print = () => undefined; }) },
  },
];
/** SPEED_PAGES=Today,Overview measures only those pages, by name; without it, every page. */
const ONLY = process.env.SPEED_PAGES?.split(",");
const PAGES = ONLY ? ALL_PAGES.filter((p) => ONLY.includes(p.name)) : ALL_PAGES;

type Counts = { rest: number; auth: number; yahoo: number; nbg: number; french: number; detail?: Record<string, number> };
type Visit = { ttfbMs: number; lcpMs: number; readyMs: number | null };
type Row = {
  profile: string; page: string; path: string;
  first: Visit; warm: Visit;
  inpMs: number | null; tap: string | null;
  jsKb: number;
  request: Counts | null;
  firstOpenOutside: number | null;
};
type Action = { profile: string; what: string; inpMs: number | null; resultMs: number | null };

/** In every page before its own scripts: the largest paint so far and the longest event of an interaction. */
function observe() {
  const w = window as unknown as { __lcp: number; __inp: number };
  w.__lcp = 0;
  w.__inp = 0;
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) w.__lcp = Math.max(w.__lcp, e.startTime);
  }).observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver((list) => {
    for (const e of list.getEntries() as (PerformanceEntry & { interactionId?: number })[]) {
      if (e.interactionId) w.__inp = Math.max(w.__inp, e.duration);
    }
  }).observe({ type: "event", buffered: true, durationThreshold: 16 } as PerformanceObserverInit);
}

async function counts(reset = false): Promise<Counts> {
  return (await fetch(`${FAKE_URL}/__fake/counts`, { method: reset ? "POST" : "GET" })).json() as Promise<Counts>;
}

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

async function visit(page: Page, def: Pick<PageDef, "path" | "ready">): Promise<Visit> {
  await page.goto(def.path, { waitUntil: "load" });
  let readyMs: number | null = null;
  try {
    await page.locator(def.ready).first().waitFor({ state: "visible", timeout: 30_000 });
    readyMs = Math.round(await page.evaluate(() => performance.now()));
  } catch {
    // recorded as null: the data never showed
  }
  await page.waitForTimeout(700); // the last paint settles
  const m = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    return { ttfbMs: Math.round(nav.responseStart - nav.startTime), lcpMs: Math.round((window as unknown as { __lcp: number }).__lcp) };
  });
  return { ...m, readyMs };
}

async function jsKb(page: Page): Promise<number> {
  return page.evaluate(() => {
    const scripts = (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).filter((r) => /\.js(\?|$)/.test(r.name));
    return Math.round(scripts.reduce((s, r) => s + r.encodedBodySize, 0) / 102.4) / 10;
  });
}

/** Taps and returns the longest event the tap caused (16: under the browser's reporting floor). */
async function tapInp(page: Page, phone: boolean, tap: Tap): Promise<number | null> {
  const target = page.locator(tap.selector).first();
  try {
    await target.waitFor({ state: "visible", timeout: 5_000 });
  } catch {
    return null;
  }
  await tap.before?.(page);
  await target.scrollIntoViewIfNeeded();
  await page.evaluate(() => { (window as unknown as { __inp: number }).__inp = 0; });
  if (phone) await target.tap();
  else await target.click();
  await page.waitForTimeout(1500);
  const inp = await page.evaluate(() => (window as unknown as { __inp: number }).__inp).catch(() => null);
  return inp === null ? null : Math.max(16, Math.round(inp));
}

async function throttle(context: BrowserContext, page: Page) {
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  // 4G-like: 150 ms round trip, 1.6 Mbit/s down, 750 kbit/s up; and a 4× slower CPU (the same as timing.spec.ts)
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8,
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
}

/** A server-action button: tap → pending state (INP) and tap → the result on screen. */
async function action(page: Page, phone: boolean, profile: string, what: string, button: string, result: string, state: "visible" | "detached" = "visible"): Promise<Action> {
  const target = page.locator(button).first();
  try {
    await target.waitFor({ state: "visible", timeout: 20_000 });
  } catch {
    return { profile, what, inpMs: null, resultMs: null };
  }
  await target.scrollIntoViewIfNeeded();
  await page.evaluate(() => { (window as unknown as { __inp: number }).__inp = 0; });
  const t0 = Date.now();
  if (phone) await target.tap();
  else await target.click();
  let resultMs: number | null = null;
  try {
    await page.locator(result).first().waitFor({ state, timeout: 20_000 });
    resultMs = Date.now() - t0;
  } catch {
    // recorded as null
  }
  await page.waitForTimeout(500);
  const inp = await page.evaluate(() => (window as unknown as { __inp: number }).__inp).catch(() => null);
  return { profile, what, inpMs: inp === null ? null : Math.max(16, Math.round(inp)), resultMs };
}

test.skip(!process.env.SPEED, "the speed measurement runs only with SPEED=1");

const rows: Row[] = [];
const actions: Action[] = [];

for (const profile of ["phone-4g-cpu4x", "desktop-1440"] as const) {
  test(`speed ${profile}`, async ({ browser }) => {
    test.setTimeout(900_000);
    const phone = profile.startsWith("phone");
    await fetch(`${FAKE_URL}/__fake/reset`, { method: "POST" });
    const context = await browser.newContext(
      phone ? { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 }, isMobile: false },
    );
    await context.addInitScript(observe);
    const page = await context.newPage();
    if (phone) await throttle(context, page);

    // the login page, before any session
    const loginDef = { path: "/login", ready: 'button:has-text("Log in")' };
    const loginFirst = await visit(page, loginDef);
    const loginWarm = await visit(page, loginDef);
    const loginJs = await jsKb(page);
    await counts(true);
    await (await context.request.get("/login")).body();
    const loginCounts = await counts();
    await page.getByLabel("Email").fill(TEST_EMAIL);
    await page.getByLabel("Password").fill(TEST_PASSWORD);
    const loginInp = await tapInp(page, phone, { what: "Log in", selector: 'button:has-text("Log in")' });
    rows.push({ profile, page: "Login", path: "/login", first: loginFirst, warm: loginWarm, inpMs: loginInp, tap: "Log in button", jsKb: loginJs, request: loginCounts, firstOpenOutside: null });
    await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30_000 }).catch(() => logIn(page));

    for (const def of PAGES) {
      await counts(true);
      const first = await visit(page, def);
      const firstOpen = await counts();
      const warm = await visit(page, def);
      const js = await jsKb(page);
      const inp = def.tap ? await tapInp(page, phone, def.tap) : null;
      // one plain request for the page's HTML, read to its end: what one request costs, without prefetches
      await page.goto("about:blank");
      await page.waitForTimeout(300);
      await counts(true);
      const response = await context.request.get(def.path);
      await response.body();
      const request = await counts();
      rows.push({
        profile, page: def.name, path: def.path.replace(DEMO_PORTFOLIO, "<demo>"), first, warm, inpMs: inp, tap: def.tap?.what ?? null, jsKb: js, request,
        firstOpenOutside: firstOpen.yahoo + firstOpen.nbg + firstOpen.french,
      });
    }

    if (!ONLY) {
    // two server-action buttons on the Watchlist: Add (a new ticker's row shows) and Remove (the row goes)
    await page.goto("/portfolio", { waitUntil: "load" });
    await expect(page.getByTestId("watchlist")).toBeVisible({ timeout: 30_000 });
    await page.locator("#watch-ticker").fill("AAPL");
    actions.push(await action(page, phone, profile, "Watchlist: Add AAPL", 'button:text-is("Add")', '[data-testid="watchlist"] tbody tr:has-text("AAPL")'));
    actions.push(await action(page, phone, profile, "Watchlist: Remove JNJ", 'button[aria-label="Remove JNJ"]', '[data-testid="watchlist"] tbody tr:has-text("JNJ")', "detached"));
    }
    await fetch(`${FAKE_URL}/__fake/reset`, { method: "POST" });

    await context.close();
    writeFileSync(
      `test-results/speed-${LABEL}.json`,
      JSON.stringify({ label: LABEL, at: new Date().toISOString(), latencyMs: Number(process.env.FAKE_LATENCY_MS ?? 0), yahooMs: Number(process.env.FAKE_YAHOO_MS ?? 0), rows, actions }, null, 1),
    );
  });
}
