// SPEC-0016 AC-1621 / M-1604 — every control of docs/perf/2026-12-13-url-state-inventory.md, by its number there:
//   change it → the address carries it → go to another section → Back → the same state;
//   one more Back: a "push" control returns to the page's earlier state, a "replace" control leaves the page;
//   the copied address in a new tab → the same state;
//   a nonsense value in the address → the default view, HTTP 200.
// A control whose data is already in the browser ("client") must also change without asking the server for the page
// again (the spec's risk row). Production build, fake Supabase, the phone viewport of playwright.config.ts.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { FAKE_URL, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const DEMO_PORTFOLIO = "00000000-0000-4000-8000-0000000000d1";
const ANALYTICS = `/portfolio/analytics?p=${DEMO_PORTFOLIO}`;
/** A light page of ours to stand before the page under test in the history. */
const ANCHOR = "/account/password";

type Control = {
  /** The row of the inventory. */
  n: number;
  name: string;
  start: string;
  /** On screen only once the control can be used. */
  ready: string;
  /** Null: the fake has one value only, so the change itself is not exercised (see the inventory). */
  change: ((page: Page) => Promise<void>) | null;
  /** The address after the change (or the address to copy when there is no change). */
  url: RegExp;
  copied?: string;
  probe: (page: Page) => Promise<string>;
  mode: "push" | "replace";
  client?: boolean;
  /** The address key given a nonsense value. */
  key: string;
};

/** What the reader sees: the page left behind stays in the document, hidden (Cache Components keep up to three routes), and
 *  since SPEC-0018 REQ-1817 two News regions are two pages. */
const texts = (page: Page, selector: string) =>
  page.locator(selector).filter({ visible: true }).evaluateAll((els) => els.map((e) => (e.textContent ?? "").replace(/\s+/g, " ").trim()).join(" | "));
const pressed = (label: string) => (page: Page) => texts(page, `[role="group"][aria-label="${label}"] [aria-pressed="true"]`);
const current = (label: string) => (page: Page) => texts(page, `nav[aria-label="${label}"] [aria-current]`);
const selected = (selector: string) => (page: Page) => page.locator(selector).inputValue();
const press = (label: string, name: string) => (page: Page) =>
  tap(page, `[role="group"][aria-label="${label}"] button:has-text("${name}")`);
/** A tap on a link or button; one inside a sideways-scrolling row is first brought to the row's middle, as a reader
 *  would scroll it there (at the row's edge the arrow button lies over it). */
const tap = async (page: Page, selector: string) => {
  const target = page.locator(selector).first();
  await target.evaluate((el) => el.scrollIntoView({ block: "center", inline: "center" }));
  try {
    await target.click();
  } catch (e) {
    await page.screenshot({ path: `test-results/screens/tap-failed-${Date.now()}.png` }).catch(() => {});
    throw e;
  }
};
const follow = (selector: string) => (page: Page) => tap(page, selector);
const RADAR_SELECT = (i: number) => `[aria-label="Filters"] select >> nth=${i}`;

