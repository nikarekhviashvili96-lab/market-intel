// SPEC-0011 AC-1102, AC-1103 — the company page with Yahoo's real answers of 2026-12-12 served by the fake
// (e2e/fake-supabase.ts; the 5-year and all-history lines are made up around the real price): BGEO.L, MSFT and VWRA.L
// at 375 and 1440 px, light and dark, no sideways scroll, every section that applies, and a screenshot of each.
// Plus: a ticker on the Watchlist opens its page, and pence are shown as pounds.
import AxeBuilder from "@axe-core/playwright";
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

    for (const scheme of ["light", "dark"] as const) {
      test(`BGEO.L, MSFT, VWRA.L at ${width} px, ${scheme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await logIn(page);

        await page.goto("/company/BGEO.L");
        await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
        await expect(page.getByTestId("company-header")).toBeVisible({ timeout: 30_000 });
        await expect(page.getByRole("heading", { level: 1 })).toHaveText("Lion Finance Group PLC");
        // GBp → £: Yahoo's 12,560 pence is £125.60; the USD value at the stored official rate; the as-of line
        await expect(page.getByTestId("quote")).toContainText("£125.60");
        await expect(page.getByTestId("quote")).toContainText("−1.41%");
        await expect(page.getByTestId("usd-value")).toContainText("$");
        await expect(page.getByTestId("as-of")).toContainText("market closed");
        await expect(page.getByTestId("key-stats")).toContainText("£151.60"); // the analysts' mean target, pence → pounds
        await expect(page.getByTestId("in-portfolio")).toBeVisible();
        await expect(page.getByTestId("position")).toContainText("Local return");
        await expect(page.getByTestId("financials")).toContainText("GEL");
        await expect(page.getByTestId("analysts")).toBeVisible();
        await expect(page.getByTestId("news").locator("li")).toHaveCount(3); // "Georgia Capital …" does not name Lion Finance
        await expect(page.getByTestId("price-chart").locator(".recharts-line")).toBeVisible();
        await noSidewaysScroll(page);
        await page.screenshot({ path: `${SCREENS}/company-BGEO.L-${scheme}-${width}.png`, fullPage: true });

        await page.goto("/company/MSFT");
        await expect(page.getByTestId("company-header")).toBeVisible({ timeout: 30_000 });
        await expect(page.getByRole("heading", { level: 1 })).toHaveText("Microsoft Corporation");
        await expect(page.getByTestId("usd-value")).toHaveCount(0); // already in dollars
        await expect(page.getByTestId("profile")).toContainText("223,000");
        await page.getByTestId("range-1Y").click();
        await expect(page.getByTestId("range-1Y")).toHaveAttribute("aria-pressed", "true");
        await noSidewaysScroll(page);
        await page.screenshot({ path: `${SCREENS}/company-MSFT-${scheme}-${width}.png`, fullPage: true });

        await page.goto("/company/VWRA.L");
        await expect(page.getByTestId("company-header")).toBeVisible({ timeout: 30_000 });
        await expect(page.getByTestId("fund-facts")).toContainText("Vanguard Group (Ireland) Limited");
        await expect(page.getByTestId("fund-facts")).toContainText("Expense ratio—");
        await expect(page.getByTestId("holdings").locator("li")).toHaveCount(10);
        await expect(page.getByTestId("financials")).toHaveCount(0);
        await expect(page.getByTestId("analysts")).toHaveCount(0);
        await expect(page.getByRole("button", { name: "+ Add to Watchlist" })).toBeVisible();
        await noSidewaysScroll(page);
        await page.screenshot({ path: `${SCREENS}/company-VWRA.L-${scheme}-${width}.png`, fullPage: true });
      });
    }
  });
}

test("a ticker on the Watchlist opens its company page", async ({ page }) => {
  await logIn(page);
  await page.goto("/portfolio");
  await expect(page.getByTestId("watchlist")).toBeVisible({ timeout: 20_000 });
  await page.getByTestId("watchlist").getByRole("link", { name: "MSFT", exact: true }).click();
  await page.waitForURL("**/company/MSFT");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Microsoft Corporation", { timeout: 30_000 });
  await expect(page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Portfolio" })).toHaveAttribute("aria-current", "page");
});

test("an unknown ticker says so; a lower-case one is redirected", async ({ page }) => {
  await logIn(page);
  await page.goto("/company/msft");
  await page.waitForURL("**/company/MSFT");
  await page.goto("/company/NOPE1");
  await expect(page.getByText("Yahoo Finance has nothing for NOPE1")).toBeVisible({ timeout: 30_000 });
});

test("no accessibility or contrast error on the company page; its controls are at least 44 px tall", async ({ page }) => {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await logIn(page);
    for (const symbol of ["BGEO.L", "VWRA.L"]) {
      await page.goto(`/company/${symbol}`);
      await expect(page.getByTestId("company-header")).toBeVisible({ timeout: 30_000 });
      await page.waitForLoadState("networkidle");
      const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      expect(axe.violations.map((v) => `${scheme} ${symbol}: ${v.id} — ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
      const small = await page.$$eval("main button", (els) =>
        els.filter((el) => (el as HTMLElement).offsetParent !== null).map((el) => ({ t: el.textContent, h: el.getBoundingClientRect().height })).filter((x) => x.h < 44),
      );
      expect(small).toEqual([]);
    }
    await page.context().clearCookies();
  }
});
