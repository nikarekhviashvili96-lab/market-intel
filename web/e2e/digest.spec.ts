// SPEC-0008 AC-805 — the AI Digest with the fake Supabase's made-up sample digests and judgements (never a real digest):
// the Overview card (sections, tiles, a cited cause, market sentiment, watch next, Regenerate; light and dark), the full
// digest page (context, Our read, changes, What the market thinks, risks, trends, no archive and no dated address — the owner's order of 2026-12-27; light and dark), a News sentiment chip with its reason, the donut by category and by sentiment, at 375
// and 1440 px with no sideways scroll, and a screenshot of each for the PR.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const SCREENS = "test-results/screens";
// the sample VIX of the 2026-11-20 close (e2e/fake-supabase.ts VIXES[8])
const VIX_ON_20TH = "18.90";

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

/** An element screenshot scrolls the page: keep the sticky top bar from covering the card's first line. */
async function unstickHeader(page: Page) {
  await page.addStyleTag({ content: "header { position: static !important; }" });
}

async function noSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

/** The owner's order of 2026-12-27: no archive anywhere on the page, and no link that leads to a dated digest. */
async function noArchive(page: Page) {
  await expect(page.getByTestId("digest-archive")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /archive/i })).toHaveCount(0);
  await expect(page.locator('section[aria-label="Archive"]')).toHaveCount(0);
  await expect(page.getByRole("link", { name: /archive/i })).toHaveCount(0);
  await expect(page.locator('a[href*="date="], a[href*="&v="], a[href*="?v="]')).toHaveCount(0);
}

/** The owner's order of 2026-12-28: the news' net score is stored with every digest and shown nowhere. The sample's
 *  score of the newest digest is +17, the one before −15, their difference +32 (e2e/fake-supabase.ts NETS). */
async function noNetScore(page: Page, area: Locator) {
  await expect(area).toBeVisible();
  const text = await area.innerText();
  expect(text).not.toMatch(/net (news )?sentiment|net score|bullish share minus|\bnet\s*[+−-]?\d/i);
  for (const box of await area.getByTestId("news-sentiment").all()) await expect(box).not.toContainText("+17");
  await expect(page.getByTestId("trend-net")).toHaveCount(0);
}

/** A row of `n` parts on a desktop: side by side, and together as wide as the row — no empty place where one stood. */
async function fillsItsRow(row: Locator, n: number) {
  const parts = row.locator(":scope > *");
  await expect(parts).toHaveCount(n);
  const outer = (await row.boundingBox())!;
  const boxes = await Promise.all(Array.from({ length: n }, async (_, i) => (await parts.nth(i).boundingBox())!));
  for (const b of boxes) expect(Math.abs(b.y - boxes[0].y)).toBeLessThanOrEqual(1);
  const last = boxes[n - 1];
  expect(outer.x + outer.width - (last.x + last.width)).toBeLessThanOrEqual(1);
  expect(boxes[0].x - outer.x).toBeLessThanOrEqual(1);
}

/** The Regenerate route answers for the browser: GitHub is never called from the checks. */
async function fakeRegenerate(page: Page) {
  let started = false;
  await page.route("**/api/digest/regenerate", async (route) => {
    if (route.request().method() === "POST") {
      started = true;
      return route.fulfill({ status: 202, json: { remaining: 4, nextAt: null, reason: "ok", latest: null, startedAt: new Date().toISOString() } });
    }
    const latest = started
      ? { id: 1, status: "in_progress", conclusion: null, url: "https://github.com/example/runs/1", createdAt: new Date().toISOString() }
      : null;
    const phase = started ? "writing" : null;
    return route.fulfill({ json: { remaining: started ? 4 : 5, nextAt: null, reason: started ? "running" : "ok", latest, phase } });
  });
}