const CONTROLS: Control[] = [
  {
    n: 1, name: "Radar institutions", start: "/regulatory/radar", ready: '[data-testid="radar-count"]', key: "i", mode: "push",
    change: follow('nav[aria-label="Institutions"] a:has-text("FDIC")'), url: /\?i=fdic$/,
    probe: async (page) => `${await current("Institutions")(page)} / ${await texts(page, '[data-testid="radar-count"]')}`,
  },
  {
    n: 2, name: "Radar: two themes on page 3", start: "/regulatory/radar", ready: '[data-testid="radar-count"]', key: "t", mode: "push",
    change: async (page) => {
      await tap(page, 'nav[aria-label="Themes"] a:has-text("Capital")');
      await page.waitForURL(/\?t=capital$/);
      await tap(page, 'nav[aria-label="Themes"] a:has-text("Climate")');
      await page.waitForURL(/\?t=capital,climate$/);
      await tap(page, 'nav[aria-label="Pages"] a[aria-label="Page 3"]');
    },
    url: /\?t=capital,climate&page=3$/,
    probe: async (page) => `${await current("Themes")(page)} / page ${await current("Pages")(page)} / ${await texts(page, '[data-testid="radar-count"]')}`,
  },
  { n: 3, name: "Radar type", start: "/regulatory/radar", ready: '[data-testid="radar-count"]', key: "type", mode: "push", change: async (page) => { await page.locator(RADAR_SELECT(0)).selectOption("Speech"); }, url: /\?type=speech$/, probe: selected(RADAR_SELECT(0)) },
  { n: 4, name: "Radar date range", start: "/regulatory/radar", ready: '[data-testid="radar-count"]', key: "range", mode: "push", change: async (page) => { await page.locator(RADAR_SELECT(1)).selectOption("90d"); }, url: /\?range=90d$/, probe: selected(RADAR_SELECT(1)) },
  { n: 5, name: "Radar sort", start: "/regulatory/radar", ready: '[data-testid="radar-count"]', key: "sort", mode: "replace", change: async (page) => { await page.locator(RADAR_SELECT(2)).selectOption("institution"); }, url: /\?sort=institution$/, probe: selected(RADAR_SELECT(2)) },
  { n: 6, name: "Radar pager", start: "/regulatory/radar", ready: '[data-testid="radar-count"]', key: "page", mode: "push", change: follow('nav[aria-label="Pages"] a[aria-label="Page 2"]'), url: /\?page=2$/, probe: current("Pages") },
  { n: 7, name: "News region", start: "/news/global", ready: '[data-testid="news-donut"]', key: "region", mode: "push", change: follow('nav[aria-label="News"] a:has-text("Georgia")'), url: /\/news\/georgia$/, probe: current("News") },
  { n: 8, name: "News topic", start: "/news/global", ready: '[data-testid="news-donut"]', key: "c", mode: "push", change: follow('nav[aria-label="Category"] a >> nth=1'), url: /[?&]c=/, probe: current("Category") },
  { n: 9, name: "News donut mode", start: "/news/global", ready: '[data-testid="news-donut"]', key: "d", mode: "push", change: follow('nav[aria-label="Donut"] a:has-text("Sentiment")'), url: /d=sentiment/, probe: current("Donut") },
  { n: 10, name: "News pager", start: "/news/global", ready: '[data-testid="news-donut"]', key: "page", mode: "push", change: follow('nav[aria-label="Pages"] a[aria-label="Page 2"]'), url: /page=2/, probe: current("Pages") },
  { n: 11, name: "Digest day", start: "/markets/digest", ready: '[data-testid="digest-archive"]', key: "date", mode: "push", change: follow('[data-testid="digest-archive"] a:not([aria-current])'), url: /\?date=\d{4}-\d\d-\d\d$/, probe: (page) => texts(page, '[data-testid="digest-archive"] [aria-current]') },
  { n: 12, name: "Series chart range", start: "/series/DGS10", ready: '[data-testid="series-chart"]', key: "range", mode: "replace", client: true, change: press("Chart range", "5Y"), url: /\?range=5Y$/, probe: pressed("Chart range") },
  { n: 13, name: "Company price range", start: "/company/MSFT", ready: '[data-testid="price-chart"]', key: "range", mode: "replace", client: true, change: follow('[data-testid="range-1Y"]'), url: /\?range=1Y$/, probe: (page) => texts(page, '[data-testid="price-chart"] [role="group"][aria-label="Range"] [aria-pressed="true"] span:first-child') },
  { n: 14, name: "Company price currency", start: "/company/BGEO.L", ready: '[data-testid="price-chart"] [aria-label="Currency"]', key: "ccy", mode: "replace", client: true, change: press("Currency", "USD"), url: /\?ccy=usd$/, probe: pressed("Currency") },
  { n: 15, name: "Company financials period", start: "/company/MSFT", ready: '[data-testid="financials"]', key: "fin", mode: "replace", client: true, change: press("Period", "Quarterly"), url: /\?fin=quarterly$/, probe: pressed("Period") },
  { n: 16, name: "Watchlist list", start: "/portfolio", ready: '[data-testid="watchlist"]', key: "list", mode: "push", change: async (page) => { await page.locator("main select").first().selectOption({ label: "Big tech (sample)" }); }, url: /\?list=/, probe: selected("main select >> nth=0") },
  { n: 17, name: "Portfolios portfolio", start: "/portfolio/portfolios", ready: '[data-testid="holdings"]', key: "p", mode: "push", change: null, copied: `/portfolio/portfolios?p=${DEMO_PORTFOLIO}`, url: /\?p=/, probe: selected("main select >> nth=0") },
  { n: 18, name: "Performance view", start: "/portfolio/portfolios", ready: '[data-testid="performance"]', key: "view", mode: "replace", client: true, change: press("View", "All"), url: /\?view=All$/, probe: pressed("View") },
  { n: 19, name: "Performance period", start: "/portfolio/portfolios", ready: '[data-testid="performance"]', key: "period", mode: "replace", client: true, change: press("Period", "5Y"), url: /\?period=5Y$/, probe: pressed("Period") },
  { n: 20, name: "Benchmark period", start: "/portfolio/portfolios", ready: '[data-testid="benchmark-chart"]', key: "bm", mode: "replace", client: true, change: press("Benchmark period", "3Y"), url: /\?bm=3Y$/, probe: pressed("Benchmark period") },
  { n: 21, name: "Holdings: the open lots", start: "/portfolio/portfolios", ready: '[data-testid="holdings"]', key: "lots", mode: "replace", client: true, change: follow('[data-testid="holdings"] button[aria-expanded]'), url: /\?lots=[A-Z.]+$/, probe: async (page) => `${await page.locator('[data-testid="holdings"] button[aria-expanded="true"]').count()} open / ${await page.locator('[data-testid="holdings"] tbody tr').count()} rows` },
  { n: 22, name: "Analytics portfolio", start: ANALYTICS, ready: '[data-testid="kpi-strip"]', key: "p", mode: "push", change: null, copied: ANALYTICS, url: /\?p=/, probe: selected("main select >> nth=0") },
  { n: 23, name: "Analytics window", start: ANALYTICS, ready: '[data-testid="kpi-strip"]', key: "w", mode: "push", change: follow('nav[aria-label="Window"] a:has-text("1Y")'), url: /w=1Y/, probe: current("Window") },
  { n: 24, name: "Analytics tab", start: ANALYTICS, ready: '[data-testid="kpi-strip"]', key: "tab", mode: "push", change: follow('nav[aria-label="Analytics view"] a:has-text("Performance")'), url: /tab=performance/, probe: current("Analytics view") },
  { n: 25, name: "Analytics benchmark weights", start: `${ANALYTICS}&tab=performance`, ready: 'nav[aria-label="Benchmark weights"]', key: "bench", mode: "push", change: follow('nav[aria-label="Benchmark weights"] a:not([aria-current])'), url: /bench=/, probe: current("Benchmark weights") },
  { n: 26, name: "Holding statistics sort", start: ANALYTICS, ready: '[data-testid="holding-stats"]', key: "sort", mode: "replace", client: true, change: follow('[data-testid="holding-stats"] th button:has-text("Sharpe")'), url: /sort=sharpe$/, probe: async (page) => `${await texts(page, '[data-testid="holding-stats"] th[aria-sort]:not([aria-sort="none"])')} / ${await texts(page, '[data-testid="holding-stats"] tbody tr:first-child th')}` },
  { n: 27, name: "Planner return model", start: `${ANALYTICS}&tab=planning`, ready: '[data-testid="planner"]', key: "model", mode: "replace", client: true, change: press("Return model", "Custom"), url: /model=normal$/, probe: pressed("Return model") },
  { n: 28, name: "Planner values", start: `${ANALYTICS}&tab=planning`, ready: '[data-testid="planner"]', key: "values", mode: "replace", client: true, change: press("Values", "Nominal"), url: /values=nominal$/, probe: pressed("Values") },
];

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

