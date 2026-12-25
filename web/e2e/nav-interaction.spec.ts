// SPEC-0016 Phase 2, navigation and interaction — with the production build and the fake Supabase:
//   AC-1622  "← Back" on the company page and the factsheet: back to where the reader came from, with its state;
//            opened directly, to the Watchlist / Analytics.
//   AC-1623  a server action's button under a slowed server: pending (disabled, the thinking mark, a status text)
//            within 100 ms of the tap, and one request only; no page logs a hydration error.
//   AC-1624  at 375 px every link, button, pill and input is at least 44 × 44 px to the finger (a text link inside a
//            sentence excepted).
//   AC-1625  pill and tab rows: 1440 px — every pill visible, no arrows; 640 px — the Radar themes wrap onto a second
//            line; 375 px — the row scrolls, with a fade and an arrow only on a side that has more, and the selected
//            pill is in view.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { FAKE_URL, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const SCREENS = "test-results/screens";
const DEMO_PORTFOLIO = "00000000-0000-4000-8000-0000000000d1";
const DEMO_SECOND = "00000000-0000-4000-8000-0000000000e2";
const ANALYTICS = `/portfolio/analytics?p=${DEMO_PORTFOLIO}`;

/** Every page of the site: [path, what is on screen once its data has arrived]. */
const PAGES: [string, string][] = [
  ["/account/password", "main form"],
  ["/", '[data-testid="today-footer"]'], // the home page, Today (REQ-1631)
  ["/markets", '[data-testid="tile"]'],
  ["/economy/united-states", '[data-testid="key-figure"]'], // its charts are inside the closed "More data" (SPEC-0018 REQ-1801)
  ["/economy/georgia", '[data-testid="tile"]'],
  ["/news/global", '[data-testid="news-donut"]'],
  ["/news/georgia", '[data-testid="news-outlets"]'],
  ["/news/ai", '[data-testid="news-outlets"]'],
  ["/regulatory/radar", '[data-testid="radar-count"]'],
  ["/markets/digest", '[data-testid="digest-archive"]'],
  ["/series/DGS10", '[data-testid="series-chart"]'],
  ["/company/MSFT", '[data-testid="financials"]'],
  ["/company/BGEO.L", '[data-testid="price-chart"]'],
  ["/portfolio", '[data-testid="watchlist"]'],
  ["/portfolio/portfolios", '[data-testid="holdings"]'],
  [`/portfolio/portfolios?lots=MSFT`, '[data-testid="holdings"]'],
  [ANALYTICS, '[data-testid="kpi-strip"]'],
  [`${ANALYTICS}&tab=performance`, '[data-testid="kpi-strip"]'],
  [`${ANALYTICS}&tab=risk`, '[data-testid="kpi-strip"]'],
  [`${ANALYTICS}&tab=exposures`, '[data-testid="kpi-strip"]'],
  [`${ANALYTICS}&tab=scenarios`, '[data-testid="kpi-strip"]'],
  [`${ANALYTICS}&tab=planning`, '[data-testid="planner"]'],
  [`/portfolio/analytics/factsheet?p=${DEMO_PORTFOLIO}`, '[data-testid="factsheet"]'],
];

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

const HYDRATION = /hydrat|did not match|Minified React error #(418|419|421|422|423|425)\b/i;

/** Controls whose tap area is under 44 × 44 px. The area is the element's box, or a larger absolutely placed
 *  ::before / ::after of its own (the phone hit area of globals.css). Left out: what is not drawn, a disabled
 *  control, and a text link inside a sentence (WCAG 2.5.8). */
function smallTargets(): string[] {
  const MIN = 43.5;
  const out: string[] = [];
  const controls = document.querySelectorAll<HTMLElement>('a[href], button, select, summary, textarea, input:not([type="hidden"]), [role="button"]');
  for (const el of controls) {
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    if (box.width <= 1 || box.height <= 1 || style.visibility === "hidden" || style.display === "none") continue;
    if ((el as HTMLButtonElement).disabled || el.closest('[aria-hidden="true"]')) continue;
    if (el.tagName === "A") {
      const around = [...(el.parentElement?.childNodes ?? [])].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent ?? "").join("");
      if (/[\p{L}\p{N}]{2,}/u.test(around)) continue; // a link inside running text
    }
    let width = box.width;
    let height = box.height;
    for (const pseudo of ["::before", "::after"]) {
      const p = getComputedStyle(el, pseudo);
      if (p.content === "none" || p.position !== "absolute" || p.display === "none") continue;
      width = Math.max(width, Number.parseFloat(p.width) || 0);
      height = Math.max(height, Number.parseFloat(p.height) || 0);
    }
    if (width < MIN || height < MIN) {
      const name = (el.getAttribute("aria-label") ?? el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
      out.push(`<${el.tagName.toLowerCase()}> "${name}" ${Math.round(width)}×${Math.round(height)}`);
    }
  }
  return [...new Set(out)];
}

