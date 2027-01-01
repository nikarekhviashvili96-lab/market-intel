// SPEC-0018 step A, part A1 (PLAN-0005) — the menu and its addresses, against the production build and the fake Supabase.
//   AC-1820 "old addresses lead to the new pages in one step": signed in and signed out, the first answer is a permanent
//           redirect straight to the final address, with everything else after "?" kept; the bare address of a section
//           leads a reader, for now, to the first tab they see, and is "not found" for one who sees none.
import { request } from "node:http";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { SITE_URL } from "../playwright.config";
import { FAKE_URL, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

/** Who the database says the session is. */
const be = (role: "owner" | "viewer" | "none") => fetch(`${FAKE_URL}/__fake/today?role=${role}`, { method: "POST" });

/** The five countries of Economy's third tab have figures (made up; e2e/fake-supabase.ts): without them the tab's address
 *  is "not found", which e2e/economy-group.spec.ts checks. */
const emerging = (on: 0 | 1) => fetch(`${FAKE_URL}/__fake/economy?emerging=${on}`, { method: "POST" });
test.beforeEach(async ({ page }) => {
  // an invented company has no logo, and no test may ask an outside service for it (as in e2e/companies.spec.ts)
  await page.route("**/_next/image?*", (route) => route.abort());
  await emerging(1);
});

test.afterEach(async () => {
  await emerging(0);
  await be("owner");
});

async function fillLogin(page: Page) {
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

async function logIn(page: Page) {
  await page.goto("/login");
  await fillLogin(page);
}

const PERMANENT = [301, 308];
const TEMPORARY = [302, 307];

/** One answer of the site, its redirect not followed: the status, and where it leads as path and query. A redirect to
 *  another origin is shown whole, so it can never pass for one of the site's own. */
async function first(api: APIRequestContext, address: string, baseURL: string) {
  const r = await api.get(address, { maxRedirects: 0 });
  const location = r.headers().location;
  if (location === undefined) return { status: r.status(), to: null };
  const u = new URL(location, baseURL);
  return { status: r.status(), to: u.origin === new URL(baseURL).origin ? u.pathname + u.search : u.href };
}

/** [old address, where it leads for good] */
const MOVED: [string, string][] = [
  ["/markets/news", "/news/global"],
  ["/markets/news?c=x&page=2", "/news/global?c=x&page=2"],
  ["/markets/news?region=ai&c=x&page=2", "/news/ai?c=x&page=2"],
  ["/markets/news?region=georgia", "/news/georgia"],
  ["/markets/news?region=zz", "/news/global"],
  ["/markets/news?region=", "/news/global"],
  ["/markets/news?region=ai&region=georgia", "/news/global"],
  ["/markets/radar", "/regulatory/radar"],
  ["/markets/radar?x=1", "/regulatory/radar?x=1"],
  // SPEC-0017's three
  ["/markets/us-economy", "/economy/united-states"],
  ["/markets/georgia", "/economy/georgia"],
  ["/georgia?x=1", "/economy/georgia?x=1"],
];

test("old addresses lead to the new pages in one step, signed in and signed out", async ({ page, playwright, baseURL }) => {
  test.setTimeout(120_000);
  await logIn(page);
  const signedOut = await playwright.request.newContext({ baseURL });
  for (const [who, api] of [["signed in", page.context().request], ["signed out", signedOut]] as const) {
    for (const [old, now] of MOVED) {
      const one = await first(api, old, baseURL!);
      expect(PERMANENT, `${who} ${old}: a permanent redirect, got ${one.status}`).toContain(one.status);
      expect(one.to, `${who} ${old}`).toBe(now);
      // no second redirect: signed in, the page itself; signed out, only the login stands before it
      const two = await first(api, now, baseURL!);
      expect(two, `${who} ${now}`).toEqual(who === "signed in" ? { status: 200, to: null } : { status: 307, to: "/login" });
    }
  }
  await signedOut.dispose();

  // an old Radar bookmark in the browser opens the Radar with its filter
  await page.goto("/markets/radar?i=fdic");
  expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe("/regulatory/radar?i=fdic");
  await expect(page.getByTestId("radar-count")).toHaveText("2 publications", { timeout: 30_000 });
});

/** One raw request, its path and headers sent exactly as written (a browser or a client library would tidy them). */
const raw = (path: string, headers: Record<string, string> = {}) =>
  new Promise<{ status: number; location: string | undefined }>((resolve, reject) => {
    const { hostname, port } = new URL(SITE_URL);
    request({ hostname, port, path, headers }, (r) => {
      r.resume();
      resolve({ status: r.statusCode ?? 0, location: r.headers.location });
    })
      .on("error", reject)
      .end();
  });

test("old addresses are no way to another site: hostile paths, values and host headers", async () => {
  const PAGES = ["/news/global", "/news/ai", "/news/georgia"];
  const own = (location: string) => new URL(location, SITE_URL);
  for (const query of ["?region=https://evil.example", "?region=//evil.example", "?region=%2F%2Fevil.example", "?region=ai&next=//evil.example", "?//evil.example"]) {
    const r = await raw(`/markets/news${query}`);
    expect(r.status, query).toBe(308);
    expect(own(r.location!).origin, `${query}: ${r.location}`).toBe(SITE_URL);
    expect(PAGES, `${query}: ${r.location}`).toContain(own(r.location!).pathname);
  }
  // an address that only looks like the old one: no redirect at all, or one that stays on the site
  for (const path of ["//evil.example/markets/news", "//evil.example/markets/news?region=ai", "/\\evil.example/markets/news", "/markets/news/..//evil.example"]) {
    const r = await raw(path);
    if (r.location !== undefined) expect(own(r.location).origin, `${path}: ${r.status} ${r.location}`).toBe(SITE_URL);
  }
  // a foreign Host header
  for (const headers of [{ host: "evil.example" }, { "x-forwarded-host": "evil.example" }] as Record<string, string>[]) {
    const r = await raw("/markets/news?region=ai", headers);
    if (r.location !== undefined) expect(own(r.location).origin + own(r.location).pathname, `${JSON.stringify(headers)}: ${r.status} ${r.location}`).toBe(`${SITE_URL}/news/ai`);
  }
});

test("a signed-out visitor with an old Radar bookmark meets the login; signed in as a viewer, the Radar is what a viewer gets today", async ({ page }) => {
  await be("viewer");
  const steps: string[] = [];
  page.on("response", (r) => {
    if (r.request().isNavigationRequest()) steps.push(new URL(r.url()).pathname);
  });
  await page.goto("/markets/radar?i=fdic");
  expect(steps).toEqual(["/markets/radar", "/regulatory/radar", "/login"]);
  await fillLogin(page);
  await page.goto("/markets/radar?i=fdic");
  expect(new URL(page.url()).pathname).toBe("/regulatory/radar");
  // no Radar source is shareable: the page's frame, and not one publication
  await expect(page.getByRole("heading", { level: 1, name: "Radar", exact: true })).toBeVisible();
  await expect(page.getByText("No publications have been loaded yet.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("list", { name: "Regulator publications" })).toHaveCount(0);
});

test("a section's bare address leads to the first tab the reader sees, for now; not found for one who sees none", async ({ page, playwright, baseURL }) => {
  test.setTimeout(120_000);
  await logIn(page);
  const api = page.context().request;
  for (const [bare, tab] of [["/news", "/news/global"], ["/regulatory", "/regulatory/radar"], ["/economy", "/economy/georgia"]] as const) {
    const one = await first(api, bare, baseURL!);
    expect(TEMPORARY, `the owner, ${bare}: a temporary redirect, got ${one.status}`).toContain(one.status);
    expect(one.to, `the owner, ${bare}`).toBe(tab);
  }
  await page.goto("/news");
  expect(new URL(page.url()).pathname).toBe("/news/global");
  await expect(page.getByTestId("news-donut").first()).toBeVisible({ timeout: 30_000 });

  // a viewer sees no tab of News or Regulatory, an account without a role sees none at all
  for (const role of ["viewer", "none"] as const) {
    await be(role);
    for (const bare of ["/news", "/regulatory"]) expect(await first(api, bare, baseURL!), `${role}, ${bare}`).toEqual({ status: 404, to: null });
  }
  await be("owner");

  const signedOut = await playwright.request.newContext({ baseURL });
  for (const bare of ["/news", "/regulatory"]) expect(await first(signedOut, bare, baseURL!), `signed out, ${bare}`).toEqual({ status: 307, to: "/login" });
  await signedOut.dispose();
});

test("an address that names no region of the News is not found", async ({ page }) => {
  await logIn(page);
  await page.goto("/news/mars");
  await expect(page.getByText("could not be found")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("news-donut")).toHaveCount(0);
});

// ---- PLAN-0005 T4a–T5: the menu itself (AC-1817, AC-1819, AC-1821) ----

// the owner's order of 2026-12-26 (design/OWNER-ORDER-2026-12-26.md): "Order: News, Markets, Economy, Regulatory, Portfolio"; of 2026-12-30: "Companies" is the last
const SIX = ["News", "Markets", "Economy", "Regulatory", "Portfolio", "Companies"];
const sections = (page: Page) => page.getByRole("navigation", { name: "Sections" });
const sectionNames = (page: Page) => sections(page).getByRole("link").allInnerTexts();
const currentSection = (page: Page) => sections(page).locator('[aria-current="page"]').allInnerTexts();

/** The tabs of each section as the owner sees them. */
const TABS: Record<string, [string, string][]> = {
  Markets: [["/markets", "Overview"], ["/markets/digest", "Digest"], ["/markets/weekly", "Weekly"]],
  Economy: [["/economy/georgia", "Georgia"], ["/economy/united-states", "United States"], ["/economy/euro-area", "Euro area"], ["/economy/united-kingdom", "United Kingdom"], ["/economy/japan", "Japan"], ["/economy/emerging-markets", "Emerging Markets"]],
  News: [["/news/global", "Global"], ["/news/investing", "Investing"], ["/news/ai", "AI"], ["/news/georgia", "Georgia"]],
  Regulatory: [["/regulatory/radar", "Radar"], ["/regulatory/newsletter", "Newsletter"], ["/regulatory/research", "Research"]], // Research: the owner's order of 2026-12-28
  Portfolio: [["/portfolio", "Watchlist"], ["/portfolio/portfolios", "Portfolios"], ["/portfolio/analytics", "Analytics"]],
  Companies: [["/companies", "Companies"], ["/companies/compare", "Compare"], ["/companies/valuation", "Valuation"]],
};
/** A section's tab row is a navigation landmark with the section's name. */
const tabRow = (page: Page, section: string) => page.getByRole("navigation", { name: section, exact: true });

/** The page with its data: the menu for this reader has arrived and no placeholder is left. */
async function settled(page: Page, address: string) {
  await page.goto(address);
  await expect(page.getByTestId("skeleton")).toHaveCount(0, { timeout: 30_000 });
  await page.waitForLoadState("networkidle");
}

/** What a page's raw answer says of the sections a viewer does not see: their names as a text or a value of their own,
 *  and addresses of theirs. Both in the HTML and in the data React reads from it (where a quote is written \"). */
const hiddenIn = (text: string) => [
  ...(text.match(/[">](?:News|Regulatory|Portfolio|Digest|Weekly|Radar|Newsletter|Research|Watchlist|Portfolios|Analytics|Companies)(?=[\\"<])/g) ?? []),
  ...(text.match(/"\/(?:news|regulatory|portfolio|company|companies|markets\/digest|markets\/weekly)(?=[/"\\?])/g) ?? []),
];

test.describe("the menu at 1440 px", () => {
  test.use({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false });

  test("six sections, the logo is home", async ({ page }) => {
    test.setTimeout(180_000);
    await logIn(page);
    for (const [address, section] of [
      ["/", null],
      ["/markets", "Markets"],
      ["/series/DGS10", "Markets"],
      ["/economy/georgia", "Economy"],
      ["/news/ai", "News"],
      ["/regulatory/radar", "Regulatory"],
      ["/portfolio", "Portfolio"],
      ["/company/MSFT", "Portfolio"],
      ["/companies/ZZTOOL", "Companies"],
      ["/account/password", null],
    ] as const) {
      await settled(page, address);
      await expect.poll(() => sectionNames(page), `${address}: the sections in order`).toEqual(SIX);
      expect(await currentSection(page), `${address}: the current section`).toEqual(section === null ? [] : [section]);
      const header = page.locator("body > header");
      await expect(header.getByRole("link", { name: "Today", exact: true }), `${address}: no item "Today"`).toHaveCount(0);
      await expect(header.locator('a[href="/"]'), `${address}: the logo alone leads home`).toHaveCount(1);
    }
    // the tab rows: the section's own tabs in order, the open one marked; one tab only — no row
    for (const [section, tabs] of Object.entries(TABS)) {
      for (const [address, name] of tabs) {
        await settled(page, address);
        const row = tabRow(page, section);
        if (tabs.length === 1) {
          await expect(row, `${section}: one tab, no row`).toHaveCount(0);
        } else {
          expect(await row.getByRole("link").allInnerTexts(), `${address}: the row`).toEqual(tabs.map(([, n]) => n));
          expect(await row.locator('[aria-current="page"]').allInnerTexts(), `${address}: the open tab`).toEqual([name]);
        }
        const others = Object.keys(TABS).filter((s) => s !== section);
        for (const other of others) await expect(tabRow(page, other), `${address}: no row of ${other}`).toHaveCount(0);
        await expect(page.getByRole("navigation", { name: "Region" }), `${address}: no second row of regions`).toHaveCount(0);
      }
    }
    await page.goto("/regulatory/radar");
    await expect(page.getByRole("heading", { level: 1, name: "Radar", exact: true }), "Regulatory shows the Radar").toBeVisible();
    // the logo opens the home page; its top reads "Today" and today's date
    await page.locator("body > header").locator('a[href="/"]').click();
    await page.waitForURL((u) => u.pathname === "/");
    await expect(page.getByRole("heading", { level: 1, name: "Today", exact: true })).toBeVisible();
    await expect(page.getByTestId("today-date")).toBeVisible();
    // each button opens its section's first tab in one step
    for (const [name, address] of [["News", "/news/global"], ["Regulatory", "/regulatory/radar"], ["Economy", "/economy/georgia"], ["Portfolio", "/portfolio"], ["Companies", "/companies"], ["Markets", "/markets"]] as const) {
      await sections(page).getByRole("link", { name, exact: true }).click();
      await page.waitForURL((u) => u.pathname === address);
      await expect.poll(() => currentSection(page), `after a click on ${name}`).toEqual([name]);
    }
  });

  test("what a viewer sees of the menu", async ({ page }) => {
    test.setTimeout(180_000);
    await be("viewer");
    await logIn(page);
    const api = page.context().request;
    for (const address of ["/", "/markets", "/economy/georgia", "/account/password"]) {
      await settled(page, address);
      expect(await sectionNames(page), `a viewer on ${address}`).toEqual(["Markets", "Economy"]);
      await expect(tabRow(page, "Markets"), `a viewer on ${address}: Markets has one tab, no row`).toHaveCount(0);
    }
    // the home page has no list of links of its own any more (SPEC-0023 REQ-2301)
    await settled(page, "/");
    await expect(page.getByTestId("today-footer")).toBeVisible();
    await expect(page.locator('nav[aria-label="Quick links"], [data-testid="today-links"]')).toHaveCount(0);
    await settled(page, "/economy/georgia");
    expect(await tabRow(page, "Economy").getByRole("link").allInnerTexts(), "Economy's tabs are everyone's").toEqual(["Georgia", "United States", "Emerging Markets"]);
    // a viewer who types a hidden tab's address gets the page as before, and no row that names its neighbours
    for (const [address, section] of [["/news/global", "News"], ["/markets/digest", "Markets"], ["/portfolio", "Portfolio"]] as const) {
      await settled(page, address);
      await expect(tabRow(page, section), `a viewer on ${address}`).toHaveCount(0);
    }
    // Companies answers a viewer "not found", on each of its addresses and with no word of the section around it
    for (const address of ["/companies", "/companies/ZZTOOL", "/companies/compare", "/companies/valuation", "/companies/ZZFORG/valuation"]) {
      await settled(page, address);
      await expect(page.getByText("could not be found"), `a viewer on ${address}`).toBeVisible();
      expect(await sectionNames(page), `a viewer on ${address}`).toEqual(["Markets", "Economy"]);
      await expect(tabRow(page, "Companies"), `a viewer on ${address}: no row`).toHaveCount(0);
      expect((await (await api.get(address)).text()).match(/[">](?:Companies|Compare|Valuation)(?=[\\"<])/g) ?? [], `${address}: the raw answer`).toEqual([]);
    }
    // the answer as it left the server, the parts before and after the role arrived alike
    for (const address of ["/account/password", "/markets", "/series/DGS10", "/"]) {
      const html = await (await api.get(address)).text();
      expect(html, `${address}: the menu is in the answer`).toContain(">Economy<");
      expect(hiddenIn(html), `${address}: the raw answer names nothing hidden`).toEqual([]);
    }
    // a country page has a news block of its own, headed "Important news" (PLAN-0005 T8, T10). A page with a news list
    // keeps that list's one link to all of its news for every reader — it is an item of the "before" record, which a
    // viewer's page keeps whole until part A3 (SPEC-0018 REQ-1802); a page without one says so in a sentence, and its
    // link to News is drawn only for a reader whose menu has News. The menu adds nothing to either.
    for (const [address, links] of [["/economy/georgia", 1], ["/economy/united-states", 0]] as const) {
      const html = await (await api.get(address)).text();
      expect(html, `${address}: the tab row is in the answer`).toContain(">United States<");
      // every News address in the answer, whole (in the HTML or in the data React reads from it): only the page's own
      // news list's, exactly — no other address of News, and nothing else hidden
      const newsAddresses = [...new Set((html.match(/"\/news(?=[/"\\?])[^"\\]*/g) ?? []).map((found) => found.slice(1)))];
      expect(newsAddresses, `${address}: the News addresses in the raw answer`).toEqual(links ? ["/news/georgia"] : []);
      expect(hiddenIn(html).filter((found) => found !== '"/news'), `${address}: the raw answer names nothing else hidden`).toEqual([]);
      const hrefs = (html.match(/<a [^>]*href="\/news[^"]*"/g) ?? []).map((a) => /href="([^"]*)"/.exec(a)?.[1]);
      expect(hrefs, `${address}: links to its own news`).toEqual(links ? ["/news/georgia"] : []);
    }
    // nor do the scripts a viewer's page loads carry a hidden section
    await settled(page, "/markets");
    const scripts = await page.locator("script[src]").evaluateAll((els) => els.map((e) => (e as HTMLScriptElement).src));
    expect(scripts.length).toBeGreaterThan(3);
    for (const src of scripts) expect(hiddenIn(await (await api.get(src)).text()), `${src}: names nothing hidden`).toEqual([]);

    // an account without a role has no menu
    await be("none");
    for (const address of ["/", "/markets", "/account/password"]) {
      await settled(page, address);
      await expect(sections(page), `no role, ${address}`).toHaveCount(0);
    }

    // the owner has all six, and the search above does find them in the owner's answer
    await be("owner");
    await settled(page, "/account/password");
    expect(await sectionNames(page), "the owner").toEqual(SIX);
    const found = hiddenIn(await (await api.get("/account/password")).text()).join(" ");
    for (const word of [">News", ">Regulatory", ">Portfolio", ">Companies", '"/companies', '"/news', '"/regulatory', '"/portfolio']) expect(found, `the search finds ${word}`).toContain(word);
  });
});

/** The menu as it stands on screen: the one shown navigation "Sections" and its buttons, where the header ends, and
 *  where the page's own content ends. A name is cut when its text is wider than its button or leaves it. */
const menuOnScreen = (page: Page) =>
  page.evaluate(() => {
    const box = (e: Element | Range) => {
      const { left, right, top, bottom, width, height } = e.getBoundingClientRect();
      return { left, right, top, bottom, width, height };
    };
    const navs = [...document.querySelectorAll<HTMLElement>('nav[aria-label="Sections"]')].filter((n) => n.getClientRects().length > 0);
    const header = document.querySelector("body > header")!;
    // (checkVisibility: what stands inside a closed disclosure is
    // not drawn and takes no room, but the browser still reports a box for it, far below the page's end)
    const shown = [...document.querySelectorAll<HTMLElement>("main *")].filter((e) => e.getClientRects().length > 0 && e.checkVisibility() && getComputedStyle(e).visibility !== "hidden" && !e.closest(".sr-only"));
    return {
      width: document.documentElement.clientWidth,
      height: window.innerHeight,
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      navs: navs.map((n) => ({ ...box(n), fixed: getComputedStyle(n).position === "fixed", inHeader: header.contains(n) })),
      headerBottom: box(header).bottom,
      contentBottom: Math.max(...shown.map((e) => box(e).bottom)),
      buttons: navs.flatMap((n) => [...n.querySelectorAll<HTMLElement>("a")]).map((a) => {
        const text = document.createRange();
        text.selectNodeContents(a);
        const t = box(text);
        const b = box(a);
        return { name: a.textContent ?? "", ...b, text: { left: t.left, right: t.right }, whole: t.left >= b.left - 0.5 && t.right <= b.right + 0.5 && a.scrollWidth <= a.clientWidth, current: a.getAttribute("aria-current") };
      }),
    };
  });

const SCREENS = "test-results/screens";

test.describe("the menu at 375 px", () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

  /** The bar at the bottom, whole, with exactly these names; nothing of the sections in the header. */
  async function bar(page: Page, where: string, names: string[], inset = 0) {
    const m = await menuOnScreen(page);
    const seen = JSON.stringify(m);
    expect(m.navs.map((n) => [n.fixed, n.inHeader]), `${where}: one menu, fixed, outside the header — ${seen}`).toEqual([[true, false]]);
    expect(Math.abs(m.navs[0].bottom - m.height), `${where}: the bar ends where the screen ends — ${seen}`).toBeLessThanOrEqual(1);
    expect(m.buttons.map((b) => b.name), `${where}: the sections in order`).toEqual(names);
    for (const b of m.buttons) {
      expect(b.width, `${where}: ${b.name} is 44 px wide — ${seen}`).toBeGreaterThanOrEqual(44);
      expect(b.height, `${where}: ${b.name} is 44 px high — ${seen}`).toBeGreaterThanOrEqual(44);
      expect(b.left >= 0 && b.right <= m.width && b.top >= 0, `${where}: ${b.name} is inside the screen — ${seen}`).toBe(true);
      expect(b.bottom, `${where}: ${b.name} lies above the phone's own area — ${seen}`).toBeLessThanOrEqual(m.height - inset);
      expect(b.whole, `${where}: the name ${b.name} is not cut — ${seen}`).toBe(true);
      expect(Math.min(b.text.left - b.left, b.right - b.text.right), `${where}: the name ${b.name} keeps clear of its button's edge — ${seen}`).toBeGreaterThanOrEqual(2);
      // equal widths while every name fits its share; with six names on a phone the longer ones take what the short ones leave
      if (names.length < 6) expect(Math.abs(b.width - m.buttons[0].width), `${where}: equal widths — ${seen}`).toBeLessThanOrEqual(1);
    }
    m.buttons.slice(1).forEach((b, i) => expect(b.text.left - m.buttons[i].text.right, `${where}: ${m.buttons[i].name} and ${b.name} stand apart — ${seen}`).toBeGreaterThanOrEqual(4.5));
    expect(m.sideways, `${where}: the page scrolls sideways by, px`).toBeLessThanOrEqual(0);
    return m;
  }

  /** Scrolled to its end, the page's last element lies wholly above the bar. */
  async function endIsClear(page: Page, where: string) {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(200);
    const m = await menuOnScreen(page);
    expect(m.contentBottom, `${where}: the page's last line is above the bar — ${JSON.stringify(m)}`).toBeLessThanOrEqual(m.navs[0].top);
    await page.evaluate(() => window.scrollTo(0, 0));
  }

  test("a bar at the bottom of a phone", async ({ page }) => {
    test.setTimeout(240_000);
    // no bar where there is no menu
    for (const address of ["/login", "/auth/confirm"]) {
      await page.goto(address);
      await page.waitForLoadState("networkidle");
      await expect(page.locator('nav[aria-label="Sections"]'), `${address}: no menu`).toHaveCount(0);
      expect((await menuOnScreen(page)).sideways, address).toBeLessThanOrEqual(0);
    }
    await logIn(page);
    for (const [address, section] of [
      ["/", null],
      ["/markets", "Markets"],
      ["/series/DGS10", "Markets"],
      ["/economy/georgia", "Economy"],
      ["/news/ai", "News"],
      ["/regulatory/radar", "Regulatory"],
      ["/portfolio", "Portfolio"],
      ["/company/MSFT", "Portfolio"],
      ["/companies/ZZTOOL", "Companies"],
      ["/account/password", null],
    ] as const) {
      await settled(page, address);
      const m = await bar(page, address, SIX);
      expect(m.buttons.filter((b) => b.current === "page").map((b) => b.name), `${address}: the current one`).toEqual(section === null ? [] : [section]);
      if (section !== null && TABS[section].length > 1 && TABS[section].some(([a]) => a === address)) {
        const row = (await tabRow(page, section).boundingBox())!;
        expect(row.y, `${address}: the section's tabs are at the top, under the header`).toBeGreaterThanOrEqual(m.headerBottom);
        // (Economy's countries stand under the title's photo band since the owner's order of 2026-12-28, D-742: the
        // band's 120 px and a gap of 8 come between the header and the row)
        expect(row.y - m.headerBottom, `${address}: the section's tabs are at the top, under the header`).toBeLessThan(section === "Economy" ? 130 : 60);
      }
      await endIsClear(page, address);
      if (["/", "/news/ai"].includes(address)) {
        for (const scheme of ["light", "dark"] as const) {
          await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, scheme);
          await page.waitForTimeout(400); // the colours move over a moment
          await page.screenshot({ path: `${SCREENS}/menu-bar${address.replaceAll("/", "-")}-375-${scheme}.png` });
        }
      }
      // with the phone's own area below it: the buttons lie above that area, and the last line still clears the bar
      await page.evaluate(() => document.documentElement.style.setProperty("--safe-bottom", "34px"));
      await bar(page, `${address}, 34 px inset`, SIX, 34);
      await endIsClear(page, `${address}, 34 px inset`);
    }
    // the bar leads: a tap opens the section
    await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Regulatory" }).tap();
    await page.waitForURL((u) => u.pathname === "/regulatory/radar");
    await expect.poll(() => currentSection(page)).toEqual(["Regulatory"]);

    // the browser is told to give the page the whole screen, or the inset would always be 0
    expect(await page.locator('meta[name="viewport"]').getAttribute("content")).toContain("viewport-fit=cover");
  });

  test("the owner's six stand whole on the narrowest phone, 320 px, and Companies is open on its pages", async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 320, height: 640 });
    await logIn(page);
    for (const [address, tab] of [["/companies", "Companies"], ["/companies/ZZTOOL", "Companies"], ["/companies/compare", "Compare"], ["/companies/valuation", "Valuation"], ["/companies/ZZFORG/valuation", "Valuation"]] as const) {
      for (const width of [320, 360, 375]) {
        await page.setViewportSize({ width, height: 640 });
        await settled(page, address);
        const m = await bar(page, `${address} at ${width} px`, SIX);
        expect(m.buttons.filter((b) => b.current === "page").map((b) => b.name), address).toEqual(["Companies"]);
        const size = await sections(page).getByRole("link").first().evaluate((a) => parseFloat(getComputedStyle(a).fontSize));
        expect(size, `${width} px: the names' size`).toBeGreaterThanOrEqual(width < 375 ? 11 : 12);
        const row = tabRow(page, "Companies");
        expect(await row.getByRole("link").allInnerTexts(), address).toEqual(["Companies", "Compare", "Valuation"]);
        expect(await row.locator('[aria-current="page"]').allInnerTexts(), address).toEqual([tab]);
        for (const box of await row.getByRole("link").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(box, `${address}: a tab is a 44 px target`).toBeGreaterThanOrEqual(44);
        for (const scheme of ["light", "dark"] as const) {
          await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, scheme);
          await page.screenshot({ path: `${SCREENS}/menu-six${address.replaceAll("/", "-")}-${width}-${scheme}.png` });
        }
      }
      await endIsClear(page, address);
    }
  });

  test("a viewer's bar holds the two sections they see; no role, no bar", async ({ page }) => {
    await be("viewer");
    await logIn(page);
    for (const address of ["/", "/markets", "/economy/georgia"]) {
      await settled(page, address);
      await bar(page, `a viewer on ${address}`, ["Markets", "Economy"]);
      await expect(tabRow(page, "Markets"), `a viewer on ${address}: Markets has one tab, no row`).toHaveCount(0);
      await endIsClear(page, `a viewer on ${address}`);
    }
    await be("none");
    await settled(page, "/markets");
    await expect(page.locator('nav[aria-label="Sections"]'), "no role, no menu").toHaveCount(0);
  });
});

