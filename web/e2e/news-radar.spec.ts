// SPEC-0013 AC-1302–AC-1306 — the redesigned Radar (institution cards, theme tabs, the slim bar, 10 a page with a
// numbered pager, filters in the address) and News → AI; SPEC-0021 AC-2101, AC-2103, AC-2105, AC-2106, AC-2108, AC-2111 —
// News → Investing, Global after the split, the "left out" line and what a viewer gets. With the fake's sample data (e2e/fake-supabase.ts), at 375 and
// 1440 px, light and dark: no sideways scroll, no axe violation, and screenshots under test-results/screens.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { ADVERT_TITLE, FAKE_URL, LEFT_OUT_TITLES, OSCE_TITLE, OWN_PICTURES, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const SCREENS = "test-results/screens";

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

async function checks(page: Page, what: string) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `${what}: sideways scroll`).toBeLessThanOrEqual(0);
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => `${what}: ${v.id} — ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

for (const [width, height, mobile] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });

    for (const scheme of ["light", "dark"] as const) {
      test(`Radar and News → AI at ${width} px, ${scheme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await logIn(page);
        const shot = (name: string) => page.screenshot({ path: `${SCREENS}/${name}-${scheme}-${width}.png`, fullPage: true });

        // Radar, all: institutions in their groups, themes, the slim bar, 10 of 21 with a pager
        await page.goto("/regulatory/radar");
        const institutions = page.getByRole("navigation", { name: "Institutions" });
        await expect(institutions).toBeVisible({ timeout: 30_000 });
        for (const group of ["Standard setters", "Central banks & supervisors", "Resolution & deposit insurance", "IFIs"]) {
          await expect(institutions.getByRole("heading", { name: group })).toBeVisible();
        }
        await expect(institutions.getByText("More: ADB, EIB, AIIB, IMF, IADI, EBRD")).toBeVisible();
        await expect(page.getByTestId("radar-count")).toHaveText("21 publications");
        const list = page.getByRole("list", { name: "Regulator publications" });
        await expect(list.locator("> li")).toHaveCount(10);
        await expect(page.getByRole("navigation", { name: "Pages" }).getByRole("link", { name: "Page 1" })).toHaveAttribute("aria-current", "page");
        await expect(page.getByTestId("updated")).toContainText("Tbilisi");
        const themes = page.getByRole("navigation", { name: "Themes" });
        await expect(themes.getByRole("link", { name: /^All themes/ })).toHaveAttribute("aria-current", "true");
        await checks(page, `radar all ${scheme} ${width}`);
        await shot("radar-all");

        // the pager keeps the filters and moves to page 2
        await page.getByRole("navigation", { name: "Pages" }).getByRole("link", { name: "Page 2" }).click();
        await expect(page).toHaveURL(/\/regulatory\/radar\?page=2$/);
        await expect(list.locator("> li")).toHaveCount(10);

        // one institution (multi-select: a second one adds to it)
        await page.goto("/regulatory/radar");
        await institutions.getByRole("link", { name: /^FDIC/ }).click();
        await expect(page).toHaveURL(/\/regulatory\/radar\?i=fdic$/);
        await expect(page.getByTestId("radar-count")).toHaveText("2 publications");
        await expect(institutions.getByRole("link", { name: /^FDIC/ })).toHaveAttribute("aria-current", "true");
        await checks(page, `radar institution ${scheme} ${width}`);
        await shot("radar-institution");
        await institutions.getByRole("link", { name: /^SRB/ }).click();
        await expect(page).toHaveURL(/\/regulatory\/radar\?i=srb,fdic$/);
        await expect(page.getByTestId("radar-count")).toHaveText("3 publications");

        // one theme: its tag on each card, in the theme's colour and icon
        await page.goto("/regulatory/radar");
        await themes.getByRole("link", { name: /^AI/ }).click();
        await expect(page).toHaveURL(/\/regulatory\/radar\?t=ai$/);
        await expect(list.locator("[data-theme-tag]").first()).toHaveAttribute("data-theme-tag", "AI");
        const n = await list.locator("> li").count();
        await expect(list.locator('[data-theme-tag="AI"]')).toHaveCount(n);
        await checks(page, `radar theme ${scheme} ${width}`);
        await shot("radar-theme");

        // the slim bar: a type, then Clear all
        await page.getByLabel("Type").selectOption("Speech");
        await expect(page).toHaveURL(/type=speech/);
        await page.getByRole("link", { name: "Clear all" }).click();
        await expect(page).toHaveURL(/\/regulatory\/radar$/);

        // News → Global: 10 a page, the pager, "Updated … Tbilisi"
        await page.goto("/news/global");
        await expect(page.getByRole("list", { name: "Market news" }).locator("> li")).toHaveCount(10, { timeout: 30_000 });
        await expect(page.getByRole("navigation", { name: "Pages" })).toContainText("1–10 of 12");
        await expect(page.getByTestId("updated")).toContainText("Tbilisi");
        await checks(page, `news global ${scheme} ${width}`);
        await shot("news-global");

        // News → Investing (SPEC-0021): between Global and AI; the list, four chips that count it, the pager, "Updated"
        const newsTabs = page.getByRole("navigation", { name: "News", exact: true });
        expect(await newsTabs.getByRole("link").allInnerTexts()).toEqual(["Global", "Investing", "AI", "Georgia"]);
        await newsTabs.getByRole("link", { name: "Investing" }).click();
        await expect(page).toHaveURL(/\/news\/investing$/); // read afresh: after a tap the browser keeps the last tab's page, hidden
        await page.goto("/news/investing");
        const investing = page.getByRole("list", { name: "Investing news" });
        await expect(investing.locator("> li")).toHaveCount(10, { timeout: 30_000 });
        await expect(page.getByRole("navigation", { name: "Pages" })).toContainText("1–10 of 12");
        await expect(page.getByTestId("updated"), "an outlet's own run, later than Finnhub's").toContainText("Nov 29, 16:41 Tbilisi");
        await expect(page.getByTestId("left-out")).toHaveText("0 left out as advice, events or notices in the last 7 days");
        const kinds = page.getByRole("navigation", { name: "Category" }).getByRole("link");
        expect(await kinds.allInnerTexts().then((all) => all.map((t) => t.replace(/\s+/g, " ").trim()))).toEqual(
          ["All 12", "Deals & IPOs 3", "Banks & funds 3", "Markets 5", "Company news 1"].map((t) => expect.stringMatching(new RegExp(`^${t.replace(/ (\d+)$/, " ?$1")}$`))),
        );
        if (mobile) for (const box of await Promise.all((await kinds.all()).map((k) => k.boundingBox()))) expect(box!.height, "a chip on a phone").toBeGreaterThanOrEqual(44);
        const times = await investing.locator("time").evaluateAll((els) => els.map((e) => e.getAttribute("datetime") ?? ""));
        expect(times, "newest first").toEqual([...times].sort().reverse());
        await expect(page.getByTestId("news-outlets")).toContainText("Private Equity Wire");
        for (const kind of ["Deals & IPOs", "Banks & funds", "Markets", "Company news"]) await expect(page.getByTestId("news-donut")).toContainText(kind);
        await checks(page, `news investing ${scheme} ${width}`);
        await shot("news-investing");
        await kinds.filter({ hasText: "Deals & IPOs" }).click();
        await expect(page).toHaveURL(/\/news\/investing\?c=Deals/);
        await expect(investing.locator("> li")).toHaveCount(3);
        await expect(investing.locator('[data-slot="badge"]', { hasText: "Deals & IPOs" })).toHaveCount(3);

        // News → AI: the tab, the AI sources and Finnhub's AI headline, five topics in the donut
        await page.getByRole("navigation", { name: "News", exact: true }).getByRole("link", { name: "AI" }).click();
        await expect(page).toHaveURL(/\/news\/ai$/);
        const ai = page.getByRole("list", { name: "AI news" });
        await expect(ai.locator("> li")).toHaveCount(8);
        await expect(ai).toContainText("Chipmaker beats quarterly earnings estimates");
        await expect(page.getByTestId("news-donut").filter({ visible: true })).toContainText("Models & labs");
        await checks(page, `news ai ${scheme} ${width}`);
        await shot("news-ai");
      });
    }
  });
}

