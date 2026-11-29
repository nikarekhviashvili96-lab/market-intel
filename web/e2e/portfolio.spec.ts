// SPEC-0005 AC-506 — the Portfolio section with the fake Supabase's made-up demo portfolio (never the owner's
// holdings): Watchlist and Portfolios at 375 and 1440 px, no sideways page scroll, the total row at 100%, and a
// screenshot of each for the PR.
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

    test(`Watchlist at ${width} px`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: "light" });
      await logIn(page);
      await page.goto("/portfolio");
      await expect(page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Portfolio" })).toHaveAttribute("aria-current", "page");
      await expect(page.getByRole("navigation", { name: "Portfolio" }).getByRole("link", { name: "Watchlist" })).toHaveAttribute("aria-current", "page");
      await expect(page.getByTestId("watchlist")).toBeVisible({ timeout: 20_000 });
      const rows = page.getByTestId("watchlist").locator("tbody tr");
      await expect(rows).toHaveCount(7);
      await expect(rows.first()).toContainText("VOO");
      await expect(page.getByTestId("loading-prices")).toHaveCount(0);
      await noSidewaysScroll(page);
      await page.screenshot({ path: `${SCREENS}/watchlist-${width}.png`, fullPage: true });
    });

    test(`Portfolios at ${width} px`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: "light" });
      await logIn(page);
      await page.goto("/portfolio/portfolios");
      await expect(page.getByRole("combobox", { name: "Portfolio" })).toHaveValue("00000000-0000-4000-8000-0000000000d1");
      await expect(page.getByTestId("summary")).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId("summary")).toContainText("Market value");
      await expect(page.getByTestId("total-weight")).toHaveText("100.00%");
      await expect(page.getByTestId("holdings").locator("tbody tr")).toHaveCount(5); // five tickers, VOO in two lots
      await expect(page.getByTestId("performance-chart")).toBeVisible();
      await page.getByRole("group", { name: "View" }).getByRole("button", { name: "All" }).click();
      await page.getByRole("group", { name: "Period" }).getByRole("button", { name: "5Y" }).click();
      await expect(page.getByTestId("performance-chart").locator(".recharts-line")).toHaveCount(6); // 5 tickers + portfolio
      await noSidewaysScroll(page);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: `${SCREENS}/portfolios-${width}.png`, fullPage: true });
    });
  });
}