for (const [width, height, mobile] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });

    test(`Digest at ${width} px`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: "light" });
      await fakeRegenerate(page);
      await logIn(page);

      await page.goto("/markets");
      const card = page.getByTestId("digest");
      await expect(card).toBeVisible({ timeout: 20_000 });
      await expect(card).toContainText("Today's digest");
      await expect(card).toContainText("Sample digest: stocks edge up while yields ease before payrolls");
      // prices at the close, news to its newest headline, the writing time in Tbilisi — no version numbers (REQ-811)
      await expect(card.getByTestId("digest-dates")).toHaveText(
        "Prices: close of Nov 28, 2026 · news to 16:10 · written Nov 30, 16:40 Tbilisi",
      );
      // the Market read: a short Our read with its label and the way to the full digest (REQ-814)
      const read = card.getByTestId("market-read");
      await expect(read).toContainText("Market read — interpretation, not fact");
      await expect(read).toContainText("not a classic flight to safety");
      await expect(read.getByTestId("market-read-link")).toHaveAttribute("href", "/markets/digest");
      // the compact strip: an arrow only where news tone and positioning agree (SPEC-0009 REQ-904)
      const strip = card.getByTestId("asset-strip");
      await expect(strip.locator("li")).toHaveCount(7);
      await expect(strip.locator("li").filter({ hasText: "Gold" })).toContainText("Bullish");
      await expect(strip.locator("li").filter({ hasText: "Oil" })).toContainText("Bearish"); // net long, but 9th percentile: crowded short
      await expect(strip.locator("li").filter({ hasText: "S&P 500" })).toContainText("Mixed");
      await expect(strip.locator("li").filter({ hasText: "US Treasuries" })).toContainText("Bearish");
      await expect(strip.locator("li").filter({ hasText: "Bitcoin" })).toContainText("—");
      const sections = card.getByTestId("digest-section");
      await expect(sections).toHaveCount(4);
      await expect(sections.nth(1)).toContainText("Rates & FX");
      await expect(card.getByTestId("digest-tile")).toHaveCount(12);
      await expect(card.getByTestId("unusual")).toHaveCount(1);
      await expect(card.getByTestId("digest-context")).toHaveCount(0); // the context lines are the full page's
      await expect(card.getByTestId("digest-cause")).toHaveAttribute("href", "https://example.test/news/4");
      const mood = card.getByTestId("market-sentiment");
      await expect(mood.getByTestId("vix-gauge")).toContainText("17.85");
      // the owner's order of 2026-12-28: the net score (+17 in the sample) is stored but not shown; the counts stay
      await expect(mood.getByTestId("news-sentiment")).toContainText("Bullish 3");
      await expect(mood.getByTestId("news-sentiment")).toContainText("Bearish 2");
      await noNetScore(page, card);
      await expect(mood.getByTestId("breadth")).toContainText("7 of 13 up");
      if (!mobile) await fillsItsRow(mood.locator(":scope > div").first(), 3);
      await expect(card.getByTestId("watch-next")).toContainText("Friday's payrolls report");
      const regen = card.getByTestId("regenerate");
      await expect(regen.getByRole("button", { name: "Regenerate" })).toBeEnabled();
      await expect(regen.getByTestId("regenerate-left")).toHaveText("5 of 6 left today");
      // the link to the page sits beside the headline on a desktop, below it on a phone — never above it; it names no
      // archive (the owner's order of 2026-12-27), and nothing on the Overview leads to a dated digest
      await expect(card.getByRole("link", { name: /archive/i })).toHaveCount(0);
      await expect(page.locator('a[href*="date="]')).toHaveCount(0);
      const link = card.getByRole("link", { name: "Full digest", exact: true });
      await expect(link).toHaveAttribute("href", "/markets/digest");
      const [linkBox, headBox] = [await link.boundingBox(), await card.getByRole("heading", { level: 2 }).boundingBox()];
      expect(linkBox!.y).toBeGreaterThanOrEqual(headBox!.y - 40);
      if (!mobile) expect(linkBox!.x).toBeGreaterThan(headBox!.x + headBox!.width - 10);
      await noSidewaysScroll(page);
      await unstickHeader(page);
      await card.screenshot({ path: `${SCREENS}/digest-card-light-${width}.png` });
      await page.screenshot({ path: `${SCREENS}/overview-light-${width}.png`, fullPage: true });
      await page.emulateMedia({ colorScheme: "dark" });
      await page.reload();
      await expect(page.getByTestId("digest")).toBeVisible({ timeout: 20_000 });
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await expect(page.getByTestId("regenerate-left")).toBeVisible();
      await noSidewaysScroll(page);
      await unstickHeader(page);
      await page.getByTestId("digest").screenshot({ path: `${SCREENS}/digest-card-dark-${width}.png` });
      await page.screenshot({ path: `${SCREENS}/overview-dark-${width}.png`, fullPage: true });

      await page.emulateMedia({ colorScheme: "light" });

      await page.goto("/markets/digest");
      const full = page.getByTestId("digest-full").filter({ visible: true });
      await expect(full).toBeVisible({ timeout: 20_000 });
      await expect(full).toContainText("Sample digest: stocks edge up while yields ease before payrolls");
      await expect(full.getByTestId("digest-context")).toHaveCount(3); // macro tiles have no market context
      await expect(full.getByTestId("digest-context").first()).toContainText("92nd percentile of 1Y range (480.10–610.40)");
      await expect(full).toContainText("Over the month the S&P 500 is up 2.35%");
      await expect(full.getByTestId("our-read")).toContainText("Our read — interpretation, not fact");
      const changes = full.getByTestId("digest-changes");
      await expect(changes).toContainText("close of Nov 27, 2026");
      await expect(changes).toContainText("4 of 13 up");
      // no net score among the changes (owner, 2026-12-28): two rows, and on a desktop they fill the box's width
      await expect(changes.locator("dt")).toHaveText(["VIX band", "Breadth"]);
      await expect(changes).not.toContainText("+32");
      if (!mobile) await fillsItsRow(changes.locator("dl"), 2);
      await noNetScore(page, full);
      await expect(full.getByTestId("news-sentiment")).toContainText("Bullish 3");
      await expect(full.getByTestId("digest-risks").locator("li")).toHaveCount(2);
      await expect(full.getByTestId("digest-risks").getByTestId("digest-cause")).toHaveAttribute("href", "https://example.test/news/12");
      await expect(full.getByRole("navigation", { name: "Versions of this date" })).toHaveCount(0);
      // What the market thinks: seven cards, each with news tone and CFTC positioning
      const assets = full.getByTestId("asset-card");
      await expect(assets).toHaveCount(7);
      await expect(assets.filter({ hasText: "S&P 500" })).toContainText("Speculators net short 248,360 contracts");
      await expect(assets.filter({ hasText: "S&P 500" })).toContainText("31st percentile of 3 years · +3,870 vs last week");
      // net short but at the 31st percentile: the direction comes from the percentile ("Neutral"), not the sign
      await expect(assets.filter({ hasText: "S&P 500" })).toContainText("Positioning: Neutral");
      await expect(assets.filter({ hasText: "Gold" })).toContainText("Positioning: Crowded long");
      await expect(assets.filter({ hasText: "Gold" }).getByTestId("asset-overall")).toContainText("Bullish");
      await expect(assets.filter({ hasText: "S&P 500" })).toContainText("Mixed");
      await expect(assets.filter({ hasText: "Bitcoin" })).toContainText("0 headlines");
      const trends = page.getByTestId("digest-trends").filter({ visible: true });
      await expect(trends.locator(".recharts-bar-rectangle").first()).toBeVisible();
      await expect(trends.locator("tbody tr")).toHaveCount(14);
      // the net-score chart is gone (owner, 2026-12-28): two charts, VIX and breadth, each drawn, side by side on a
      // desktop with no empty third place, one under the other on a phone; the table has no such column
      await expect(trends.getByTestId("trend-net")).toHaveCount(0);
      await expect(trends.locator("figure")).toHaveCount(2);
      await expect(trends.locator("figcaption > span:first-child")).toHaveText(["VIX", "Breadth"]);
      await expect(trends.getByTestId("trend-vix").locator(".recharts-line-curve")).toBeVisible();
      await expect(trends.getByTestId("trend-breadth").locator(".recharts-bar-rectangle").first()).toBeVisible();
      if (!mobile) await fillsItsRow(trends.locator(":scope > div").first(), 2);
      await trends.locator("summary").click();
      await expect(trends.locator("thead th")).toHaveText(["Close", "VIX", "Breadth"]);
      await expect(trends.locator("tbody tr").first().locator("td")).toHaveText(["Nov 28", "17.85", "7 of 13 up"]);
      await noNetScore(page, page.locator("main"));
      // no archive (the owner's order of 2026-12-27): the page is today's digest and the trend charts — no list of
      // earlier days, no heading "Archive", no link to a dated digest or to a version; the old bulleted digest is left out
      await noArchive(page);
      await expect(page.getByText("Sample digest in the old shape")).toHaveCount(0);
      await noSidewaysScroll(page);
      await page.screenshot({ path: `${SCREENS}/digest-page-light-${width}.png`, fullPage: true });
      await page.emulateMedia({ colorScheme: "dark" });
      await page.reload();
      await expect(page.getByTestId("digest-full").filter({ visible: true })).toBeVisible({ timeout: 20_000 });
      await noSidewaysScroll(page);
      await page.screenshot({ path: `${SCREENS}/digest-page-dark-${width}.png`, fullPage: true });
      await page.emulateMedia({ colorScheme: "light" });

      // an old address with a date opens today's digest: a stored earlier day, the oldest day, a day with no digest,
      // a word that is no date, an empty value, the key twice — each answers 200 with the newest digest and the charts
      for (const query of ["date=2026-11-20", "date=2026-11-15", "date=1999-01-01", "date=garbage", "date=", "date=2026-11-20&date=2026-11-15", "date=%3Cscript%3E&v=2"]) {
        const answer = await page.goto(`/markets/digest?${query}`);
        expect(answer?.status(), query).toBe(200);
        const shown = page.getByTestId("digest-full").filter({ visible: true });
        await expect(shown, query).toContainText("Sample digest: stocks edge up while yields ease before payrolls", { timeout: 20_000 });
        await expect(shown.getByTestId("digest-dates"), query).toContainText("close of Nov 28, 2026");
        await expect(shown.getByTestId("vix-gauge"), query).toContainText("17.85");
        await expect(shown.getByTestId("vix-gauge"), query).not.toContainText(VIX_ON_20TH);
        await expect(page.getByText("Sample digest for the close of 2026-11-20"), query).toHaveCount(0);
        await expect(page.getByText(/There is no digest for/), query).toHaveCount(0);
        await expect(page.getByText("Something went wrong"), query).toHaveCount(0);
        await expect(page.getByTestId("digest-trends").filter({ visible: true }).locator("tbody tr"), query).toHaveCount(14);
        await noArchive(page);
      }

      // Regenerate on the page: the steps as they happen, with the elapsed time (REQ-813)
      await page.goto("/markets/digest");
      const fullNow = page.getByTestId("digest-full").filter({ visible: true });
      await fullNow.getByRole("button", { name: "Regenerate" }).click();
      await expect(fullNow.getByTestId("regenerate-steps")).toContainText("Fetching news→Writing→Checking→Done");
      await expect(fullNow.getByTestId("regenerate-steps").locator("[aria-current=step]")).toHaveText("Writing", { timeout: 15_000 });

      // six judged (SPEC-0021 splits them): two on Global, one about chips on AI, and three on Investing, one of them on page 2
      await page.goto("/news/global");
      const chips = page.getByTestId("sentiment").filter({ visible: true });
      await expect(chips).toHaveCount(2, { timeout: 20_000 });
      await page.goto("/news/investing");
      await expect(chips).toHaveCount(2, { timeout: 20_000 });
      await expect(chips.first()).toHaveAttribute("aria-label", "Bullish: Lower yields support equity valuations (sample).");
      await page.goto("/news/ai");
      await expect(chips).toHaveCount(1, { timeout: 20_000 });
      await page.goto("/news/investing");
      const donut = page.getByTestId("news-donut").filter({ visible: true });
      await donut.getByRole("link", { name: "Sentiment" }).click();
      await page.waitForURL(/d=sentiment/);
      await expect(page.getByTestId("news-donut").filter({ visible: true })).toContainText("Headlines by sentiment");
      await noSidewaysScroll(page);
    });
  });
}
