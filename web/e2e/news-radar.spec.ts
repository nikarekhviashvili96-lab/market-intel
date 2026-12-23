// SPEC-0013 AC-1302–AC-1306 — the redesigned Radar (institution cards, theme tabs, the slim bar, 10 a page with a
// numbered pager, filters in the address) and News → AI, with the fake's sample data (e2e/fake-supabase.ts), at 375 and
// 1440 px, light and dark: no sideways scroll, no axe violation, and screenshots under test-results/screens.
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

async function checks(page: Page, what: string) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `${what}: sideways scroll`).toBeLessThanOrEqual(0);
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => `${what}: ${v.id} — ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

for (const [width, height, mobile] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });

    for (const scheme of ["light", "dark"] as const) {
      test(`Radar and News → AI at ${width} px, ${scheme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await logIn(page);
        const shot = (name: string) => page.screenshot({ path: `${SCREENS}/${name}-${scheme}-${width}.png`, fullPage: true });

        // Radar, all: institutions in their groups, themes, the slim bar, 10 of 21 with a pager
        await page.goto("/regulatory/radar");
        const institutions = page.getByRole("navigation", { name: "Institutions" });
        await expect(institutions).toBeVisible({ timeout: 30_000 });
        for (const group of ["Standard setters", "Central banks & supervisors", "Resolution & deposit insurance", "IFIs"]) {
          await expect(institutions.getByRole("heading", { name: group })).toBeVisible();
        }
        await expect(institutions.getByText("More: ADB, EIB, AIIB, IMF, IADI, EBRD")).toBeVisible();
        await expect(page.getByTestId("radar-count")).toHaveText("21 publications");
        const list = page.getByRole("list", { name: "Regulator publications" });
        await expect(list.locator("> li")).toHaveCount(10);
        await expect(page.getByRole("navigation", { name: "Pages" }).getByRole("link", { name: "Page 1" })).toHaveAttribute("aria-current", "page");
        await expect(page.getByTestId("updated")).toContainText("Tbilisi");
        const themes = page.getByRole("navigation", { name: "Themes" });
        await expect(themes.getByRole("link", { name: /^All themes/ })).toHaveAttribute("aria-current", "true");
        await checks(page, `radar all ${scheme} ${width}`);
        await shot("radar-all");

        // the pager keeps the filters and moves to page 2
        await page.getByRole("navigation", { name: "Pages" }).getByRole("link", { name: "Page 2" }).click();
        await expect(page).toHaveURL(/\/regulatory\/radar\?page=2$/);
        await expect(list.locator("> li")).toHaveCount(10);

        // one institution (multi-select: a second one adds to it)
        await page.goto("/regulatory/radar");
        await institutions.getByRole("link", { name: /^FDIC/ }).click();
        await expect(page).toHaveURL(/\/regulatory\/radar\?i=fdic$/);
        await expect(page.getByTestId("radar-count")).toHaveText("2 publications");
        await expect(institutions.getByRole("link", { name: /^FDIC/ })).toHaveAttribute("aria-current", "true");
        await checks(page, `radar institution ${scheme} ${width}`);
        await shot("radar-institution");
        await institutions.getByRole("link", { name: /^SRB/ }).click();
        await expect(page).toHaveURL(/\/regulatory\/radar\?i=srb,fdic$/);
        await expect(page.getByTestId("radar-count")).toHaveText("3 publications");

        // one theme: its tag on each card, in the theme's colour and icon
        await page.goto("/regulatory/radar");
        await themes.getByRole("link", { name: /^AI/ }).click();
        await expect(page).toHaveURL(/\/regulatory\/radar\?t=ai$/);
        await expect(list.locator("[data-theme-tag]").first()).toHaveAttribute("data-theme-tag", "AI");
        const n = await list.locator("> li").count();
        await expect(list.locator('[data-theme-tag="AI"]')).toHaveCount(n);
        await checks(page, `radar theme ${scheme} ${width}`);
        await shot("radar-theme");

        // the slim bar: a type, then Clear all
        await page.getByLabel("Type").selectOption("Speech");
        await expect(page).toHaveURL(/type=speech/);
        await page.getByRole("link", { name: "Clear all" }).click();
        await expect(page).toHaveURL(/\/regulatory\/radar$/);

        // News → Global: 10 a page, the pager, "Updated … Tbilisi"
        await page.goto("/news/global");
        await expect(page.getByRole("list", { name: "Market news" }).locator("> li")).toHaveCount(10, { timeout: 30_000 });
        await expect(page.getByRole("navigation", { name: "Pages" })).toContainText("1–10 of 12");
        await expect(page.getByTestId("updated")).toContainText("Tbilisi");
        await checks(page, `news global ${scheme} ${width}`);
        await shot("news-global");

        // News → AI: the tab, the AI sources and Finnhub's AI headline, five topics in the donut
        await page.getByRole("navigation", { name: "News", exact: true }).getByRole("link", { name: "AI" }).click();
        await expect(page).toHaveURL(/\/news\/ai$/);
        const ai = page.getByRole("list", { name: "AI news" });
        await expect(ai.locator("> li")).toHaveCount(8);
        await expect(ai).toContainText("Chipmaker beats quarterly earnings estimates");
        await expect(page.getByTestId("news-donut").filter({ visible: true })).toContainText("Models & labs");
        await checks(page, `news ai ${scheme} ${width}`);
        await shot("news-ai");
      });
    }
  });
}