test.describe("phone, 375 px", () => {
  let context: BrowserContext;
  let page: Page;

  test.beforeAll(async ({ browser }) => {
    context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
    page = await context.newPage();
    page.setDefaultTimeout(15_000);
    await logIn(page);
  });
  test.afterAll(async ({ request }) => {
    await request.post(`${FAKE_URL}/__fake/latency`);
    await request.post(`${FAKE_URL}/__fake/reset`);
    await context.close();
  });

  test("AC-1623, AC-1624: no hydration error on any page; every control is 44 × 44 px to the finger", async () => {
    test.setTimeout(240_000);
    const errors: string[] = [];
    let where = "/login";
    page.on("console", (m) => {
      if (m.type() === "error" && HYDRATION.test(m.text())) errors.push(`${where}: ${m.text().slice(0, 160)}`);
    });
    page.on("pageerror", (e) => {
      if (HYDRATION.test(e.message)) errors.push(`${where}: ${e.message.slice(0, 160)}`);
    });
    const small: string[] = [];
    // the login page, as someone who is not logged in
    const guest = await context.browser()!.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
    const login = await guest.newPage();
    login.on("console", (m) => {
      if (m.type() === "error" && HYDRATION.test(m.text())) errors.push(`/login: ${m.text().slice(0, 160)}`);
    });
    await login.goto("/login");
    await login.waitForLoadState("networkidle");
    small.push(...(await login.evaluate(smallTargets)).map((t) => `/login: ${t}`));
    await guest.close();

    for (const [path, ready] of PAGES) {
      where = path;
      await page.goto(path);
      await expect(page.locator(ready).first(), `${path} is ready`).toBeVisible({ timeout: 20_000 });
      await page.waitForLoadState("networkidle");
      small.push(...(await page.evaluate(smallTargets)).map((t) => `${path.replace(DEMO_PORTFOLIO, "…")}: ${t}`));
    }
    expect(errors, "hydration errors in the console").toEqual([]);
    expect(small, "controls under 44 × 44 px").toEqual([]);
  });

  test("AC-1623: Add lot under a slowed server — pending within 100 ms, one request", async ({ request }) => {
    await page.goto("/portfolio/portfolios");
    const form = page.locator('form[aria-label="Add a lot"]');
    await expect(form).toBeVisible({ timeout: 20_000 });
    await form.locator('input[name="ticker"]').fill("MSFT");
    await form.locator('input[name="quantity"]').fill("1");
    await form.locator('input[name="buyPrice"]').fill("100");
    const button = form.locator('button[type="submit"]');
    await expect(button).toHaveText("Add lot");
    await page.waitForLoadState("networkidle");

    const actions: string[] = [];
    page.on("request", (r) => {
      if (r.method() === "POST" && r.headers()["next-action"]) actions.push(r.url());
    });
    await request.post(`${FAKE_URL}/__fake/latency?ms=1500`);
    try {
      // the browser's own clock: from the tap's click to the moment the button is disabled and shows the running
      // mark and its status text
      await button.evaluate((b: HTMLButtonElement) => {
        const w = window as unknown as { __tap?: number; __pending?: number };
        b.addEventListener("click", () => { w.__tap ??= performance.now(); }, { capture: true });
        new MutationObserver(() => {
          if (w.__pending === undefined && b.disabled && b.querySelector("svg.mi-signal.is-thinking") && /Checking/.test(b.textContent ?? "")) w.__pending = performance.now();
        }).observe(b, { attributes: true, childList: true, subtree: true });
      });
      await button.tap();
      await expect(button).toBeDisabled();
      await expect(button.locator("svg.mi-signal.is-thinking")).toBeVisible();
      await expect(button.getByRole("status")).toHaveText("Checking…");
      const waited = await page.evaluate(() => {
        const w = window as unknown as { __tap: number; __pending: number };
        return w.__pending - w.__tap;
      });
      expect(waited, "tap → pending state, ms").toBeLessThan(100);
      // a second tap while it waits sends nothing
      await button.tap({ force: true }).catch(() => undefined);
      await button.dispatchEvent("click");
      await expect(button).toHaveText("Add lot", { timeout: 20_000 });
      expect(actions.length, "server-action requests").toBe(1);
    } finally {
      await request.post(`${FAKE_URL}/__fake/latency`);
      await request.post(`${FAKE_URL}/__fake/reset`);
    }
  });

  test("AC-1622: the company page — Back to the Watchlist with its list; opened directly, to the Watchlist", async () => {
    await page.goto(`/portfolio?list=${DEMO_SECOND}`);
    await expect(page.getByTestId("watchlist")).toBeVisible({ timeout: 20_000 });
    await page.getByTestId("watchlist").getByTestId("company-link").filter({ hasText: "MSFT" }).click();
    await page.waitForURL(/\/company\/MSFT/);
    await expect(page.getByTestId("company")).toBeVisible({ timeout: 20_000 });
    // a chart range on the way: it replaces the entry, so Back still leaves the page
    await page.getByTestId("range-1Y").click();
    await expect(page).toHaveURL(/range=1Y/);
    await page.getByTestId("back-link").click();
    await expect(page).toHaveURL(new RegExp(`/portfolio\\?list=${DEMO_SECOND}$`));
    await expect(page.locator("main select").first()).toHaveValue(DEMO_SECOND);

    const direct = await context.newPage();
    await direct.goto("/company/MSFT");
    await expect(direct.getByTestId("company")).toBeVisible({ timeout: 20_000 });
    await direct.getByTestId("back-link").click();
    await direct.waitForURL((u) => u.pathname === "/portfolio" && u.search === "");
    await direct.close();
  });

  test("AC-1622: the factsheet — Back to Analytics with its tab and window; opened directly, to Analytics", async () => {
    await page.goto(`${ANALYTICS}&w=3Y&tab=risk`);
    await expect(page.getByTestId("kpi-strip")).toBeVisible({ timeout: 20_000 });
    await page.getByTestId("factsheet-link").click();
    await page.waitForURL(/\/portfolio\/analytics\/factsheet/);
    await expect(page.getByTestId("factsheet")).toBeVisible({ timeout: 20_000 });
    await page.getByTestId("back-link").click();
    await expect(page).toHaveURL(/\/portfolio\/analytics\?p=[^&]+&w=3Y&tab=risk$/);
    await expect(page.locator('nav[aria-label="Analytics view"] [aria-current]')).toHaveText("Risk");

    const direct = await context.newPage();
    await direct.goto(`/portfolio/analytics/factsheet?p=${DEMO_PORTFOLIO}`);
    await expect(direct.getByTestId("factsheet")).toBeVisible({ timeout: 20_000 });
    await direct.getByTestId("back-link").click();
    await direct.waitForURL((u) => u.pathname === "/portfolio/analytics");
    await direct.close();
  });
});

