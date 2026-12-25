// SPEC-0016 REQ-1631 / AC-1631 — the home page "Today" at /: login lands on it and it no longer redirects to Markets;
// the owner sees five blocks and each figure equals the one on the page it links to (both pages are read here); a
// viewer sees no portfolio block and nothing from a non-shareable source; with no digest today the block says so; the
// Radar block holds only items published today or yesterday, Tbilisi time. The fake Supabase is switched for the length
// of one test through POST /__fake/today (role, digest, radar) and put back afterwards.
import { mkdirSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { FAKE_URL, SELL_PORTFOLIO, SELL_PORTFOLIO_NAME, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

// `flag` (owner, 2026-12-20 — PLAN-0003 T24): the portfolio flagged "Show on Today", or "none" — the state after the
// migration and the fake's own start. A test that wants the portfolio block flags a portfolio first.
type Switches = { role?: "owner" | "viewer" | "none"; digest?: "sample" | "none" | "today"; radar?: 0 | 1; flag?: string };
const fake = (s: Switches) => fetch(`${FAKE_URL}/__fake/today?${new URLSearchParams(Object.entries(s).map(([k, v]) => [k, String(v)]))}`, { method: "POST" });
const DEMO = "00000000-0000-4000-8000-0000000000d1";

test.afterEach(async () => {
  await fake({ role: "owner", digest: "sample", radar: 0, flag: "none" });
});

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

const squeeze = (s: string) => s.replace(/\s+/g, " ").trim();
const texts = async (l: Locator) => (await l.allInnerTexts()).map(squeeze);

/** The calendar day in Tbilisi, written by the test itself (not by the code under test). */
const tbilisiDay = (when: Date | string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tbilisi", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(when));

async function openToday(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Today", exact: true })).toBeVisible();
  // the quick links are the last block: once they are there and no skeleton is left, every block has answered
  await expect(page.getByTestId("today-links")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("skeleton")).toHaveCount(0);
}

/** The quick links as they read: each section's name, then its tabs' names. */
const quickLinks = (page: Page) =>
  page.locator('[data-testid="today-links"] > div').evaluateAll((els) => els.map((e) => [...e.querySelectorAll("span, a")].map((x) => (x.textContent ?? "").trim())));

test("login lands on Today, and / answers with the page itself — no redirect to Markets", async ({ page }) => {
  await logIn(page);
  expect(new URL(page.url()).pathname).toBe("/");
  await expect(page.getByRole("heading", { level: 1, name: "Today", exact: true })).toBeVisible();
  const answer = await page.context().request.get("/", { maxRedirects: 0 });
  expect(answer.status()).toBe(200);
  expect(await answer.text()).toContain(">Today</h1>");
  // the date under the title is today's in Tbilisi
  const stamp = await page.getByTestId("today-date").locator("time").getAttribute("datetime");
  expect(tbilisiDay(stamp as string)).toBe(tbilisiDay(new Date()));
  // the mark in the header leads back here from any page
  await page.goto("/regulatory/radar");
  await page.locator("body > header a[href='/']").click(); // the mark, the header's one link to "/" (SPEC-0018 REQ-1815)
  await page.waitForURL((u) => u.pathname === "/");
  // signed out, / asks for the login like every other page
  await page.context().clearCookies();
  const anonymous = await page.context().request.get("/", { maxRedirects: 0 });
  expect(anonymous.status()).toBe(307);
  expect(anonymous.headers()["location"]).toMatch(/\/login$/);
});

test("the owner sees five blocks, and each figure is the one on the page it links to", async ({ page }) => {
  test.setTimeout(120_000);
  await fake({ digest: "today", radar: 1, flag: DEMO });
  await logIn(page);
  await openToday(page);

  // ---- what Today shows
  for (const id of ["digest", "portfolio", "markets", "radar", "links"]) await expect(page.getByTestId(`today-${id}`), id).toBeVisible();
  await expect(page.getByTestId("today-digest-stale")).toHaveCount(0); // written today: no "none yet today" note
  const headline = squeeze(await page.getByTestId("today-digest-headline").innerText());
  const points = await texts(page.locator('[data-testid="today-digest-points"] > li > span:last-child'));
  expect(points).toHaveLength(3);
  const dayChange = squeeze(await page.getByTestId("today-day-change").innerText());
  const dayChangePct = squeeze(await page.getByTestId("today-day-change-pct").innerText());
  expect(dayChange).toMatch(/^[+−]?\$[\d,]+\.\d{2}$/);
  expect(dayChangePct).toMatch(/^[+−]?\d+\.\d{2}%$/);
  const figures = page.locator('[data-testid="today-markets"] [data-testid="key-figure"]');
  await expect(figures).toHaveCount(5);
  const markets: { title: string; value: string; change: string }[] = [];
  for (const li of await figures.all()) {
    markets.push({
      title: (await li.locator("a").getAttribute("title")) ?? "",
      value: squeeze(await li.getByTestId("key-value").innerText()),
      change: squeeze(await li.locator("span.text-xs.tabular-nums").first().innerText()),
    });
  }
  for (const m of markets) {
    expect(m.value, m.title).toMatch(/^\$[\d,]+\.\d{2}$/);
    // the day change; a fall is "−$0.37 (−0.07%)": the minus sign U+2212 before the dollar, a space before the bracket
    expect(m.change, m.title).toMatch(/^1D \S* ?(?:[+−]\$|\$)\d+\.\d{2} \([+−]?\d+\.\d{2}%\)$/);
  }
  const radarList = page.locator('[data-testid="today-radar"] ul[aria-label="New regulator publications"] > li');
  const radar = await texts(radarList.locator("a"));
  const radarTimes = await radarList.locator("time").evaluateAll((els) => els.map((e) => e.getAttribute("datetime") ?? ""));
  const more = squeeze(await page.getByTestId("today-radar-more").innerText());
  const links = await page.locator('[data-testid="today-links"] a').evaluateAll((els) => els.map((e) => e.getAttribute("href")));
  expect(links).toEqual([
    "/markets", "/markets/digest", "/economy/georgia", "/economy/united-states", "/economy/emerging-markets", "/news/global", "/news/investing", "/news/ai", "/news/georgia",
    "/regulatory/radar", "/regulatory/newsletter", "/portfolio", "/portfolio/portfolios", "/portfolio/analytics",
  ]);
  // the menu's five sections, each with its tabs' names (SPEC-0018 REQ-1816)
  expect(await quickLinks(page)).toEqual([
    ["Markets", "Overview", "Digest"],
    ["Economy", "Georgia", "United States", "Emerging Markets"],
    ["News", "Global", "Investing", "AI", "Georgia"],
    ["Regulatory", "Radar", "Newsletter"],
    ["Portfolio", "Watchlist", "Portfolios", "Analytics"],
  ]);
  // each block's link is the page the figures are compared with below
  for (const [id, href] of [["digest", "/markets/digest"], ["portfolio", `/portfolio/portfolios?p=${DEMO}`], ["markets", "/markets"], ["radar", "/regulatory/radar"]]) {
    await expect(page.getByTestId(`today-${id}-link`)).toHaveAttribute("href", href);
  }

  // ---- the Digest page: the same digest
  await page.getByTestId("today-digest-link").click();
  await page.waitForURL((u) => u.pathname === "/markets/digest");
  await expect(page.locator('[data-testid="digest-full"] h2').first()).toHaveText(headline);
  expect(headline).toContain("written today");

  // ---- the Overview: the digest card's first three texts, and the first five market tiles
  await page.goto("/markets");
  await expect(page.getByTestId("tile").first()).toBeVisible({ timeout: 20_000 });
  const cardTexts = await texts(page.locator('[data-testid="digest"] [data-testid="digest-section"] > p'));
  expect(points).toEqual(cardTexts.slice(0, 3));
  const tiles = page.locator('section[aria-label="Latest figures"] [data-testid="tile"]');
  const overview: typeof markets = [];
  for (const tile of (await tiles.all()).slice(0, 5)) {
    overview.push({
      title: (await tile.getAttribute("title")) ?? "",
      value: squeeze(await tile.getByTestId("tile-value").innerText()),
      // the tile shows two changes; the first is the day's
      change: squeeze(await tile.locator("span.text-xs.tabular-nums > span").first().innerText()),
    });
  }
  expect(markets).toEqual(overview);

  // ---- Portfolios, opened as Today links to it (the flagged portfolio): the Day change card
  await page.goto(`/portfolio/portfolios?p=${DEMO}`);
  const card = page.locator('[data-testid="summary"] > div').filter({ hasText: "Day change" });
  await expect(card).toBeVisible({ timeout: 20_000 });
  expect(squeeze(await card.getByTestId("kpi-value").innerText())).toBe(dayChange);
  expect(squeeze(await card.locator("span").last().innerText())).toBe(dayChangePct);

  // ---- the Radar, newest first: Today holds its items of today and yesterday (Tbilisi), six at the most
  await page.goto("/regulatory/radar");
  const rows = page.locator('ul[aria-label="Regulator publications"] > li');
  await expect(rows.first()).toBeVisible({ timeout: 20_000 });
  const all = await rows.evaluateAll((els) => els.map((li) => ({ title: (li.querySelector("a")?.textContent ?? "").replace(/\s+/g, " ").trim(), at: li.querySelector("time")?.getAttribute("datetime") ?? "" })));
  const today = tbilisiDay(new Date());
  const yesterday = tbilisiDay(new Date(Date.now() - 86_400_000));
  const lately = all.filter((r) => [today, yesterday].includes(tbilisiDay(r.at)));
  expect(lately.length, "the fake's fresh items of the last 24 hours").toBeGreaterThanOrEqual(7);
  expect(lately.length, "an older item is on the Radar's first page too").toBeLessThan(all.length);
  expect(radar).toEqual(lately.slice(0, 6).map((r) => r.title));
  for (const at of radarTimes) expect([today, yesterday]).toContain(tbilisiDay(at));
  expect(more).toBe(`${lately.length - 6} more on the Radar.`);
});

test("with no digest today the block says so: the latest one with its date, or none at all", async ({ page }) => {
  await fake({ flag: DEMO });
  await logIn(page);
  // the samples: the newest digest was written in November
  await openToday(page);
  await expect(page.getByTestId("today-digest-stale")).toContainText("No digest yet today");
  await expect(page.getByTestId("today-digest-headline")).toHaveText("Sample digest: stocks edge up while yields ease before payrolls");
  await expect(page.locator('[data-testid="today-digest"] [data-testid="digest-dates"]')).toContainText("written Nov 30");
  // and nothing was published on the Radar today or yesterday
  await expect(page.getByTestId("today-radar")).toContainText("Nothing new on the Radar today or yesterday.");
  await expect(page.locator('[data-testid="today-radar"] ul')).toHaveCount(0);

  await fake({ digest: "none" });
  await openToday(page);
  await expect(page.getByTestId("today-digest")).toContainText("No digest yet today.");
  await expect(page.getByTestId("today-digest-headline")).toHaveCount(0);
  await expect(page.getByTestId("today-digest-link")).toHaveAttribute("href", "/markets/digest");
  // the other blocks are not held back by it
  await expect(page.getByTestId("today-day-change")).toBeVisible();
  await expect(page.locator('[data-testid="today-markets"] [data-testid="key-figure"]')).toHaveCount(5);
});

test("a viewer sees no portfolio block and nothing from a non-shareable source", async ({ page }) => {
  await fake({ role: "viewer", digest: "today", radar: 1, flag: DEMO });
  await logIn(page);
  await openToday(page);
  // the portfolio (flagged by the owner) and the digest are the owner's; the fake's markets (Yahoo) and Radar sources are not shareable
  for (const id of ["portfolio", "digest", "markets", "radar"]) await expect(page.getByTestId(`today-${id}`), id).toHaveCount(0);
  const body = await page.locator("main").innerText();
  for (const word of ["Sample", "Demo portfolio", "Day change", "$", "%"]) expect(body, word).not.toContain(word);
  // the quick links leave the owner-only pages out
  const links = await page.locator('[data-testid="today-links"] a').evaluateAll((els) => els.map((e) => e.getAttribute("href")));
  expect(links).toEqual(["/markets", "/economy/georgia", "/economy/united-states", "/economy/emerging-markets"]);
  expect(await quickLinks(page)).toEqual([["Markets", "Overview"], ["Economy", "Georgia", "United States", "Emerging Markets"]]);
  // and the answer itself, as it left the server, carries none of it either
  const html = await (await page.context().request.get("/")).text();
  expect(html).toContain(">Today</h1>");
  for (const word of ["Sample fresh", "Sample digest", "Demo portfolio", "today-day-change", "key-figure"]) expect(html, word).not.toContain(word);
  // PLAN-0006 T20: the owner's Newsletter tab is not in a viewer's Today — neither its address nor its name, in any letter case
  expect(html.toLowerCase(), "a viewer's Today names no newsletter").not.toContain("newsletter");

  // the same account as the owner, right after: the blocks are back (nothing was kept from the viewer's request)
  await fake({ role: "owner" });
  await openToday(page);
  for (const id of ["portfolio", "digest", "markets", "radar"]) await expect(page.getByTestId(`today-${id}`), id).toBeVisible();
  // and the other way round
  await fake({ role: "viewer" });
  await openToday(page);
  for (const id of ["portfolio", "digest", "markets", "radar"]) await expect(page.getByTestId(`today-${id}`), id).toHaveCount(0);
});

test("an account without a role sees the no-access sentence and no block", async ({ page }) => {
  await fake({ role: "none", digest: "today", radar: 1 });
  await logIn(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Today", exact: true })).toBeVisible();
  await expect(page.getByText("Your account does not have access yet. Please ask the site owner.")).toBeVisible();
  await expect(page.getByTestId("skeleton")).toHaveCount(0);
  for (const id of ["portfolio", "digest", "markets", "radar", "links"]) await expect(page.getByTestId(`today-${id}`), id).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(1);
  // PLAN-0006 T20: nor does the answer name the owner's Newsletter tab, in any letter case
  const html = await (await page.context().request.get("/")).text();
  expect(html).toContain(">Today</h1>");
  expect(html.toLowerCase(), "Today without a role names no newsletter").not.toContain("newsletter");
});

// ---------------------------------------------------------------- "Show on Today" (owner, 2026-12-20 — PLAN-0003 T24)

test("with no portfolio flagged — the state after the migration — there is no portfolio block and the digest spans the row", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fake({ digest: "today", radar: 1 }); // nothing flagged: the fake starts as the migration leaves the table
  await logIn(page);
  await openToday(page);
  await expect(page.getByTestId("today-portfolio")).toHaveCount(0);
  await expect(page.getByTestId("today-day-change")).toHaveCount(0);
  // the owner then sees four blocks, the others untouched
  for (const id of ["digest", "markets", "radar", "links"]) await expect(page.getByTestId(`today-${id}`), id).toBeVisible();
  const row = (await page.getByTestId("today-top").boundingBox())!;
  const digest = (await page.getByTestId("today-digest").boundingBox())!;
  expect(Math.abs(digest.width - row.width), "the digest takes the row's full width").toBeLessThanOrEqual(1);
  // nothing of any portfolio left the server, the first one included
  const html = await (await page.context().request.get("/")).text();
  for (const word of ["today-portfolio", "today-day-change", "Demo portfolio", SELL_PORTFOLIO_NAME]) expect(html, word).not.toContain(word);
  // with a portfolio flagged the digest shares the row again
  await fake({ flag: DEMO });
  await openToday(page);
  await expect(page.getByTestId("today-portfolio")).toBeVisible();
  const beside = (await page.getByTestId("today-digest").boundingBox())!;
  expect(beside.width).toBeLessThan(row.width - 200);
});

test("the control on the Portfolios tab flags a portfolio: Today shows that portfolio's day change, equal to the page's", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await fake({ digest: "today", radar: 1 });
  await logIn(page);
  // the Sell cases portfolio: one sale, a split and a lot without a price basis — the old sum would differ from the page's
  await page.goto(`/portfolio/portfolios?p=${SELL_PORTFOLIO}`);
  const flag = page.getByTestId("today-flag");
  await expect(flag).toHaveAttribute("aria-pressed", "false", { timeout: 20_000 });
  await expect(flag).toHaveText("Show on Today");
  await flag.click();
  await expect(flag).toHaveAttribute("aria-pressed", "true", { timeout: 20_000 });
  await expect(flag).toHaveText("Shown on Today");
  const card = page.locator('[data-testid="summary"] > div').filter({ hasText: "Day change" });
  const pageChange = squeeze(await card.getByTestId("kpi-value").innerText());
  const pagePct = squeeze(await card.locator("span").last().innerText());
  // ZMAIN's last close rose 111 → 115 on the 6 shares still held (+24.00, not +40.00 on the 10 bought); ZDIV and ZSPL
  // moved too; ZNOB (no price basis) is in no total
  expect(pageChange).toMatch(/^\+\$\d+\.\d{2}$/);

  await openToday(page);
  const block = page.getByTestId("today-portfolio");
  await expect(block).toContainText(SELL_PORTFOLIO_NAME);
  expect(squeeze(await page.getByTestId("today-day-change").innerText())).toBe(pageChange);
  expect(squeeze(await page.getByTestId("today-day-change-pct").innerText())).toBe(pagePct);
  await expect(page.getByTestId("today-portfolio-link")).toHaveAttribute("href", `/portfolio/portfolios?p=${SELL_PORTFOLIO}`);

  // one portfolio at a time: the other portfolio's control is not pressed, and flagging it moves the flag
  await page.goto(`/portfolio/portfolios?p=${DEMO}`);
  await expect(flag).toHaveAttribute("aria-pressed", "false", { timeout: 20_000 });
  await flag.click();
  await expect(flag).toHaveAttribute("aria-pressed", "true", { timeout: 20_000 });
  await page.goto(`/portfolio/portfolios?p=${SELL_PORTFOLIO}`);
  await expect(flag).toHaveAttribute("aria-pressed", "false", { timeout: 20_000 });
  await openToday(page);
  await expect(page.getByTestId("today-portfolio")).toContainText("Demo portfolio (sample data)");

  // clearing it: Today has no portfolio block again
  await page.goto(`/portfolio/portfolios?p=${DEMO}`);
  await expect(flag).toHaveAttribute("aria-pressed", "true", { timeout: 20_000 });
  await flag.click();
  await expect(flag).toHaveAttribute("aria-pressed", "false", { timeout: 20_000 });
  await openToday(page);
  await expect(page.getByTestId("today-portfolio")).toHaveCount(0);
});

// Until the page's script runs, a pressed form button makes the browser send the form the plain way, and Next.js answers
// that on a partly prerendered page without the page's beginning: saved, but a blank screen (PLAN-0005 T6).
test("pressing a form's button before the page's script is ready sends nothing and leaves the page standing", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page);
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route(/\/_next\/static\/.*\.js/, async (route) => {
    await held;
    await route.continue();
  });
  const posts: string[] = [];
  page.on("request", (r) => void (r.method() === "POST" && r.url().includes("/portfolio/") && posts.push(r.url())));

  await page.goto(`/portfolio/portfolios?p=${SELL_PORTFOLIO}`, { waitUntil: "commit" });
  const flag = page.getByTestId("today-flag");
  await expect(flag).toBeVisible({ timeout: 20_000 });
  await flag.click({ force: true, noWaitAfter: true }); // as a person presses: whatever state the button is in
  await page.waitForTimeout(1500); // time for a wrongly sent form to be answered
  expect(posts, "nothing is sent before the script is ready").toEqual([]);
  await expect(page.getByRole("heading", { level: 1, name: "Portfolios", exact: true })).toBeVisible();
  // the same for every other button of the page that saves something
  const early = await page.locator('form:not([method="get"]) button[type="submit"]:enabled').allInnerTexts();
  expect(early, "buttons that could be pressed too early").toEqual([]);

  release();
  await expect(flag).toBeEnabled({ timeout: 20_000 });
  await flag.click();
  await expect(flag).toHaveAttribute("aria-pressed", "true", { timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Add lot" })).toBeEnabled();
});

for (const [width, height, mobile] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });
    test(`screenshots of Today with the Sell cases portfolio flagged at ${width} px, light and dark`, async ({ page }) => {
      test.setTimeout(120_000);
      const shots = ".tmp/night2/p2c/c5";
      mkdirSync(shots, { recursive: true });
      await fake({ digest: "today", radar: 1, flag: SELL_PORTFOLIO });
      await logIn(page);
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await openToday(page);
        await expect(page.getByTestId("today-day-change")).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
        await page.screenshot({ path: `${shots}/today-sell-${width}-${scheme}.png`, fullPage: true });
        await page.getByTestId("today-portfolio").screenshot({ path: `${shots}/today-block-sell-${width}-${scheme}.png` });
      }
      await fake({ flag: "none" });
      await page.emulateMedia({ colorScheme: "light" });
      await openToday(page);
      await page.screenshot({ path: `${shots}/today-none-flagged-${width}-light.png`, fullPage: true });
    });
  });
}

test("Today opens with few database reads and no outside call", async ({ page }) => {
  await fake({ digest: "today", radar: 1, flag: DEMO });
  await logIn(page);
  // login lands on Today: let that render read to its end, or its last reads would be counted below
  await expect(page.getByTestId("today-links")).toBeVisible({ timeout: 20_000 });
  await page.goto("about:blank"); // nothing prefetches while the request below is counted
  await fetch(`${FAKE_URL}/__fake/counts`, { method: "POST" });
  const answer = await page.context().request.get("/");
  expect(answer.status()).toBe(200);
  expect(await answer.text()).toContain('data-testid="today-day-change"');
  const counts = (await (await fetch(`${FAKE_URL}/__fake/counts`)).json()) as { rest: number; yahoo: number; nbg: number; french: number; detail: Record<string, number> };
  console.log(`Today: ${counts.rest} database calls for one request of /\n${Object.entries(counts.detail).map(([k, n]) => `  ${n} × ${k}`).join("\n")}`);
  expect(counts.yahoo + counts.nbg + counts.french, "outside calls").toBe(0);
  expect(counts.rest).toBeGreaterThan(0);
  expect(counts.rest, "database calls for one request of /").toBeLessThanOrEqual(20);
});