const pathOf = (page: Page) => new URL(page.url()).pathname;
const withNonsense = (start: string, key: string) => `${start}${start.includes("?") ? "&" : "?"}${key}=zz-nonsense-9`;

let context: BrowserContext;
let page: Page;

test.beforeAll(async ({ browser, request }) => {
  await request.post(`${FAKE_URL}/__fake/radar-extra?on=1`);
  context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  page = await context.newPage();
  page.setDefaultTimeout(15_000);
  await logIn(page);
});

test.afterAll(async ({ request }) => {
  await request.post(`${FAKE_URL}/__fake/radar-extra?on=0`);
  await context.close();
});

for (const c of CONTROLS) {
  test(`${c.n}. ${c.name}: Back, copied address, nonsense value`, async () => {
    test.setTimeout(60_000);
    // the nonsense value first: the default view, 200 — and what the default looks like
    await page.goto(ANCHOR);
    const picker = c.key === "p"; // an unknown portfolio: the page still answers, with its own "choose one" view
    const wrong = await page.goto(picker ? `${c.start.split("?")[0]}?p=zz-nonsense-9` : withNonsense(c.start, c.key));
    expect(wrong?.status(), "a nonsense value answers 200").toBe(200);
    await expect(page.locator(picker ? "main h1" : c.ready).first()).toBeVisible({ timeout: 20_000 });
    const whenWrong = picker ? "" : await c.probe(page);

    await page.goto(ANCHOR);
    await page.goto(c.start);
    await expect(page.locator(c.ready).first()).toBeVisible({ timeout: 20_000 });
    const byDefault = await c.probe(page);
    if (!picker) expect(whenWrong, "a nonsense value shows the default view").toBe(byDefault);

    let address: string;
    let state: string;
    if (c.change) {
      const asked: string[] = [];
      const watch = (r: { url(): string; headers(): Record<string, string> }) => {
        // a link that comes into view is prefetched (another page's address): that is not this page read again
        const own = new URL(r.url()).pathname === new URL(page.url()).pathname;
        if (own && !r.headers()["next-router-prefetch"] && (r.url().includes("_rsc=") || r.headers()["rsc"])) asked.push(r.url());
      };
      if (c.client) {
        await page.waitForLoadState("networkidle");
        page.on("request", watch);
      }
      await c.change(page);
      await expect(page).toHaveURL(c.url);
      await expect.poll(() => c.probe(page), "the change shows").not.toBe(byDefault);
      // a plain link loads the page anew: wait until the control is back on screen before reading its state
      await expect.poll(() => c.probe(page), "the control is on screen again").not.toBe("");
      if (c.client) {
        page.off("request", watch);
        expect(asked, "a client-side control does not ask the server for the page again").toEqual([]);
      }
      address = page.url();
      state = await c.probe(page);

      // away, by a link of the site, and Back
      const away = pathOf(page).startsWith("/markets") || pathOf(page).startsWith("/series") ? "/portfolio" : "/markets";
      await page.locator(`nav[aria-label="Sections"]:visible a[href="${away}"]`).click();
      await page.waitForURL((u) => u.pathname === away);
      await page.goBack();
      await expect(page).toHaveURL(address);
      await expect.poll(() => c.probe(page), "Back returns the same state").toBe(state);

      // one more Back: push → still this page, an earlier state; replace → the page before
      // (a News region is a page of its own since SPEC-0018 REQ-1817: its earlier state is the address it started from)
      const here = c.start.split("?")[0];
      await page.goBack();
      if (c.mode === "push") {
        await expect.poll(() => pathOf(page)).toBe(here);
        expect(page.url()).not.toBe(address);
      } else {
        await expect.poll(() => pathOf(page), "a replace control adds no history entry").toBe(ANCHOR);
      }
    } else {
      address = new URL(c.copied!, page.url()).toString();
      state = byDefault;
    }

    // the copied address in a new tab
    const tab = await context.newPage();
    const opened = await tab.goto(address);
    expect(opened?.status()).toBe(200);
    await expect(tab.locator(c.ready).first()).toBeVisible({ timeout: 20_000 });
    await expect.poll(() => c.probe(tab), "the copied address opens the same state").toBe(state);
    await tab.close();
  });
}
