// The Watchlist's Add box with search (owner, 2026-12-11), with the fake Supabase and its made-up Yahoo and NBG answers
// (e2e/fake-supabase.ts): suggestions while typing, a bare symbol with no exact listing (VWRA) showing the listings
// instead of "Unknown ticker", keyboard choice, a refused cryptocurrency with its reason, and the new row at once with
// its price, USD value and "loading history". Screenshots at 375 and 1440 px for the PR.
import { expect, test, type Page } from "@playwright/test";
import { FAKE_URL, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const SCREENS = "test-results/screens";

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

test.afterEach(async ({ request }) => {
  await request.post(`${FAKE_URL}/__fake/reset`);
});

for (const [width, height, mobile] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });

    test(`search and add VWRA.L at ${width} px`, async ({ page, request }) => {
      await request.post(`${FAKE_URL}/__fake/reset`);
      await page.emulateMedia({ colorScheme: "light" });
      await logIn(page);
      await page.goto("/portfolio");
      await expect(page.getByTestId("watchlist")).toBeVisible({ timeout: 20_000 });
      const box = page.getByRole("combobox", { name: "Ticker or company" });

      // typing shows the listings, each with exchange, type and currency
      await box.fill("VWRA");
      const list = page.getByTestId("ticker-suggestions");
      await expect(list.getByRole("option")).toHaveCount(2);
      const vwraL = list.getByRole("option").filter({ hasText: "VWRA.L" });
      await expect(vwraL).toContainText("London · ETF · USD");
      await expect(vwraL).toContainText("$177.72"); // US dollars on the LSE: not pence
      await page.screenshot({ path: `${SCREENS}/watchlist-search-${width}.png` });

      // Add on the bare symbol: the listings, not "Unknown ticker"
      await page.getByRole("button", { name: "Add", exact: true }).click();
      await expect(page.getByTestId("search-note")).toHaveText("No listing is called VWRA exactly — pick one of these.");
      await expect(page.getByText(/Unknown ticker/)).toHaveCount(0);
      await expect(page.getByTestId("watchlist").locator("tbody tr")).toHaveCount(8);

      // keyboard: the first listing is active; Enter adds that exact symbol
      await expect(box).toHaveAttribute("aria-activedescendant", /.+/);
      await box.press("Enter");
      const row = page.getByTestId("watchlist").locator("tbody tr").filter({ hasText: "VWRA.L" });
      await expect(row.getByTestId("local-price")).toContainText("$177.72");
      await expect(row.getByTestId("usd-value")).toContainText("$177.72");
      await expect(row.getByTestId("loading-history")).toBeVisible();
      await expect(row.locator("svg[data-points]")).toHaveAttribute("data-points", /^2\d\d$/, { timeout: 10_000 }); // a year of closes
      await expect(page.getByRole("status").filter({ hasText: "Added VWRA.L" })).toBeVisible();
      // logos at Add (owner, 2026-12-12): its issuer's logo at once — Yahoo's profile in the same request — and kept
      await expect(row.locator("[data-logo-from]")).toHaveAttribute("data-logo-from", "issuer");
      await page.screenshot({ path: `${SCREENS}/watchlist-added-${width}.png`, fullPage: true });

      // typing on after an exact match was highlighted: Enter adds what is typed now, never the stale match
      await box.fill("AAPL");
      await expect(list.getByRole("option").filter({ hasText: "AAPL" })).toHaveAttribute("aria-selected", "true");
      await box.pressSequentially("X");
      await box.press("Enter");
      await expect(page.getByRole("status").filter({ hasText: "Unknown ticker: AAPLX." })).toBeVisible();
      await expect(page.getByTestId("watchlist").locator("tbody tr th").filter({ hasText: "AAPL" })).toHaveCount(0);

      // a currency with no stored rate: its USD value at NBG's latest at once
      await box.fill("SAP.DE");
      await box.press("Enter");
      await expect(list).toBeHidden();
      const sap = page.getByTestId("watchlist").locator("tbody tr").filter({ hasText: "SAP.DE" });
      await expect(sap.getByTestId("usd-value")).toContainText("NBG today", { timeout: 10_000 });
      await expect(sap.getByTestId("local-price")).toContainText("€");
      await expect(sap.locator("[data-logo-from]")).toHaveAttribute("data-logo-from", "website"); // sap.com, not FMP (not US)

      // a cryptocurrency is listed, greyed out, with the reason
      await box.fill("bitcoin");
      const btc = list.getByRole("option").filter({ hasText: "BTC-USD" });
      await expect(btc).toHaveAttribute("aria-disabled", "true");
      await expect(btc).toContainText("BTC-USD is a cryptocurrency; only stocks, ETFs, mutual funds and indices are supported.");
      await box.press("ArrowDown"); // the keyboard reaches it; Enter explains instead of adding
      await box.press("Enter");
      await expect(page.getByTestId("search-note")).toContainText("cryptocurrency");
      await expect(page.getByTestId("watchlist").locator("tbody tr").filter({ hasText: "BTC-USD" })).toHaveCount(0);

      // the same logo after a fresh read of the page, from the registry row the Add kept it on; a row whose profile is
      // only on its quote (JNJ) and one already stored (BGEO.L) as before
      await page.reload();
      const table = page.getByTestId("watchlist");
      await expect(table.locator("tbody tr").filter({ hasText: "VWRA.L" }).locator("[data-logo-from]")).toHaveAttribute("data-logo-from", "issuer", { timeout: 20_000 });
      await expect(table.locator("tbody tr").filter({ hasText: "SAP.DE" }).locator("[data-logo-from]")).toHaveAttribute("data-logo-from", "website");
      await expect(table.locator("tbody tr").filter({ hasText: "BGEO.L" }).locator("[data-logo-from]")).toHaveAttribute("data-logo-from", "website");
      await expect(table.locator("tbody tr").filter({ hasText: "JNJ" }).locator("[data-logo-from]")).toHaveAttribute("data-logo-from", "website fmp");

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  });
}