/** Every headline of a News tab, page after page. */
async function allTitles(page: Page, address: string): Promise<string[]> {
  const titles: string[] = [];
  for (let n = 1; n < 10; n++) {
    await page.goto(n === 1 ? address : `${address}?page=${n}`);
    await expect(page.locator('main a[href^="https://example.test/"]').first()).toBeVisible({ timeout: 30_000 });
    titles.push(...(await page.locator('main ul li a[href^="https://example.test/"]').allInnerTexts()));
    if ((await page.getByRole("navigation", { name: "Pages" }).getByRole("link", { name: `Page ${n + 1}` }).count()) === 0) break;
  }
  return titles;
}
const plain = (t: string) => t.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim();

// "No long description under a page title" (the owner's order of 2026-12-26) and "nothing a page shows today may be
// lost": what a region shows is still said on its page, as a small line at its end.
test("every News region still says what it shows, in the small line at the end of the page", async ({ page }) => {
  test.setTimeout(120_000);
  await logIn(page);
  const said: string[] = [];
  for (const address of ["/news/global", "/news/investing", "/news/ai", "/news/georgia"]) {
    await page.goto(address);
    const about = page.getByTestId("news-about");
    await expect(about, address).toBeVisible({ timeout: 30_000 });
    const text = (await about.innerText()).trim();
    expect(text.length, `${address}: the sentence is not empty`).toBeGreaterThan(20);
    said.push(text);
  }
  expect(new Set(said).size, "each region has its own sentence").toBe(4);
});

