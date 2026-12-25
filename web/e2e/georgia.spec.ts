// SPEC-0012 AC-1203, AC-1204 — the Georgia page's sections in order and News → Georgia, with the fake's sample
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
        // SPEC-0018 REQ-1801 (PLAN-0005 T8): the key line, the news, then "More data" — closed — with every other block
        const sections = page.locator("main section[aria-label]");
        const key = page.getByRole("region", { name: "Georgia key figures" });
        await expect(key).toBeVisible({ timeout: 30_000 });
        await expect(key.getByTestId("tile")).toHaveCount(4);
        const more = page.locator('main details[data-block="more-data"]');
        await expect(more).toHaveJSProperty("open", false);
        await expect(page.getByRole("region", { name: "National Bank of Georgia" })).toBeHidden();
        await more.locator("summary").click();
        await expect(page.getByRole("region", { name: "National Bank of Georgia" })).toBeVisible();
        const labels = await sections.evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
        expect(labels).toEqual([
          "Georgia key figures",
          "Georgia news",
          "National Bank of Georgia",
          "Geostat",
          "Inflation and the policy rate",
        ]);
        // each group keeps the figures the key line does not show: 3 − 2 and 3 − 2 (policy rate and GEL/USD; CPI and GDP)
        await expect(page.getByRole("region", { name: "National Bank of Georgia" }).getByTestId("tile")).toHaveCount(1);
        const geostat = page.getByRole("region", { name: "Geostat" });
        await expect(geostat.getByTestId("tile")).toHaveCount(1);
        await expect(page.locator("main").getByTestId("tile"), "every figure once").toHaveCount(6);
        await expect(geostat).toContainText("Georgia Unemployment");
        await expect(geostat).toContainText("2025"); // an annual figure is dated by its year
        await expect(page.getByTestId("georgia-chart").locator(".recharts-line")).toHaveCount(2);
        // D-096 (owner, 2026-12-25): the Pension Fund is taken out, though the sample data still stores its rows
        await expect(page.getByRole("main"), "nothing of the Pension Fund").not.toContainText(/pension/i);
        await expect(page.getByTestId("pension-chart")).toHaveCount(0);
        await expect(page.locator('main a[href^="/series/PFG"]')).toHaveCount(0);
        await expect(page.getByRole("heading", { name: "More for this country" }), "no heading over nothing").toHaveCount(0);
        const news = page.getByRole("region", { name: "Georgia news" });
        await expect(news.getByRole("heading", { level: 2, name: "More Georgia news", exact: true })).toBeVisible();
        await expect(page.getByRole("main").getByText("Latest Georgia news", { exact: true }), "the old heading is gone").toHaveCount(0);
        await expect(news.getByRole("list", { name: "More Georgia news" }).locator("li")).toHaveCount(5);
        await expect(news).not.toContainText("Snowfall");
        await expect(page.getByRole("main")).toContainText("shows four topics only: Economy & finance, Banking, Politics, Business.");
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

// D-096 (owner, 2026-12-25): "its old page addresses must not break: show the normal not found". The sample data still
// stores the first five series, as the live database does, so it is the site that says no — not an empty registry.
test("the Pension Fund's old addresses say not found, to the owner and to a viewer", async ({ page, context }) => {
  test.setTimeout(180_000);
  const role = (name: "owner" | "viewer") => fetch(`${FAKE_URL}/__fake/today?role=${name}`, { method: "POST" });
  await logIn(page);
  try {
    for (const who of ["owner", "viewer"] as const) {
      await role(who);
      for (const id of ["PFGNAV", "PFGUNITCONS", "PFGUNITBAL", "PFGUNITDYN", "PFGPARTICIPANTS", "PFGBENEFICIARIES", "PFGPAIDOUT"]) {
        const body = await (await context.request.get(`/series/${id}`)).text(); // the answer as it left the server
        expect(body, `${who}, ${id}`).toMatch(/<meta name="robots" content="noindex"/);
        expect(body, `${who}, ${id}: nothing of the series`).not.toMatch(/Pension Fund|pension participants|(?:Conservative|Balanced|Dynamic) portfolio/i);
        await page.goto(`/series/${id}`);
        await expect(page.getByText("could not be found"), `${who}, ${id}`).toBeVisible({ timeout: 30_000 });
        await expect(page.getByTestId("series-chart"), `${who}, ${id}`).toHaveCount(0);
      }
      await page.goto("/series/GEOSTATCPIYOY"); // the check itself: another series of the page still opens
      await expect(page.getByTestId("series-chart"), who).toBeVisible({ timeout: 30_000 });
    }
  } finally {
    await role("owner");
  }
});
