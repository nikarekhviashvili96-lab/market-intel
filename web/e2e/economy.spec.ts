// SPEC-0017 — the Economy section's country pages, /economy/<country>, drawn by one template from each country's
// entry (lib/economy/countries.ts).
//   AC-1703 "nothing lost": everything the record of the old page holds (tests/fixtures/economy-before.json, written
//            from the old pages before the move) is on the new page — in all four states of the record;
//   AC-1704 "nothing added": the new page holds no figure, chart, headline, credit line, link or text that is not in
//            the record, except the block headings and the two plain lines with their one link;
//   AC-1706 "an empty block says so";  AC-1702 (part): a country that is not in the list is "not found".
// The record holds each text's shape (e2e/economy-record.ts: the sample data moves with the calendar). While the old
// pages still exist, each check also reads the old page in the same run and compares every exact value with it.
import { readFileSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { ALLOWED_NEW, collect, enter, items, leave, missing, open, shape, STATE_NAMES, type OldPage, type PageRecord, type StateName } from "./economy-record";
import { FAKE_URL, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const BEFORE = (JSON.parse(readFileSync(path.resolve(__dirname, "../tests/fixtures/economy-before.json"), "utf-8")) as {
  states: Record<StateName, Record<OldPage, PageRecord>>;
}).states;

/** Each country page, the old page it replaces, and its blocks in order. */
const COUNTRIES: { name: string; path: string; old: OldPage; blocks: string[] }[] = [
  { name: "United States", path: "/economy/united-states", old: "/markets/us-economy", blocks: ["indicators", "calendar", "news"] },
  { name: "Georgia", path: "/economy/georgia", old: "/markets/georgia", blocks: ["indicators", "more", "calendar", "news"] },
];

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

test.afterEach(leave);

for (const country of COUNTRIES) {
  test.describe(country.name, () => {
    test(`nothing lost: ${country.name} shows everything the old page showed, in every state of the record`, async ({ page }) => {
      test.setTimeout(300_000);
      await logIn(page);
      for (const state of STATE_NAMES) {
        await enter(state);
        await open(page, country.old);
        const old = await collect(page);
        await open(page, country.path);
        expect(new URL(page.url()).pathname, "the new address is a page of its own, not a redirect").toBe(country.path);
        const now = await collect(page);
        expect(BEFORE[state][country.old].figures.length + BEFORE[state][country.old].charts.length, "the record is not empty").toBeGreaterThan(3);
        expect(missing(items(BEFORE[state][country.old]), items(shape(now))), `${state}: in the record, not on ${country.path}`).toEqual([]);
        expect(missing(items(old), items(now)), `${state}: on ${country.old} today, not on ${country.path} (exact values)`).toEqual([]);
      }
    });

    test(`nothing added: ${country.name} shows nothing the old page did not, but the headings and the two plain lines`, async ({ page }) => {
      test.setTimeout(300_000);
      await logIn(page);
      for (const state of STATE_NAMES) {
        await enter(state);
        await open(page, country.old);
        const old = await collect(page);
        await open(page, country.path);
        const now = await collect(page);
        const extra = (than: PageRecord, have: PageRecord) => missing(missing(items(have), items(than)), ALLOWED_NEW);
        expect(extra(BEFORE[state][country.old], shape(now)), `${state}: on ${country.path}, not in the record`).toEqual([]);
        expect(extra(old, now), `${state}: on ${country.path}, not on ${country.old} today (exact values)`).toEqual([]);
      }
    });
  });
}

test("an empty block says so: no calendar yet, no country news yet with its link, no More area, no intro", async ({ page }) => {
  test.setTimeout(120_000);
  await logIn(page);
  for (const country of COUNTRIES) {
    await open(page, country.path);
    const main = page.getByRole("main");
    // the blocks in the template's order; nothing stands between the page's header and Indicators (the intro's place)
    expect(await main.locator("[data-block]").evaluateAll((els) => els.map((e) => e.getAttribute("data-block"))), country.name).toEqual(country.blocks);
    expect(await main.locator(":scope > *").evaluateAll((els) => els.slice(0, 2).map((e) => e.tagName + (e.getAttribute("data-block") ?? ""))), `${country.name}: no intro`).toEqual(["HEADER", "H2indicators"]);
    await expect(main.getByText("No calendar yet", { exact: true })).toHaveCount(1);
    const more = main.getByRole("heading", { name: "More for this country" });
    const none = main.getByText("No country news yet");
    if (country.blocks.includes("more")) {
      await expect(more).toHaveCount(1);
      await expect(none, `${country.name} has a news list`).toHaveCount(0);
    } else {
      await expect(more, `${country.name} has nothing for "More for this country"`).toHaveCount(0);
      await expect(none).toHaveCount(1);
      await expect(none.getByRole("link")).toHaveCount(1);
      await expect(none.getByRole("link")).toHaveAttribute("href", "/markets/news");
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${country.name}: no sideways scroll`).toBeLessThanOrEqual(0);
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(axe.violations.map((v) => `${country.name}: ${v.id} — ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  }
});

test("a country that is not in the list is not found, and nothing is read for it", async ({ page, context }) => {
  await logIn(page);
  await page.goto("about:blank"); // no prefetch of a link blurs the count
  await page.waitForTimeout(1000);
  await fetch(`${FAKE_URL}/__fake/counts`, { method: "POST" });
  const response = await context.request.get("/economy/france");
  const body = await response.text();
  const counts = (await (await fetch(`${FAKE_URL}/__fake/counts`)).json()) as { detail: Record<string, number> };
  // the site's frame is on its way before the address is looked at (it streams, as on every page), so the answer's
  // status is 200 and the page itself says "not found" and asks not to be indexed — as an unknown /series/<id> does
  expect(body).toContain("could not be found");
  expect(body).toMatch(/<meta name="robots" content="noindex"/);
  for (const word of ["Indicators", "No calendar yet", "No country news yet"]) expect(body, `not an empty template: ${word}`).not.toContain(word);
  // the session is checked as on every page; no table and no data function is asked for anything
  expect(Object.keys(counts.detail).filter((shape) => /^(core|markets|portfolio)\./.test(shape))).toEqual([]);
});

// ---- PLAN-0004 T4: the header's four sections and the links into the Economy section (AC-1701, AC-1708) ----

const SECTION_NAMES = ["Today", "Markets", "Economy", "Portfolio"];
/** Whether the item "Today" is shown at phone width. SPEC-0017 §9: if the four names do not fit a 375 px header after
 *  the spacing is tightened, the logo alone stands for Today there and the three other names stay whole. */
const PHONE_SHOWS_TODAY = false; // measured 2026-12-21: the four need 295 px, the header has 239 px (PLAN-0004, deviations)
const HEADER_SHOTS = path.resolve(__dirname, "../.tmp/evening/hub");

const sectionLinks = 'nav[aria-label="Sections"] a';
const currentSection = (page: Page) => page.locator(`${sectionLinks}[aria-current="page"]`).evaluateAll((els) => els.map((e) => (e.textContent ?? "").trim()));

/** The header as it is on screen: every section item's box, the room its row has, and how far the page scrolls sideways. */
const headerBoxes = (page: Page) =>
  page.evaluate((selector) => {
    const nav = document.querySelector('nav[aria-label="Sections"]')!.getBoundingClientRect();
    const home = document.querySelector('header a[href="/"][aria-label]')?.getBoundingClientRect();
    return {
      screen: document.documentElement.clientWidth,
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      row: { left: nav.left, right: nav.right },
      home: home ? { left: home.left, right: home.right, width: home.width } : null,
      items: [...document.querySelectorAll(selector)].map((a) => {
        const r = a.getBoundingClientRect();
        return { name: (a.textContent ?? "").trim(), left: r.left, right: r.right, width: r.width, height: r.height };
      }),
    };
  }, sectionLinks);

for (const [width, height] of [[375, 812], [1440, 900]] as const) {
  test(`four sections, also on a phone: Today, Markets, Economy, Portfolio at ${width} px, each whole, the right one current`, async ({ browser }) => {
    test.setTimeout(180_000);
    const phone = width < 640;
    const context = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone });
    const page = await context.newPage();
    await logIn(page);

    const shown = phone && !PHONE_SHOWS_TODAY ? SECTION_NAMES.slice(1) : SECTION_NAMES;
    const whole = async (where: string) => {
      const h = await headerBoxes(page);
      expect(h.items.map((i) => i.name), `${where}: the sections in order`).toEqual(SECTION_NAMES);
      expect(h.items.filter((i) => i.width > 0).map((i) => i.name), `${where}: the names on screen — ${JSON.stringify(h)}`).toEqual(shown);
      for (const i of h.items.filter((x) => x.width > 0)) {
        // wholly inside the screen, and inside its own row: an item pushed under the row's edge is cut off
        expect(i.left, `${where}: ${i.name} starts inside the screen — ${JSON.stringify(h)}`).toBeGreaterThanOrEqual(Math.max(0, h.row.left) - 0.5);
        expect(i.right, `${where}: ${i.name} ends inside the screen — ${JSON.stringify(h)}`).toBeLessThanOrEqual(Math.min(h.screen, h.row.right) + 0.5);
        if (phone) expect(i.height, `${where}: ${i.name} is a 44 px target`).toBeGreaterThanOrEqual(44);
      }
      // the logo keeps its link to Today, on screen at every width
      expect(h.home && h.home.width >= 44 && h.home.left >= 0 && h.home.right <= h.screen, `${where}: the logo's link to Today — ${JSON.stringify(h.home)}`).toBe(true);
      expect(h.sideways, `${where}: the page scrolls sideways by, px`).toBeLessThanOrEqual(0);
    };

    await open(page, "/");
    await expect(page.locator(`${sectionLinks}[aria-current="page"]`)).toHaveCount(1);
    expect(await currentSection(page), "on /").toEqual(["Today"]);
    await whole("/");

    await page.goto("/markets");
    await expect(page.locator(`${sectionLinks}[aria-current="page"]`), "on /markets").toHaveText("Markets");

    await open(page, "/economy/georgia");
    expect(await currentSection(page), "on /economy/georgia").toEqual(["Economy"]);
    await whole("/economy/georgia");
    // the section's own tabs: one per country, the open one marked
    const tabs = page.getByRole("navigation", { name: "Economy" }).getByRole("link");
    expect(await tabs.allInnerTexts()).toEqual(["United States", "Georgia"]);
    await expect(tabs.filter({ hasText: "Georgia" })).toHaveAttribute("aria-current", "page");
    await expect(tabs.filter({ hasText: "United States" })).not.toHaveAttribute("aria-current", "page");
    if (phone) for (const box of await tabs.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(box, "a country tab is a 44 px target").toBeGreaterThanOrEqual(44);
    for (const scheme of ["light", "dark"] as const) {
      await page.evaluate((t) => {
        document.documentElement.dataset.theme = t;
      }, scheme);
      await page.waitForTimeout(500); // the colours move over a moment
      await page.screenshot({ path: `${HEADER_SHOTS}/header-${width}-${scheme}.png`, clip: { x: 0, y: 0, width, height: 150 } });
    }

    // a series page opened from a Georgia tile stays under Markets
    await page.locator('main [data-testid="tile"] a[href^="/series/"], main a[data-testid="tile"][href^="/series/"]').first().click();
    await page.waitForURL(/\/series\//);
    await expect(page.locator(`${sectionLinks}[aria-current="page"]`)).toHaveText("Markets");
    await whole("a series page");

    await page.goto("/portfolio");
    await expect(page.locator(`${sectionLinks}[aria-current="page"]`), "on /portfolio").toHaveText("Portfolio");
    await context.close();
  });
}

test("the links lead to Economy: Markets has four tabs; the Overview's blocks, Today's quick links and the country tabs open the new pages", async ({ page }) => {
  test.setTimeout(120_000);
  await logIn(page);
  const landed = async (address: string, title: string) => {
    await page.waitForURL((u) => u.pathname === address);
    await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(`${sectionLinks}[aria-current="page"]`)).toHaveText("Economy");
  };

  await open(page, "/markets");
  expect(await page.getByRole("navigation", { name: "Markets" }).getByRole("link").allInnerTexts(), "the Markets tabs").toEqual(["Overview", "News", "Radar", "Digest"]);
  for (const [block, address, title] of [["us", "/economy/united-states", "US Economy"], ["georgia", "/economy/georgia", "Georgia"]] as const) {
    await open(page, "/markets");
    const link = page.locator(`[data-ov-block="${block}"] a[href^="/"]`).filter({ hasText: "Full page" });
    await expect(link).toHaveAttribute("href", address);
    await link.click();
    await landed(address, title);
  }

  // Today's quick links: the countries under Economy, the four Markets tabs under Markets
  await open(page, "/");
  const quick = page.getByTestId("today-links");
  const hrefs = await quick.locator("a").evaluateAll((els) => els.map((e) => e.getAttribute("href")));
  expect(hrefs.slice(0, 6)).toEqual(["/markets", "/markets/news", "/markets/radar", "/markets/digest", "/economy/united-states", "/economy/georgia"]);
  expect(await quick.locator("span").evaluateAll((els) => els.map((e) => e.textContent))).toEqual(["Markets", "Economy", "Portfolio"]);
  await quick.getByRole("link", { name: "United States", exact: true }).click();
  await landed("/economy/united-states", "US Economy");

  // one click on the other country's tab
  await page.getByRole("navigation", { name: "Economy" }).getByRole("link", { name: "Georgia", exact: true }).click();
  await landed("/economy/georgia", "Georgia");
});