test("each headline is in one News tab only, and one card stands for one title (SPEC-0021 AC-2103, AC-2106)", async ({ page }) => {
  test.setTimeout(120_000);
  await logIn(page);
  const [inGlobal, inInvesting, inAi] = [await allTitles(page, "/news/global"), await allTitles(page, "/news/investing"), await allTitles(page, "/news/ai")];
  expect([inGlobal.length, inInvesting.length, inAi.length]).toEqual([12, 12, 8]);
  const all = [...inGlobal, ...inInvesting, ...inAi].map(plain);
  expect(new Set(all).size, "no title twice, in one tab or in two").toBe(all.length);
  expect(inAi).toContain("Chipmaker beats quarterly earnings estimates, raises guidance");
  // of the two cards of one title the older one, Finnhub's, stays
  expect(inInvesting).toContain("Retailer announces acquisition of a smaller rival");
  // a general outlet's headline that fits no kind is shown nowhere
  expect(all).not.toContain(plain("Sample: Parliament sets a date"));
  // NVIDIA's feed is its whole blog: a post that fails the AI rule is shown nowhere (SPEC-0020 AC-2015)
  expect(all).not.toContain(plain("Sample: Ten new games to stream this week"));
});

test("Global shows its headlines' own topics and none called Other; an old bookmark with a topic that left it opens all its headlines (SPEC-0021 AC-2111)", async ({ page }) => {
  await logIn(page);
  for (const address of ["/news/global", "/news/global?c=Markets", "/news/global?c=Companies", "/news/global?c=Other"]) { // the oldest address keeps its topic: e2e/menu.spec.ts
    await page.goto(address);
    await expect(page.getByRole("list", { name: "Market news" }).locator("> li"), address).toHaveCount(10, { timeout: 30_000 });
    const chips = page.getByRole("navigation", { name: "Category" }).getByRole("link");
    expect((await chips.allInnerTexts()).map((t) => t.replace(/[\s\d]+$/, "")), address).toEqual(["All", "Economy & policy", "World & politics"]);
    await expect(chips.first(), address).toHaveAttribute("aria-current", "page");
  }
});

