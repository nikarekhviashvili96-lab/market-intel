// SPEC-0012 AC-1203, AC-1204 — the Georgia page's four sections in order and News → Georgia, with the fake's sample
// data (e2e/fake-supabase.ts), at 375 and 1440 px, light and dark: no sideways scroll, no axe violation, and a
// screenshot of each under test-results/screens.
import AxeBuilder from "@axe-core/playwright";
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

async function checks(page: Page, what: string) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  // the list is also the failure's own first line, so the gate's last lines name the rule and the element (D-086):
  // the red CI runs of 2026-12-23 said only that the list was not empty
  const found = axe.violations.map((v) => `${what}: ${v.id} — ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
  expect(found, `accessibility: ${found.join("; ")}`).toEqual([]);
}

for (const [width, height, mobile] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });

    for (const scheme of ["light", "dark"] as const) {
      test(`Georgia page and News → Georgia at ${width} px, ${scheme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await logIn(page);

        await page.goto("/economy/georgia");
        // the owner's order of 2026-12-25: the key line, every group and chart open, then the news
        const sections = page.locator("main section[aria-label]");
        const key = page.getByRole("region", { name: "Georgia key figures" });
        await expect(key).toBeVisible({ timeout: 30_000 });
        await expect(key.getByTestId("tile")).toHaveCount(4);
        await expect(page.locator("main details"), "nothing is folded").toHaveCount(0);
        // the owner's order of 2026-12-26, COUNTRY PAGES: "Row 1: four key figures ... Georgia: policy rate, inflation,
        // real GDP growth, unemployment. Row 2: the main chart two thirds, exchange rates in one card one third
        // (Georgia: dollar, euro, pound) ... Georgia: the Pension Fund's figures one third and its unit-price chart
        // two thirds, then the news."
        const rates = page.getByRole("region", { name: "Exchange rates" });
        await expect(rates).toBeVisible();
        const labels = await sections.evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
        expect(labels).toEqual([
          "What is happening", // the owner's block of SPEC-0018 step D (PLAN-0014 T7), first on the page
          "Georgia key figures",
          "Inflation and the policy rate",
          "Exchange rates",
          "Pension Fund of Georgia",
          "The three pension portfolios",
          "Georgia news",
        ]);
        // the three rates stand in their card and nowhere else; the National Bank's and Geostat's other figures are
        // all in the key line, so neither group has a card of its own left ("A figure appears once on a page")
        expect(await rates.getByTestId("tile").evaluateAll((els) => els.map((e) => e.getAttribute("title")))).toEqual(["GEL per USD", "GEL per EUR", "GEL per GBP"]);
        expect(await key.getByTestId("tile").evaluateAll((els) => els.map((e) => e.getAttribute("title")))).toEqual(["Georgia Policy Rate", "Georgia CPI, YoY", "Georgia Real GDP, YoY", "Georgia Unemployment"]);
        await expect(page.locator("main").getByTestId("tile"), "every figure once: the eleven of before and the pound").toHaveCount(12);
        const unemployment = key.getByTestId("tile").filter({ hasText: "Georgia Unemployment" });
        await expect(unemployment).toHaveCount(1);
        await expect(unemployment).toContainText("2025"); // an annual figure is dated by its year
        // the sources the two groups' headings named are named in the sources' line at the end of the page
        await expect(page.locator("main footer")).toContainText("National Bank of Georgia");
        await expect(page.locator("main footer")).toContainText("Geostat");
        const pension = page.getByRole("region", { name: "Pension Fund of Georgia" });
        await expect(pension.getByTestId("tile")).toHaveCount(5);
        await expect(pension).toContainText("₾");
        await expect(pension).toContainText("Conservative portfolio, YTD");
        await expect(pension).toContainText("Pension participants");
        await expect(page.getByTestId("pension-chart").locator(".recharts-line")).toHaveCount(3);
        // "each with its date, so that I see how old it is" (owner, 2026-12-25): on every figure, whole, and on the chart
        const dates = await pension.getByTestId("tile-date").evaluateAll((els) => els.map((e) => ({ text: e.textContent ?? "", cut: e.scrollWidth > e.clientWidth })));
        expect(dates.map((d) => d.text)).toEqual([...Array(4).fill(expect.stringMatching(/^[A-Z][a-z]{2} \d{1,2}, \d{4}$/)), expect.stringMatching(/^[A-Z][a-z]{2} \d{4}$/)]);
        expect(dates.filter((d) => d.cut), "no date is cut").toEqual([]);
        await expect(page.getByRole("region", { name: "The three pension portfolios" })).toContainText(/Latest: [A-Z][a-z]{2} \d{1,2}, \d{4}\./);
        const news = page.getByRole("region", { name: "Georgia news" });
        await expect(news.getByRole("heading", { level: 2, name: "More Georgia news", exact: true })).toBeVisible();
        await expect(page.getByRole("main").getByText("Latest Georgia news", { exact: true }), "the old heading is gone").toHaveCount(0);
        await expect(news.getByRole("list", { name: "More Georgia news" }).locator("li")).toHaveCount(5);
        // the country page shows two of the four topics (SPEC-0018 REQ-1809, step C); News → Georgia below keeps all four
        for (const words of ["Snowfall", "Politics", "Business", "Kutaisi"]) await expect(news).not.toContainText(words);
        await expect(news).toContainText("Banking");
        // "No long description under a page title": the line that said "shows two topics only" went with it
        await expect(page.locator("main header p")).toHaveCount(0);
        // … and the one fact only it held stands under the news heading: which topics the list shows
        await expect(news.getByTestId("news-topics")).toHaveText("Economy & finance and Banking only");
        await checks(page, `georgia ${scheme} ${width}`);
        await page.screenshot({ path: `${SCREENS}/georgia-${scheme}-${width}.png`, fullPage: true });

        await news.getByRole("link", { name: "All Georgia news →" }).click();
        await expect(page).toHaveURL(/\/news\/georgia$/);
        const toggle = page.getByRole("navigation", { name: "News", exact: true }); // the section's tab row (SPEC-0018 REQ-1815)
        await expect(toggle.getByRole("link", { name: "Georgia" })).toHaveAttribute("aria-current", "page");
        // six from the outlets, one from Google News; the fake's eighth, "Snowfall closes a mountain road", is stored
        // but matches none of the four topics, so it is in no list and in no count (owner, 2026-12-20)
        await expect(page.getByRole("list", { name: "Market news" }).locator("li")).toHaveCount(7);
        await expect(page.getByRole("main")).not.toContainText("Snowfall");
        await expect(page.getByRole("main")).toContainText("Shows four topics only: Economy & finance, Banking, Politics, Business.");
        await expect(page.getByRole("navigation", { name: "Category" }).getByRole("link", { name: /^All/ })).toContainText("7");
        await expect(page.getByTestId("news-donut")).not.toContainText("Other");
        await expect(page.getByTestId("news-outlets")).toContainText("Netgazeti");
        // SPEC-0016 AC-1651: a Google News item shows the publisher its <source> named, not "Google News"
        await expect(page.getByRole("list", { name: "Market news" })).toContainText("Sample Agency");
        await expect(page.getByTestId("news-outlets")).toContainText("Sample Agency");
        await expect(page.getByTestId("news-donut")).toContainText("Politics");
        await checks(page, `news georgia ${scheme} ${width}`);
        await page.screenshot({ path: `${SCREENS}/news-georgia-${scheme}-${width}.png`, fullPage: true });

        // a chip keeps the region; Global is one click back and shows the market news again
        await page.getByRole("navigation", { name: "Category" }).getByRole("link", { name: /^Politics/ }).click();
        await expect(page).toHaveURL(/\/news\/georgia\?c=Politics/);
        await toggle.getByRole("link", { name: "Global" }).click();
        await expect(page).toHaveURL(/\/news\/global$/);
        await expect(page.getByRole("list", { name: "Market news" }).locator("li")).toHaveCount(10); // 12 headlines, 10 a page (SPEC-0013)
      });
    }
  });
}

// The Pension Fund's pages open again (owner, 2026-12-25, changing D-096), for whoever could read them before: the
// fund's source is shareable, so a viewer too. (The sample data stores the five series the Georgia page shows.)
test("the Pension Fund's series pages open, to the owner and to a viewer, each with a date", async ({ page }) => {
  test.setTimeout(180_000);
  const role = (name: "owner" | "viewer") => fetch(`${FAKE_URL}/__fake/today?role=${name}`, { method: "POST" });
  await logIn(page);
  try {
    for (const who of ["owner", "viewer"] as const) {
      await role(who);
      for (const id of ["PFGNAV", "PFGUNITCONS", "PFGUNITBAL", "PFGUNITDYN", "PFGPARTICIPANTS"]) {
        await page.goto(`/series/${id}`);
        await expect(page.getByTestId("series-chart"), `${who}, ${id}`).toBeVisible({ timeout: 30_000 });
        await expect(page.getByRole("main"), `${who}, ${id}`).toContainText(/[A-Z][a-z]{2} (\d{1,2}, )?20\d\d/);
        await expect(page.getByText("could not be found"), `${who}, ${id}`).toHaveCount(0);
      }
    }
  } finally {
    await role("owner");
  }
});
