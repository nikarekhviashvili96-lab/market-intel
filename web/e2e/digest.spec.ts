// SPEC-0008 AC-805 — the AI Digest with the fake Supabase's made-up sample digests and judgements (never a real digest):
// the Overview card (sections, tiles, a cited cause, market sentiment, watch next, Regenerate; light and dark), the full
// digest page (context, Our read, changes, What the market thinks, risks, trends, a one-per-date archive; light and dark), a News sentiment chip with its reason, the donut by category and by sentiment, at 375
// and 1440 px with no sideways scroll, and a screenshot of each for the PR.
import { expect, test, type Page } from "@playwright/test";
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
      await expect(mood.getByTestId("news-sentiment")).toContainText("+17");
      await expect(mood.getByTestId("breadth")).toContainText("7 of 13 up");
      await expect(card.getByTestId("watch-next")).toContainText("Friday's payrolls report");
      const regen = card.getByTestId("regenerate");
      await expect(regen.getByRole("button", { name: "Regenerate" })).toBeEnabled();
      await expect(regen.getByTestId("regenerate-left")).toHaveText("5 of 6 left today");
      // the archive link sits beside the headline on a desktop, below it on a phone — never above it
      const link = card.getByRole("link", { name: "Full digest and archive" });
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
      await expect(changes).toContainText("+32");
      await expect(changes).toContainText("4 of 13 up");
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
      // the archive: one entry per date, the old bulleted digest left out, no version in any link
      const archive = page.getByTestId("digest-archive").filter({ visible: true });
      await expect(archive.locator("li")).toHaveCount(14);
      await expect(archive.locator("a[href*='&v=']")).toHaveCount(0);
      await expect(page.getByText("Sample digest in the old shape")).toHaveCount(0);
      await noSidewaysScroll(page);
      await page.screenshot({ path: `${SCREENS}/digest-page-light-${width}.png`, fullPage: true });
      await page.emulateMedia({ colorScheme: "dark" });
      await page.reload();
      await expect(page.getByTestId("digest-full").filter({ visible: true })).toBeVisible({ timeout: 20_000 });
      await noSidewaysScroll(page);
      await page.screenshot({ path: `${SCREENS}/digest-page-dark-${width}.png`, fullPage: true });
      await page.emulateMedia({ colorScheme: "light" });

      // an archived day opens on the same page with its own figures
      await page.getByTestId("digest-archive").filter({ visible: true }).getByRole("link", { name: /close of 2026-11-20/ }).click();
      await page.waitForURL(/date=2026-11-20/);
      const old = page.getByTestId("digest-full").filter({ visible: true });
      await expect(old).toContainText("Sample digest for the close of 2026-11-20");
      await expect(old.getByTestId("vix-gauge")).toContainText(VIX_ON_20TH);
      // the oldest predates the full texts: short texts, no Our read
      await page.goto("/markets/digest?date=2026-11-15");
      await expect(page.getByTestId("digest-full").filter({ visible: true }).getByTestId("our-read")).toHaveCount(0);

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