/** The row's wrapper: inside a nav, or named whole. */
const rowOf = (nav: string) => (nav.includes("data-pill-row") ? nav : `${nav} [data-pill-row]`);

type RowState = { overflow: boolean; atStart: boolean; atEnd: boolean; left: boolean; right: boolean; fades: number; hidden: string[]; lines: number };

/** The pill row: whether it overflows, where it stands, which arrows and fades show, which pills are cut off, and how
 *  many lines the pills take. */
const rowState = (page: Page, nav: string) =>
  page.locator(rowOf(nav)).first().evaluate((wrap): RowState => {
    const row = wrap.firstElementChild as HTMLElement;
    const box = row.getBoundingClientRect();
    const pills = [...row.querySelectorAll<HTMLElement>("a, button")];
    return {
      overflow: row.scrollWidth > row.clientWidth + 1,
      atStart: row.scrollLeft <= 1,
      atEnd: row.scrollLeft + row.clientWidth >= row.scrollWidth - 1,
      left: wrap.querySelector('[data-pill-arrow="left"]') !== null,
      right: wrap.querySelector('[data-pill-arrow="right"]') !== null,
      fades: wrap.querySelectorAll("[data-pill-fade]").length,
      hidden: pills.filter((p) => { const r = p.getBoundingClientRect(); return r.left < box.left - 1 || r.right > box.right + 1; }).map((p) => (p.textContent ?? "").trim()),
      lines: new Set(pills.map((p) => Math.round(p.getBoundingClientRect().top))).size,
    };
  });