for (const width of [640, 700, 768, 1024, 1440]) {
  test(`from 640 px up the six names stand whole in the header and there is no bar: ${width} px`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await context.newPage();
    await logIn(page);
    await settled(page, "/markets");
    const m = await menuOnScreen(page);
    const seen = JSON.stringify(m);
    expect(m.navs.map((n) => [n.fixed, n.inHeader]), `one menu, in the header — ${seen}`).toEqual([[false, true]]);
    expect(m.buttons.map((b) => b.name)).toEqual(SIX);
    for (const b of m.buttons) expect(b.whole && b.left >= m.navs[0].left - 0.5 && b.right <= m.navs[0].right + 0.5, `${b.name} is whole in its row — ${seen}`).toBe(true);
    expect(m.sideways).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${SCREENS}/menu-header-${width}.png`, clip: { x: 0, y: 0, width, height: 200 } });
    await context.close();
  });
}

// ---- PLAN-0005 T6: the open section's button changes colour at once ----
// CI run 51392325423: the accessibility scan of News → Georgia, reached by a click from the Economy section, found
// `color-contrast` on the section button "News". The button had just become the open one and its colours were fading
// from the plain look to the filled one (150 ms): half-way the text and the background are nearly the same grey. So
// the section buttons do not fade. Read in the page itself, at the moment `aria-current` changes and 75 ms later.

type Look = { color: string; background: string; running: number };
type Change = { name: string; current: string | null; at: Look; later: Look | null };

/** A CSS colour as the browser reports it, as red, green and blue of 0–255. */
const rgb = (css: string) => {
  const n = (css.match(/-?[\d.]+(?:e-?\d+)?/g) ?? []).map(Number);
  return (css.startsWith("color(") ? n.slice(0, 3).map((v) => v * 255) : n.slice(0, 3)) as [number, number, number];
};
/** The WCAG contrast of a text on its background. */
const contrast = (look: Look) => {
  const light = (css: string) => {
    const [r, g, b] = rgb(css).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [a, b] = [light(look.color), light(look.background)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
};

for (const [width, height, mobile] of [[375, 812, true], [1440, 900, false]] as const) {
  for (const scheme of ["light", "dark"] as const) {
    test(`a section button that opens or closes changes colour at once, no fade: ${width} px, ${scheme}`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile, colorScheme: scheme });
      const page = await context.newPage();
      await logIn(page);
      await settled(page, "/economy/georgia");
      await expect.poll(() => currentSection(page)).toEqual(["Economy"]);
      // watch the buttons on screen: what each looks like the moment it becomes or stops being the open one, and 75 ms on
      await page.evaluate(() => {
        // Since the owner's order of 2026-12-26 ("Section items are plain text; the open one is filled with the accent")
        // an item that is not open has no fill of its own: its text stands on what is behind it — the bar or the
        // header, both in the page's colour. So the background the contrast is measured against is the item's own
        // fill, or, when it has none, the first solid one behind it (the header's own is the page's colour made partly
        // see-through, over the page). The 4.5:1 below is unchanged.
        const solid = (css: string) => /^rgb\(/.test(css) || (/^color\(/.test(css) && !css.includes("/"));
        const ground = (e: HTMLElement) => {
          for (let n: HTMLElement | null = e; n; n = n.parentElement) {
            const fill = getComputedStyle(n).backgroundColor;
            if (solid(fill)) return fill;
          }
          return getComputedStyle(document.body).backgroundColor;
        };
        const look = (a: HTMLElement) => {
          const s = getComputedStyle(a);
          return { color: s.color, background: ground(a), running: a.getAnimations().length };
        };
        const seen: unknown[] = [];
        (window as unknown as { seen: unknown[] }).seen = seen;
        new MutationObserver((records) => {
          for (const r of records) {
            const a = r.target as HTMLElement;
            if (!a.closest('nav[aria-label="Sections"]') || a.getClientRects().length === 0) continue;
            const change = { name: a.textContent, current: a.getAttribute("aria-current"), at: look(a), later: null as unknown };
            seen.push(change);
            setTimeout(() => { change.later = look(a); }, 75);
          }
        }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["aria-current"] });
      });
      // a move inside the site from one section to another: the header and the bar stay, two buttons change
      await sections(page).getByRole("link", { name: "News", exact: true }).click();
      await page.waitForURL((u) => u.pathname === "/news/global");
      const changes = () => page.evaluate(() => (window as unknown as { seen: Change[] }).seen);
      await expect.poll(async () => (await changes()).filter((c) => c.later !== null).length).toBe(2);
      const seen = await changes();
      expect(seen.map((c) => [c.name, c.current]).sort(), JSON.stringify(seen)).toEqual([["Economy", null], ["News", "page"]]);
      for (const c of seen) {
        const what = `${c.name} at ${width} px, ${scheme} — ${JSON.stringify(c)}`;
        expect(c.at.running, `${what}: no colour is on its way`).toBe(0);
        expect([c.at.color, c.at.background], `${what}: the colours are the final ones at once`).toEqual([c.later!.color, c.later!.background]);
        expect(contrast(c.at), `${what}: the contrast at the moment of the change`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(c.later!), `${what}: the contrast 75 ms later`).toBeGreaterThanOrEqual(4.5);
      }
      await context.close();
    });
  }
}