// D-739, the owner's order of 2026-12-28: one rule for the picture of every item, no logo, no neighbours alike
test.describe("pictures of the News lists", () => {
  test.beforeEach(() => fetch(`${FAKE_URL}/__fake/news?pictures=1`, { method: "POST" }));
  test.afterEach(() => fetch(`${FAKE_URL}/__fake/news?pictures=0`, { method: "POST" }));

  /** The picture of each card of a list: its address on the site, the picture route's outside address read out of it. */
  const picturesOf = (page: Page, list: string) =>
    page.getByRole("list", { name: list }).locator("> li > [aria-hidden=true] img").evaluateAll((all) =>
      all.map((i) => {
        const src = new URL(i.getAttribute("src")!, location.href);
        return src.pathname === "/_next/image" ? src.searchParams.get("url")! : src.pathname;
      }),
    );

  test("Global: a story's own picture or a photo of the site, never the wire's logo, no two neighbours alike, the same after a reload", async ({ page }) => {
    const outside: string[] = [];
    page.on("request", (r) => {
      const url = decodeURIComponent(r.url());
      if (/finnhub\.io/.test(url)) outside.push(url);
    });
    // no network here: a stand-in for what the picture route would answer for the stories' own pictures
    await page.route("**/_next/image?*", (route) => route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="64"/>' }));
    await logIn(page);
    await page.goto("/news/global");
    const cards = page.getByRole("list", { name: "Market news" }).locator("> li");
    await expect(cards).toHaveCount(10);
    const first = await picturesOf(page, "Market news");
    expect(first.length, "every card has one").toBe(10);
    for (const src of first) expect(OWN_PICTURES.includes(src) || /^\/news\/small\/[a-z-]+-[1-6]\.webp$/.test(src), src).toBe(true);
    expect(first.filter((src, i) => i && src === first[i - 1])).toEqual([]);
    expect(first.some((src) => OWN_PICTURES.includes(src)), "one of the page's stories has its own").toBe(true);
    for (const text of await cards.allInnerTexts()) expect(text).not.toMatch(/ - Reuters|\bOther\b/);
    await page.reload();
    await expect(cards).toHaveCount(10);
    expect(await picturesOf(page, "Market news")).toEqual(first);
    await page.goto("/news/global?page=2");
    await expect(cards.first()).toBeVisible();
    expect((await picturesOf(page, "Market news"))[0], "nor across a page's end").not.toBe(first[9]);
    expect(outside, "the logo is not asked for").toEqual([]);
    // a photo below the first screen waits; one on the screen loads, from the site, and is kept by the browser
    const photo = page.getByTestId("topic-photo").first();
    await photo.scrollIntoViewIfNeeded();
    await expect.poll(() => photo.evaluate((i) => (i as HTMLImageElement).naturalWidth)).toBe(336);
    await expect(photo).toHaveAttribute("loading", "lazy");
    const answer = await page.request.get((await photo.getAttribute("src"))!);
    expect(answer.headers()["cache-control"]).toBe("public, max-age=86400");
  });

  test("Georgia: its own photos, the OSCE under Politics, and no advertisement", async ({ page }) => {
    await logIn(page);
    await page.goto("/news/georgia");
    const osce = page.getByRole("listitem").filter({ hasText: OSCE_TITLE });
    await expect(osce).toHaveCount(1);
    await expect(osce).toContainText("Politics");
    await expect(page.getByText(ADVERT_TITLE)).toHaveCount(0);
    const list = (await page.getByRole("list").filter({ has: page.getByText(OSCE_TITLE) }).last().getAttribute("aria-label"))!;
    const shown = await picturesOf(page, list);
    expect(shown.length).toBeGreaterThan(3);
    for (const src of shown) expect(src).toMatch(/^\/news\/small\/ge-(?:economy|banking|politics)-[1-6]\.webp$/);
  });
});

test.describe("switched samples", () => {
  const leftOut = (on: 0 | 1, many: 0 | 1 = 0) => fetch(`${FAKE_URL}/__fake/news?leftout=${on}&many=${many}`, { method: "POST" });
  const be = (role: "owner" | "viewer") => fetch(`${FAKE_URL}/__fake/today?role=${role}`, { method: "POST" });
  test.afterEach(async () => {
    await leftOut(0);
    await be("owner");
  });

  test("advice, events and notices are in no list, and both tabs count those of the last 7 days (SPEC-0021 AC-2105)", async ({ page }) => {
    test.setTimeout(120_000);
    await leftOut(1);
    await logIn(page);
    for (const address of ["/news/global", "/news/investing"]) {
      const titles = await allTitles(page, address);
      expect(titles.length, address).toBe(12);
      for (const t of LEFT_OUT_TITLES) expect(titles, address).not.toContain(t);
      // six are stored; the sixth is nine days old
      await expect(page.getByTestId("left-out"), address).toHaveText("5 left out as advice, events or notices in the last 7 days");
    }
    await expect(page.getByTestId("news-outlets")).toContainText("Last update failed for: Hedgeweek.");
    await page.goto("/news/ai");
    await expect(page.getByRole("list", { name: "AI news" })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("left-out")).toHaveCount(0);
  });

  test("a tab shows its newest 200, and the chips count those (PLAN-0009)", async ({ page }) => {
    await leftOut(0, 1);
    await logIn(page);
    await page.goto("/news/investing?page=20");
    await expect(page.getByRole("navigation", { name: "Pages" })).toContainText("191–200 of 200", { timeout: 30_000 });
    const chips = await page.getByRole("navigation", { name: "Category" }).getByRole("link").allInnerTexts();
    const [all, ...kinds] = chips.map((t) => Number(/(\d+)\s*$/.exec(t)![1]));
    expect(all).toBe(200);
    expect(kinds.reduce((a, b) => a + b, 0)).toBe(200);
  });

  test("a viewer who opens Global or Investing by its address gets the empty line and nothing else (SPEC-0021 AC-2108)", async ({ page }) => {
    test.setTimeout(120_000);
    await leftOut(1);
    await be("viewer");
    await logIn(page);
    for (const address of ["/news/global", "/news/investing"]) {
      const answer = await page.context().request.get(address);
      const html = await answer.text();
      expect(html, `${address}: no headline in the raw answer`).not.toMatch(/example\.test\/(?:news|investing)\//);
      for (const t of ["Sample: Toolmaker files for IPO", "Retailer announces acquisition", ...LEFT_OUT_TITLES,
        "Semafor", "Private Equity Wire", "Hedgeweek", "Alternative Credit Investor"]) expect(html, `${address}: ${t}`).not.toContain(t);
      await page.goto(address);
      await expect(page.getByText("No news has been loaded yet."), address).toBeVisible({ timeout: 30_000 });
      await expect(page.getByRole("navigation", { name: "Category" }), address).toHaveCount(0);
      await expect(page.getByTestId("news-donut"), address).toHaveCount(0);
      await expect(page.getByTestId("news-outlets"), address).toHaveCount(0);
      await expect(page.getByTestId("left-out"), address).toHaveCount(0);
      await expect(page.locator('nav a[href^="/news"]'), `${address}: the menu shows no News tab`).toHaveCount(0);
    }
  });
});
