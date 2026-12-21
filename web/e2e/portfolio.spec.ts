// SPEC-0005 AC-506 — the Portfolio section with the fake Supabase's made-up demo portfolio (never the owner's
// holdings): Watchlist and Portfolios at 375 and 1440 px, no sideways page scroll, the total row at 100%, and a
// screenshot of each for the PR.
import { expect, test, type Page } from "@playwright/test";
import { FAKE_URL, SELL_DEMO, SELL_PORTFOLIO, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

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

// PLAN-0003 T1 (ADR-0105 decision 2): a change the database's own check refuses reaches the form in the database's
// words. The fake answers the lot edit with the recorded answer of the data API (tests/fixtures/deferred-check-error.json,
// the file the database test holds the real data API to); the form shows its sentence through updateLot, not the
// generic line. With the switch off again the same edit gets the generic line, as before this change.
test.describe("a refused change", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test.afterEach(async ({ request }) => {
    await request.post(`${FAKE_URL}/__fake/refuse-lot-edit?on=0`);
  });

  test("a refused change shows the database's own sentence", async ({ page, request }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await logIn(page);
    await page.goto("/portfolio/portfolios");
    const holdings = page.getByTestId("holdings");
    await expect(holdings).toBeVisible({ timeout: 20_000 });
    await holdings.locator("tbody tr").filter({ hasText: "AGG" }).getByRole("button", { name: /lot/ }).click();
    await holdings.getByRole("button", { name: "Edit", exact: true }).first().click();
    const form = page.getByRole("form", { name: "Edit lot of AGG" });
    await expect(form).toBeVisible();

    const message = form.locator("p[role=status]"); // the form's answer line (the button has a status of its own while saving)
    await request.post(`${FAKE_URL}/__fake/refuse-lot-edit?on=1`);
    await form.getByLabel("Quantity").fill("25");
    await form.getByRole("button", { name: "Save" }).click();
    await expect(message).toHaveText("You hold 20 on that date", { timeout: 20_000 });
    await expect(form).toBeVisible(); // a refused change leaves the form open
    await form.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SCREENS}/refused-change-1440.png` });
    await form.screenshot({ path: `${SCREENS}/refused-change-form.png` });

    // every other failure keeps the generic line: no database text reaches the form
    await request.post(`${FAKE_URL}/__fake/refuse-lot-edit?on=0`);
    await form.getByRole("button", { name: "Save" }).click();
    await expect(message).toHaveText("That did not work — reload the page and try again.", { timeout: 20_000 });
  });
});

// SPEC-0015 (PLAN-0003 T21): the Portfolios tab on the fake's "Sell cases" portfolio — the spec's dividend lot, split
// lot, main example (one sale) and a lot without a raw close. Every figure is the spec's own (§5).
const SELL_PAGE = `/portfolio/portfolios?p=${SELL_PORTFOLIO}`;
const SHOTS = ".tmp/night2/p2c/c4";

async function openSellCases(page: Page) {
  await logIn(page);
  await page.goto(SELL_PAGE);
  await expect(page.getByRole("combobox", { name: "Portfolio" })).toHaveValue(SELL_PORTFOLIO);
  await expect(page.getByTestId("holdings")).toBeVisible({ timeout: 20_000 });
}
const holdingRow = (page: Page, symbol: string) => page.getByTestId("holdings").locator(`tbody tr[data-symbol="${symbol}"]`);

test.describe("the Portfolios tab after SPEC-0015", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("H20 the dividend lot's row reads 1 000 / 1 100 / +100 / +150 / +250 and +29.41 %", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await openSellCases(page);
    const row = holdingRow(page, "ZDIV");
    await expect(row.getByTestId("holding-cost-paid")).toHaveText("$1,000.00");
    await expect(row.getByTestId("holding-market-value")).toHaveText("$1,100.00");
    await expect(row.getByTestId("holding-price-gain")).toHaveText("+$100.00");
    await expect(row.getByTestId("holding-adjustments")).toHaveText("+$150.00");
    await expect(row.getByTestId("holding-total-gain")).toHaveText("+$250.00");
    await expect(row.getByTestId("holding-return-label")).toHaveText("+29.41 % Total return, dividends reinvested");
    await expect(page.getByTestId("holdings").locator("thead")).toContainText("Dividends and adjustments (approx.)");
    // the notes: the adjustment line is not cash dividends, the total gain is not cash received
    await expect(page.getByTestId("money-lines-note")).toContainText("not the cash dividends");
    await expect(page.getByTestId("money-lines-note")).toContainText("not cash received");
    // the adjusted cost (850) is nowhere on screen, by number or by name — the lot's detail included
    await row.getByRole("button", { name: /lot/ }).click();
    await expect(page.getByTestId("lot-row")).toContainText("bought 10 at $100.00");
    const text = await page.locator("body").innerText();
    expect(text).not.toMatch(/\b850\b/);
    expect(text).not.toMatch(/adjusted cost/i);
  });

  test("the split lot shows 20 shares and +5.00 %", async ({ page }) => {
    await openSellCases(page);
    const row = holdingRow(page, "ZSPL");
    await expect(row.locator("td").nth(1)).toHaveText("20");
    await expect(row.getByTestId("holding-cost-paid")).toHaveText("$2,000.00");
    await expect(row.getByTestId("holding-market-value")).toHaveText("$2,100.00");
    await expect(row.getByTestId("holding-total-gain")).toHaveText("+$100.00");
    await expect(row.getByTestId("holding-return-label")).toHaveText("+5.00 % Total return, dividends reinvested");
    await row.getByRole("button", { name: /lot/ }).click();
    await expect(page.getByTestId("lot-row")).toContainText("bought 10 at $200.00"); // AC-1512: the figures as entered
    // the main example after its one sale (AC-1502): 6 held, unrealised +90
    const main = holdingRow(page, "ZMAIN");
    await expect(main.locator("td").nth(1)).toHaveText("6");
    await expect(main.getByTestId("holding-cost-paid")).toHaveText("$600.00");
    await expect(main.getByTestId("holding-market-value")).toHaveText("$690.00");
    await expect(main.getByTestId("holding-total-gain")).toHaveText("+$90.00");
    await expect(page.getByTestId("closed-positions")).toHaveCount(0);
  });

  test("a lot without a raw close shows the note", async ({ page }) => {
    await openSellCases(page);
    const row = holdingRow(page, "ZNOB");
    await expect(row.getByTestId("holding-total-gain")).toHaveText("—");
    await expect(row.getByTestId("holding-market-value")).toHaveText("—");
    await expect(row).toContainText("adjusted basis unavailable");
    await expect(row.getByTestId("holding-return-label")).toHaveCount(0);
    const note = page.getByTestId("basis-unavailable");
    await expect(note).toContainText("ZNOB");
    await expect(note).toContainText("adjusted basis unavailable");
    // it is in no total: 1 000 + 2 000 + 600 paid, 1 100 + 2 100 + 690 held
    await expect(page.getByTestId("holdings").locator("tfoot")).toContainText("$3,600.00");
    await expect(page.getByTestId("holdings").locator("tfoot")).toContainText("$3,890.00");
    await expect(page.getByTestId("total-weight")).toHaveText("100.00%");
  });
});

// SPEC-0015 AC-1505, AC-1509, AC-1513 (PLAN-0003 T22): the Sell form and the Sales list. The fake decides a sale as
// the database's holding check does and answers a refusal in the data API's recorded shape (code PF001).
test.describe("the Sell form", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test.afterEach(async ({ request }) => {
    await request.post(`${FAKE_URL}/__fake/reset`);
  });

  test("the Sell button opens the form pre-filled with the symbol and the quantity held today", async ({ page }) => {
    await openSellCases(page);
    await expect(page.getByTestId("sell-form")).toHaveCount(0);
    await holdingRow(page, "ZSPL").getByTestId("holding-sell").click();
    const form = page.getByTestId("sell-form");
    await expect(form.getByLabel("Holding")).toHaveValue("ZSPL");
    await expect(form.getByLabel("Quantity")).toHaveValue("20"); // today's shares, after the 2:1 split
    await expect(form.getByLabel("Sale price (USD)")).toBeVisible(); // the instrument's currency, labelled
    await expect(form.getByTestId("sale-held-qty")).toHaveText("You hold 20 on that date");
    // the quantity held on the chosen date, in that date's shares: before the split it was 10
    await form.getByLabel("Sale date").fill(SELL_DEMO.lots[1].buy_date);
    await expect(form.getByTestId("sale-held-qty")).toHaveText("You hold 10 on that date");
    // a lot without a number cannot be sold from: no button on its row
    await expect(holdingRow(page, "ZNOB").getByTestId("holding-sell")).toHaveCount(0);
    await holdingRow(page, "ZMAIN").getByTestId("holding-sell").click();
    await expect(form.getByLabel("Holding")).toHaveValue("ZMAIN");
    await expect(form.getByLabel("Quantity")).toHaveValue("6");
  });

  test("an oversized sale shows 'You hold N on that date' and the Sales list is unchanged", async ({ page }) => {
    await openSellCases(page);
    const rows = page.getByTestId("sales-list").getByTestId("sale-row");
    await expect(rows).toHaveCount(1);
    const before = (await rows.first().textContent())!;
    expect(before).toContain("+$48.00");
    await holdingRow(page, "ZMAIN").getByTestId("holding-sell").click();
    const form = page.getByTestId("sell-form");
    await form.getByLabel("Quantity").fill("7");
    await form.getByLabel("Sale price (USD)").fill("120");
    await form.getByLabel("Sale date").fill(SELL_DEMO.lastDate);
    await form.getByRole("button", { name: "Sell", exact: true }).click();
    await expect(form.getByTestId("sale-error")).toHaveText("You hold 6 on that date", { timeout: 20_000 });
    await expect(form).toBeVisible(); // a refused sale leaves the form open
    await form.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/sell-refused-1440-light.png` });
    // nothing was saved: the list and the holding are as they were, also after a fresh read
    await page.reload();
    await expect(rows).toHaveCount(1, { timeout: 20_000 });
    expect(await rows.first().textContent()).toBe(before);
    await expect(holdingRow(page, "ZMAIN").locator("td").nth(1)).toHaveText("6");
  });

  test("a saved sale appears with its realised figure", async ({ page }) => {
    await openSellCases(page);
    const rows = page.getByTestId("sales-list").getByTestId("sale-row");
    // the demo's own sale: 4 of the main example at 112 — cost paid 400, proceeds 448, realised +48 (AC-1502)
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText("$400.00");
    await expect(rows.first()).toContainText("$448.00");
    await expect(rows.first()).toContainText("+$48.00");
    await expect(rows.first()).toContainText("+12.00 % Total return, dividends reinvested");

    await holdingRow(page, "ZMAIN").getByTestId("holding-sell").click();
    const form = page.getByTestId("sell-form");
    await form.getByLabel("Quantity").fill("2");
    await form.getByLabel("Sale price (USD)").fill("120");
    await form.getByLabel("Sale date").fill(SELL_DEMO.lastDate);
    await form.getByRole("button", { name: "Sell", exact: true }).click();
    await expect(rows).toHaveCount(2, { timeout: 20_000 });
    await expect(form).toHaveCount(0); // saved: the form closes
    // 2 of the first lot (bought at 100) sold at 120: cost paid 200, proceeds 240, realised +40
    const saved = rows.first(); // newest first
    await expect(saved).toContainText("$200.00");
    await expect(saved).toContainText("$240.00");
    await expect(saved).toContainText("+$40.00");
    await expect(holdingRow(page, "ZMAIN").locator("td").nth(1)).toHaveText("4");
    await expect(page.getByTestId("sale-pending")).toHaveCount(0);

    // a sale dated after the latest stored close is listed as pending and changes nothing yet (AC-1510)
    await holdingRow(page, "ZDIV").getByTestId("holding-sell").click();
    await form.getByLabel("Quantity").fill("1");
    await form.getByLabel("Sale price (USD)").fill("111");
    await form.getByRole("button", { name: "Sell", exact: true }).click(); // the date stays today: no close yet
    await expect(rows).toHaveCount(3, { timeout: 20_000 });
    await expect(page.getByTestId("sale-pending")).toContainText("ZDIV");
    await expect(holdingRow(page, "ZDIV").locator("td").nth(1)).toHaveText("10");

    // edit and delete: the saved sale becomes 6 — the main example is sold in full and moves to "Closed positions"
    const mine = rows.filter({ hasText: "$240.00" });
    await mine.getByRole("button", { name: "Edit", exact: true }).click();
    const edit = page.getByRole("form", { name: "Edit sale of ZMAIN" });
    await edit.getByLabel("Quantity").fill("6");
    await edit.getByRole("button", { name: "Save" }).click();
    await expect(page.getByTestId("closed-positions")).toContainText("ZMAIN", { timeout: 20_000 });
    await expect(page.getByTestId("closed-positions")).toContainText("$1,168.00"); // proceeds 448 + 720
    await expect(holdingRow(page, "ZMAIN")).toHaveCount(0);
    const edited = rows.filter({ hasText: "$720.00" });
    await edited.getByRole("button", { name: "Delete", exact: true }).click();
    await edited.getByRole("button", { name: "Delete sale" }).click();
    await expect(rows).toHaveCount(2, { timeout: 20_000 });
    await expect(holdingRow(page, "ZMAIN").locator("td").nth(1)).toHaveText("6");
    await expect(page.getByTestId("closed-positions")).toHaveCount(0);
  });
});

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
      await expect(rows).toHaveCount(8);
      // SPEC-0010 REQ-1014: a London stock in pounds, with its USD value and market cap in both currencies
      const bgeo = rows.filter({ hasText: "BGEO.L" });
      await expect(bgeo.getByTestId("local-price")).toContainText("£");
      await expect(bgeo.getByTestId("usd-value")).toContainText("$");
      await expect(bgeo.getByTestId("market-cap")).toContainText("£5.33B");
      await expect(rows.filter({ hasText: "VOO" }).getByTestId("local-price")).toContainText("$");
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
      await expect(page.getByTestId("holdings").locator("tbody tr")).toHaveCount(6); // six tickers, VOO in two lots
      // SPEC-0010 REQ-1015: the GBP holding in pounds with local, FX and USD returns; the note on rates
      const bgeo = page.getByTestId("holdings").locator("tbody tr").filter({ hasText: "BGEO.L" });
      await expect(bgeo).toContainText("£");
      await expect(bgeo.getByTestId("fx-returns")).toContainText("FX");
      // logos (owner, 2026-12-12): the same profile and sources as on the Watchlist — its website, never FMP's banner
      await expect(bgeo.locator("[data-logo-from]")).toHaveAttribute("data-logo-from", "website");
      await expect(page.getByTestId("holdings").locator("tbody tr").filter({ hasText: "AGG" }).locator("[data-logo-from]").first())
        .toHaveAttribute("data-logo-from", "issuer fmp");
      await expect(page.getByTestId("fx-note")).toContainText("official rates");
      await expect(page.getByTestId("performance-chart")).toBeVisible();
      await page.getByRole("group", { name: "View" }).getByRole("button", { name: "All" }).click();
      await page.getByRole("group", { name: "Period", exact: true }).getByRole("button", { name: "5Y" }).click();
      await expect(page.getByTestId("performance-chart").locator(".recharts-line")).toHaveCount(6); // five coloured tickers + portfolio; the sixth ticker is Other and is not drawn (REQ-1618)
      await noSidewaysScroll(page);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: `${SCREENS}/portfolios-${width}.png`, fullPage: true });
    });

    // PLAN-0003 T21: the owner's look — the Sell cases portfolio, light and dark
    test(`Sell cases at ${width} px`, async ({ page }) => {
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        if (scheme === "light") await openSellCases(page);
        else await page.reload();
        await expect(page.getByTestId("holdings")).toBeVisible({ timeout: 20_000 });
        await expect(page.getByTestId("performance-chart")).toBeVisible();
        await noSidewaysScroll(page);
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: `${SHOTS}/sell-cases-${width}-${scheme}.png`, fullPage: true });
        // PLAN-0003 T22: the open Sell form
        await holdingRow(page, "ZMAIN").getByTestId("holding-sell").click();
        const form = page.getByTestId("sell-form");
        await expect(form.getByLabel("Quantity")).toHaveValue("6");
        await noSidewaysScroll(page);
        if (width === 1440) {
          // on a desktop the ten columns and both row buttons fit the card: nothing is cut off
          const cut = await page.getByTestId("holdings").evaluate((t) => t.parentElement!.scrollWidth - t.parentElement!.clientWidth);
          expect(cut, `the holdings table is ${cut}px wider than its card`).toBeLessThanOrEqual(0);
        }
        await form.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${SHOTS}/sell-form-${width}-${scheme}.png` });
      }
    });

    test(`Overview tiles show the logos from the registry row at ${width} px`, async ({ page }) => {
      await logIn(page);
      await page.goto("/markets");
      const spy = page.getByTestId("tile").filter({ has: page.locator('[data-logo-from]') }).filter({ hasText: "SPY" }).first();
      await expect(spy.locator("[data-logo-from]")).toHaveAttribute("data-logo-from", "issuer fmp", { timeout: 20_000 });
    });

    // SPEC-0007 AC-704: the Analytics tab with the demo portfolio — the six panels, EWJ's young-enough history, the
    // sample targets at 100 %, and the Portfolios tab's benchmark chart with its three lines
    test(`Analytics at ${width} px`, async ({ page }) => {
      test.setTimeout(240_000); // D-064: four tabs, then each in light and dark
      await page.emulateMedia({ colorScheme: "light" });
      await logIn(page);
      // D-050: with no ?p= only the picker shows and nothing is computed
      await page.goto("/portfolio/analytics");
      await expect(page.getByRole("navigation", { name: "Portfolio" }).getByRole("link", { name: "Analytics" })).toHaveAttribute("aria-current", "page");
      await expect(page.getByTestId("choose-portfolio")).toHaveText("Choose a portfolio to analyse.");
      await expect(page.getByRole("combobox", { name: "Portfolio" })).toHaveValue("");
      await expect(page.getByTestId("risk-tiles")).toHaveCount(0);
      await expect(page.getByRole("navigation", { name: "Window" })).toHaveCount(0);
      await noSidewaysScroll(page);
      await page.screenshot({ path: `${SCREENS}/analytics-empty-${width}.png`, fullPage: true });
      await page.getByRole("combobox", { name: "Portfolio" }).selectOption("00000000-0000-4000-8000-0000000000d1");
      await page.waitForURL(/p=00000000-0000-4000-8000-0000000000d1/);

      for (const w of ["1Y", "3Y", "5Y"] as const) {
        await page.goto(`/portfolio/analytics?p=00000000-0000-4000-8000-0000000000d1&w=${w}`);
        await expect(page.getByTestId("risk-tiles")).toBeVisible({ timeout: 20_000 });
        await expect(page.getByTestId("risk-tiles").locator("li")).toHaveCount(4); // owner, 2026-12-15: the four in the top row are not repeated
        await expect(page.getByTestId("as-of")).toContainText("daily returns");
        await expect(page.getByRole("navigation", { name: "Window" }).getByRole("link", { name: w })).toHaveAttribute("aria-current", "page");
        await noSidewaysScroll(page);
        await page.screenshot({ path: `${SCREENS}/analytics-${w}-${width}.png`, fullPage: true });
      }

      // D-064: the KPI strip and the four tabs, each kept in the address; the methodology drawer
      const P = "/portfolio/analytics?p=00000000-0000-4000-8000-0000000000d1";
      await page.goto(P);
      await expect(page.getByTestId("risk-tiles")).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId("kpi-strip").locator("li")).toHaveCount(6);
      await expect(page.getByTestId("kpi-diff").first()).toContainText("vs benchmark");
      await expect(page.getByRole("navigation", { name: "Analytics view" }).getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
      // owner, 2026-12-15: the Risk block no longer repeats the top row's four figures; their details are in the top tiles
      const riskLabels = (await page.getByTestId("risk-tiles").locator("li").allInnerTexts()).map((t) => t.split("\n")[0].trim().toLowerCase());
      for (const repeated of ["sharpe", "volatility", "max drawdown", "var 95%"]) expect(riskLabels, `Risk block labels: ${riskLabels.join(" | ")}`).not.toContain(repeated);
      const strip = page.getByTestId("kpi-strip");
      await expect(strip.locator("li", { hasText: "Sharpe" }).getByTestId("kpi-detail")).toContainText(/Rf \d+\.\d\d% \(avg 3M T-bill\)/);
      await expect(strip.locator("li", { hasText: "Max drawdown" }).getByTestId("kpi-detail")).toContainText(/\d{4} → \w+ \d+, \d{4}|none in the window/);
      await expect(strip.locator("li", { hasText: "VaR 95%" }).getByTestId("kpi-detail")).toContainText(/\$[\d,]+\.\d\d in one day/);
      // the benchmark bar: its label, and a different colour for every segment
      await expect(page.getByTestId("composition-label")).toHaveText("Benchmark mix");
      const segmentColours = await page.getByTestId("composition").locator("[role=img] > span").evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor));
      expect(segmentColours.length).toBeGreaterThanOrEqual(2);
      expect(new Set(segmentColours).size, `segment colours: ${segmentColours.join(" | ")}`).toBe(segmentColours.length);
      await expect(page.getByTestId("composition")).toContainText("SPY");
      await expect(page.getByTestId("composition")).toContainText("IEMG"); // BGEO.L: emerging-market equity by default (SPEC-0016 REQ-1652)
      await expect(page.getByTestId("close-times")).toContainText("Markets close at different times");
      await expect(page.getByTestId("extra-tiles").locator("li")).toHaveCount(8);
      await expect(page.getByTestId("holding-stats").locator("tbody tr")).toHaveCount(6);
      await page.getByTestId("holding-stats").getByRole("button", { name: /Volatility/ }).click();
      await expect(page.getByTestId("holding-stats").locator("th[aria-sort=descending]")).toContainText("Volatility");
      await expect(page.getByTestId("scatter")).toBeVisible();
      await expect(page.getByRole("link", { name: "5Y" })).toHaveAttribute("href", /w=5Y/);
      await page.getByRole("button", { name: "Methodology" }).click();
      await expect(page.getByTestId("methodology")).toBeVisible();
      await expect(page.getByTestId("methodology")).toContainText("slightly lower the measured volatility and correlation");
      await expect(page.getByTestId("methodology")).toContainText("Markets close at different times");
      await page.screenshot({ path: `${SCREENS}/analytics-methodology-${width}.png` });
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("methodology")).toBeHidden();

      await page.getByRole("navigation", { name: "Analytics view" }).getByRole("link", { name: "Risk" }).click();
      await page.waitForURL(/tab=risk/);
      await expect(page.getByTestId("decomposition")).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId("decomposition-total")).toContainText("100.0%");
      await expect(page.getByTestId("underwater")).toBeVisible();
      await expect(page.getByTestId("drawdowns").locator("tbody tr")).toHaveCount(5);
      await expect(page.getByTestId("rolling").locator(".recharts-line")).toHaveCount(3);
      await expect(page.getByTestId("correlation").locator("tbody tr")).toHaveCount(6);
      await expect(page.getByTestId("histogram")).toContainText("excess kurtosis");
      // the window switch keeps the tab
      await expect(page.getByRole("navigation", { name: "Window" }).getByRole("link", { name: "5Y" })).toHaveAttribute("href", /tab=risk/);

      await page.goto(`${P}&tab=scenarios`);
      await expect(page.getByTestId("stress-row")).toHaveCount(3, { timeout: 20_000 });
      await expect(page.getByTestId("stress-q4-2018").locator("tbody tr")).toHaveCount(7); // six holdings + total
      await expect(page.getByTestId("market-shock")).toContainText("measured against SPY");
      await expect(page.getByTestId("market-shock-portfolio")).toContainText("%");
      await expect(page.getByTestId("custom-shock-total")).toContainText("%");

      await page.goto(`${P}&tab=planning`);
      await expect(page.getByTestId("planner")).toContainText("Illustrative, not a forecast.", { timeout: 20_000 });
      await expect(page.getByTestId("plan-percentiles").locator("tbody tr")).toHaveCount(5);
      await expect(page.getByTestId("prob-target")).toContainText("%");
      await page.getByRole("button", { name: "Custom μ / σ" }).click();
      await expect(page.getByTestId("prob-loss")).toContainText("%");
      await expect(page.getByTestId("targets-total")).toHaveText("100.00%");
      await expect(page.getByTestId("fee-impact").locator("tbody tr")).toHaveCount(4);
      await noSidewaysScroll(page);
      // D-086: a 20-year projection is shown in whole dollars — no figure in the fee table carries cents
      await expect(page.getByTestId("fee-impact").locator("tbody")).not.toContainText(/\.\d\d\b/);
      await page.evaluate(() => document.fonts.ready); // the widths below are read in the fonts the page ends up with
      for (const id of ["rebalancer", "fee-impact"]) {
        // needed = the narrowest the table can be drawn (its width as `min-content`); card = the room it has.
        // The message names both and the fonts, so a failure in CI says which table, by how much, and in which font.
        const m = await page.getByTestId(id).locator("table").evaluate((t) => {
          const card = t.parentElement!;
          const cell = t.querySelector("tbody td") ?? t;
          const before = t.style.width;
          t.style.width = "min-content";
          const needed = Math.ceil(t.getBoundingClientRect().width);
          t.style.width = before;
          return {
            cut: card.scrollWidth - card.clientWidth, needed, card: card.clientWidth,
            font: getComputedStyle(cell).fontFamily.split(",")[0].trim(),
            loaded: [...new Set([...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family))].join(" | ") || "none",
          };
        });
        const what = `${id} table fits its card: needs ${m.needed}px, card ${m.card}px, cut ${m.cut}px, font ${m.font}, loaded: ${m.loaded}`;
        expect(m.cut, what).toBeLessThanOrEqual(0);
        expect(m.needed, what).toBeLessThanOrEqual(m.card);
      }

      // D-065 (Batch 2): Performance, Exposures, the Planning tools, the IPS line and the factsheet
      await page.goto(`${P}&tab=performance&bench=today`);
      await expect(page.getByTestId("performance-row")).toHaveCount(4, { timeout: 30_000 });
      await expect(page.getByTestId("performance")).toContainText("Since inception");
      await expect(page.getByTestId("contribution-total")).toContainText("%");
      await expect(page.getByTestId("brinson-residual")).toContainText("pp");
      // SPEC-0016 AC-1653: both returns on the Brinson card, each named. Every demo class has its ETF's closes, so
      // nothing is left out: the two are the same figure and there is no gap note (the left-out case: the unit test).
      await expect(page.getByTestId("brinson-summary")).toContainText("Brinson portfolio return");
      await expect(page.getByTestId("brinson-summary")).toContainText("Time-weighted return");
      await expect(page.getByTestId("brinson-twr")).toHaveText((await page.getByTestId("brinson-portfolio").textContent())!);
      await expect(page.getByTestId("brinson-twr")).toContainText("%");
      await expect(page.getByTestId("brinson-gap")).toHaveCount(0);
      await expect(page.getByTestId("active-share")).toHaveText("0.0%"); // "Today's mix (hindsight)": active weights 0 by construction
      await expect(page.getByTestId("monthly-heatmap")).toBeVisible();
      await expect(page.getByTestId("factor-row")).toHaveCount(2);
      await page.getByRole("navigation", { name: "Benchmark weights" }).getByRole("link", { name: "Your targets" }).click();
      await page.waitForURL(/bench=targets/);
      await expect(page.getByTestId("active-share")).not.toHaveText("0.0%", { timeout: 30_000 });
      await expect(page.getByTestId("ips-banner")).toContainText("IPS:");
      await noSidewaysScroll(page);

      await page.goto(`${P}&tab=exposures`);
      await expect(page.getByTestId("concentration")).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId("exposure-sector")).toContainText("Fund (not looked through)");
      await expect(page.getByTestId("exposure-sector")).toContainText("Technology");
      await expect(page.getByTestId("exposure-currency")).toContainText("GBP");
      await expect(page.getByTestId("income")).toContainText("$");
      await noSidewaysScroll(page);

      await page.goto(`${P}&tab=planning&mix=VOO:60,AGG:40&cand=SPY&cw=10`);
      await expect(page.getByTestId("whatif").locator("tbody tr")).toHaveCount(8, { timeout: 30_000 });
      await expect(page.getByTestId("candidate-correlation")).not.toHaveText("—");
      await expect(page.getByTestId("trades").locator("tbody tr").first()).toBeVisible();
      await expect(page.getByTestId("ips-checks").locator("tbody tr")).toHaveCount(5);
      await noSidewaysScroll(page);
      await page.screenshot({ path: `${SCREENS}/analytics-planning-tools-${width}.png`, fullPage: true });

      await page.goto(`/portfolio/analytics/factsheet?p=00000000-0000-4000-8000-0000000000d1&w=3Y`);
      await expect(page.getByTestId("factsheet-kpis")).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId("factsheet-performance").locator("tbody tr")).toHaveCount(4);
      await expect(page.getByRole("button", { name: "Print / Save as PDF" })).toBeVisible();
      await page.screenshot({ path: `${SCREENS}/factsheet-${width}.png`, fullPage: true });
      await page.emulateMedia({ media: "print" });
      await expect(page.getByRole("button", { name: "Print / Save as PDF" })).toBeHidden();
      if (width === 1440) {
        const pdf = await page.pdf({ path: `${SCREENS}/factsheet.pdf`, format: "A4", printBackground: true });
        expect(pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g)?.length, "the factsheet fits one A4 page").toBe(1);
      }
      await page.emulateMedia({ media: "screen" });

      // screenshots of each tab, light and dark
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        for (const tab of ["overview", "performance", "risk", "exposures", "scenarios", "planning"] as const) {
          await page.goto(`${P}&tab=${tab}`);
          await expect(page.getByTestId("kpi-strip")).toBeVisible({ timeout: 20_000 });
          await noSidewaysScroll(page);
          await page.screenshot({ path: `${SCREENS}/analytics-${tab}-${width}-${scheme}.png`, fullPage: true });
        }
      }
      await page.emulateMedia({ colorScheme: "light" });

      await page.goto("/portfolio/portfolios");
      await expect(page.getByTestId("benchmark-chart").locator(".recharts-line")).toHaveCount(3, { timeout: 20_000 });
      await page.getByTestId("benchmark-chart").scrollIntoViewIfNeeded();
      await page.getByTestId("benchmark-chart").locator("..").locator("..").screenshot({ path: `${SCREENS}/benchmark-chart-${width}.png` });
    });
  });
}