const scrollRow = (page: Page, nav: string, to: "start" | "end") =>
  page.locator(rowOf(nav)).first().evaluate((wrap, where) => {
    const row = wrap.firstElementChild as HTMLElement;
    row.scrollLeft = where === "start" ? 0 : row.scrollWidth;
  }, to);

const ROWS: [string, string, string, boolean][] = [
  // [name, page, the row's nav (or the row itself), must overflow at 375 px]
  ["radar-themes", "/regulatory/radar", 'nav[aria-label="Themes"]', true],
  ["news-topics", "/news/global", 'nav[aria-label="Category"]', false],
  ["news-regions", "/news/global", 'nav[aria-label="News"]', false], // the section's tab row (SPEC-0018 REQ-1815)
  ["section-tabs", "/markets/digest", 'nav[aria-label="Markets"]', false],
  ["analytics-tabs", ANALYTICS, 'nav[aria-label="Analytics view"]', true],
  ["performance-period", "/portfolio/portfolios", '[data-pill-row]:has(> [aria-label="Period"])', false],
];

for (const width of [375, 640, 1440]) {
  test(`AC-1625: pill and tab rows at ${width} px`, async ({ browser }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({ viewport: { width, height: 900 }, isMobile: width === 375, hasTouch: width === 375 });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    await logIn(page);
    for (const [name, path, nav, mustOverflow] of ROWS) {
      await page.goto(path);
      await expect(page.locator(rowOf(nav)).first(), `${name}: the row`).toBeVisible({ timeout: 20_000 });
      await page.waitForLoadState("networkidle");
      const s = await rowState(page, nav);
      if (width >= 640) {
        expect(s.overflow, `${name} at ${width}: nothing to scroll`).toBe(false);
        expect(s.hidden, `${name} at ${width}: every pill visible`).toEqual([]);
        expect([s.left, s.right, s.fades], `${name} at ${width}: no arrows, no fades`).toEqual([false, false, 0]);
        if (width === 640 && name === "radar-themes") expect(s.lines, "the Radar themes wrap onto a second line").toBeGreaterThan(1);
      } else {
        if (mustOverflow) expect(s.overflow, `${name} is wider than the phone`).toBe(true);
        // an arrow and a fade only on a side that has more — and none when the row fits
        expect([s.left, s.right], `${name}: arrows as the row opens`).toEqual([s.overflow && !s.atStart, s.overflow && !s.atEnd]);
        expect(s.fades).toBe(Number(s.left) + Number(s.right));
        if (s.overflow) {
          await scrollRow(page, nav, "start");
          await expect.poll(async () => { const t = await rowState(page, nav); return [t.left, t.right]; }, { message: `${name}: at the start` }).toEqual([false, true]);
          await page.locator(`${rowOf(nav)} [data-pill-arrow="right"]`).click();
          await expect.poll(async () => (await rowState(page, nav)).left, { message: `${name}: the arrow scrolls the row` }).toBe(true);
          await scrollRow(page, nav, "end");
          await expect.poll(async () => { const t = await rowState(page, nav); return [t.left, t.right]; }, { message: `${name}: at the end` }).toEqual([true, false]);
          await scrollRow(page, nav, "start");
        }
      }
      await page.locator(rowOf(nav)).first().scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${SCREENS}/pill-row-${name}-${width}.png` });
    }
    if (width === 375) {
      // the selected pill is in view when the row opens: the last section tab, and the last theme
      await page.goto("/markets/digest");
      // (sideways: the current tab's underline sits 1 px over the bar's bottom edge, so not "wholly in the viewport")
      await expect(page.locator('nav[aria-label="Markets"] [aria-current="page"]')).toBeInViewport({ ratio: 0.9 });
      await expect.poll(async () => (await rowState(page, 'nav[aria-label="Markets"]')).hidden.includes("Digest")).toBe(false);
      await page.goto("/regulatory/radar?t=other");
      await expect(page.getByTestId("radar-count")).toBeVisible({ timeout: 20_000 });
      const chosen = page.locator('nav[aria-label="Themes"] a[aria-current="true"]');
      await expect(chosen).toHaveCount(1);
      await expect.poll(async () => (await rowState(page, 'nav[aria-label="Themes"]')).hidden.some((t) => t.startsWith("Other"))).toBe(false);
      // the themes may lie below the first screen: bring the row up (the page only, never the row sideways)
      await chosen.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 300));
      await expect(chosen).toBeInViewport({ ratio: 0.9 });
      await page.screenshot({ path: `${SCREENS}/pill-row-selected-in-view-375.png` });
    }
    await context.close();
  });
}
