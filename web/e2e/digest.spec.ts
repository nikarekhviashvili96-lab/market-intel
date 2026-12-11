// SPEC-0008 AC-805 — the AI Digest with the fake Supabase's made-up sample digests and judgements (never a real digest):
// the Overview card, the archive, a News sentiment chip with its reason, the donut by category and by sentiment, at 375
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
      await expect(card).toContainText("Sample digest: stocks edge up as yields ease before payrolls");
      await expect(card.locator("li")).toHaveCount(4);
      await expect(card).toContainText("Watch next:");
      await expect(card).toContainText("AI-written from the engine's numbers");
      await noSidewaysScroll(page);
      await page.screenshot({ path: `${SCREENS}/digest-overview-${width}.png` });

      await card.getByRole("link", { name: "All digests" }).click();
      await page.waitForURL("**/markets/digest");
      await expect(page.getByRole("navigation", { name: "Markets" }).getByRole("link", { name: "Digest" })).toHaveAttribute("aria-current", "page");
      // Next keeps the page navigated away from in the document, hidden: count what is shown
      const shown = page.getByTestId("digest").filter({ visible: true });
      await expect(shown).toHaveCount(2);
      await expect(shown.first()).toContainText("Nov 30, 2026");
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
      const mood = page.getByTestId("news-donut").filter({ visible: true });
      await expect(mood).toContainText("Headlines by sentiment");
      await expect(mood).toContainText("Bullish");
      await expect(mood).toContainText("Not judged");
      await noSidewaysScroll(page);
      await mood.screenshot({ path: `${SCREENS}/digest-donut-sentiment-${width}.png` });
    });
  });
}
