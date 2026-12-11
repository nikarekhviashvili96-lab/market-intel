// SPEC-0008 AC-805 — the AI Digest with the fake Supabase's made-up sample digests and judgements (never a real digest):
// the Overview card (sections, tiles, a cited cause, market sentiment, watch next; light and dark), the archive, a News sentiment chip with its reason, the donut by category and by sentiment, at 375
// and 1440 px with no sideways scroll, and a screenshot of each for the PR.
import { expect, test, type Page } from "@playwright/test";
import { TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const SCREENS = "test-results/screens";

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

for (const [width, height, mobile] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });

    test(`Digest at ${width} px`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: "light" });
      await logIn(page);

      await page.goto("/markets");
      const card = page.getByTestId("digest");
      await expect(card).toBeVisible({ timeout: 20_000 });
      await expect(card).toContainText("Today's digest");
      await expect(card).toContainText("Sample digest: stocks edge up while yields ease before payrolls");
      // the data date and the writing time in Tbilisi (02:40 UTC = 06:40 in Tbilisi)
      await expect(card.getByTestId("digest-dates")).toHaveText("Close of Nov 28, 2026 · written Nov 30, 06:40 Tbilisi");
      const sections = card.getByTestId("digest-section");
      await expect(sections).toHaveCount(4);
      await expect(sections.nth(0)).toContainText("Equities");
      await expect(sections.nth(1)).toContainText("Rates & FX");
      await expect(sections.nth(2)).toContainText("Commodities");
      await expect(sections.nth(3)).toContainText("Macro");
      await expect(card.getByTestId("digest-tile")).toHaveCount(12);
      await expect(card.getByTestId("unusual")).toHaveCount(1);
      await expect(sections.nth(2).getByTestId("unusual")).toHaveText("Unusual move");
      // the one cited cause links to its headline; the uncited sections show none
      const cause = card.getByTestId("digest-cause");
      await expect(cause).toHaveCount(1);
      await expect(cause).toHaveAttribute("href", "https://example.test/news/4");
      const mood = card.getByTestId("market-sentiment");
      await expect(mood.getByTestId("vix-gauge")).toContainText("17.85");
      await expect(mood.getByTestId("vix-gauge")).toContainText("Bands are our convention");
      await expect(mood.getByTestId("news-sentiment")).toContainText("AI-scored headlines");
      await expect(mood.getByTestId("news-sentiment")).toContainText("+17");
      await expect(mood.getByTestId("breadth")).toContainText("7 of 13 up");
      await expect(mood.getByRole("link")).toHaveCount(5);
      await expect(card.getByTestId("watch-next")).toContainText("Friday's payrolls report");
      await noSidewaysScroll(page);
      await unstickHeader(page);
      await card.screenshot({ path: `${SCREENS}/digest-overview-light-${width}.png` });
      await page.emulateMedia({ colorScheme: "dark" });
      await page.reload();
      await expect(page.getByTestId("digest")).toBeVisible({ timeout: 20_000 });
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await noSidewaysScroll(page);
      await unstickHeader(page);
      await page.getByTestId("digest").screenshot({ path: `${SCREENS}/digest-overview-dark-${width}.png` });
      await page.emulateMedia({ colorScheme: "light" });
      await page.reload();

      await page.getByTestId("digest").getByRole("link", { name: "All digests" }).click();
      await page.waitForURL("**/markets/digest");
      await expect(page.getByRole("navigation", { name: "Markets" }).getByRole("link", { name: "Digest" })).toHaveAttribute("aria-current", "page");
      // Next keeps the page navigated away from in the document, hidden: count what is shown. The old bulleted
      // sample digest is left out.
      const shown = page.getByTestId("digest").filter({ visible: true });
      await expect(shown).toHaveCount(2);
      await expect(shown.first()).toContainText("Nov 30, 2026");
      await expect(page.getByText("Sample digest in the old shape")).toHaveCount(0);
      await noSidewaysScroll(page);
      await page.screenshot({ path: `${SCREENS}/digest-archive-${width}.png`, fullPage: true });

      await page.goto("/markets/news");
      const chips = page.getByTestId("sentiment").filter({ visible: true });
      await expect(chips).toHaveCount(6, { timeout: 20_000 });
      await expect(chips.first()).toHaveText("Bullish");
      await expect(chips.first()).toHaveAttribute("aria-label", "Bullish: Lower yields support equity valuations (sample).");
      await chips.first().hover();
      await expect(page.getByRole("tooltip")).toContainText("Lower yields support equity valuations (sample).");
      const donut = page.getByTestId("news-donut").filter({ visible: true });
      await expect(donut).toContainText("Headlines by category");
      await noSidewaysScroll(page);
      await page.screenshot({ path: `${SCREENS}/digest-news-${width}.png`, fullPage: true });

      await donut.getByRole("link", { name: "Sentiment" }).click();
      await page.waitForURL(/d=sentiment/);
      const byMood = page.getByTestId("news-donut").filter({ visible: true });
      await expect(byMood).toContainText("Headlines by sentiment");
      await expect(byMood).toContainText("Bullish");
      await expect(byMood).toContainText("Not judged");
      await noSidewaysScroll(page);
      await byMood.screenshot({ path: `${SCREENS}/digest-donut-sentiment-${width}.png` });
    });
  });
}
