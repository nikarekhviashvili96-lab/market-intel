// "Periods never mix" in the browser (SPEC-0026, the owner's order of 2026-12-31), on INVENTED companies that /__fake/quarters puts there
// (e2e/companies-sample.ts): ZZGRID (the calendar year) and ZZVALE (its year ends in January) have their quarters, the others have none.
// What needs no browser is in tests/companies-periods.test.tsx.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { FAKE_URL } from "./fake-supabase";
import { logIn } from "./session";

const COMPARE = "/companies/compare?companies=ZZGRID,ZZVALE&angle=growth&period=quarter";
const at = (page: Page, view: string) => expect(page.locator(`[data-testid="period-switch"][data-view="${view}"]`)).toBeVisible();
const press = (page: Page, name: string) => page.getByRole("navigation", { name: "Period" }).getByRole("link", { name, exact: true }).click();

/** The page wider than the screen, a number that wraps or leaves its cell, cells that would touch were the letters a little wider (GitHub's
 *  are), a first column that does not stay, and on a phone a control under 44 px. */
const faults = (page: Page, phone: boolean) =>
  page.evaluate((phone) => {
    const found: string[] = [];
    const wide = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    if (wide > 0) found.push(`sideways by ${wide}`);
    for (const el of document.querySelectorAll("main td [data-value] .whitespace-nowrap, main td [data-day], main th [data-ends]")) {
      if (!el.checkVisibility()) continue;
      const text = document.createRange();
      text.selectNodeContents(el.matches(".whitespace-nowrap:not([data-day], [data-ends])") ? el.firstChild! : el); // a figure without its †
      const [its, room] = [text.getBoundingClientRect(), el.closest("td, th")!.getBoundingClientRect()];
      if (its.left < room.left + (el.matches("[data-day], [data-ends]") ? -0.5 : 2) || its.right > room.right + 0.5) found.push(`too wide: ${el.textContent} in ${el.closest("table")!.getAttribute("aria-label")}`);
      if (el.closest("[data-value]") && text.getClientRects().length > 1) found.push(`wrapped: ${el.textContent}`);
    }
    // the † hangs beside its figure: in the last column the box must not cut it off
    for (const mark of document.querySelectorAll("main .overflow-x-auto td:last-child [data-value] [aria-hidden]")) {
      const box = mark.closest(".overflow-x-auto")!;
      if (mark.checkVisibility() && Math.abs(box.scrollLeft) < 1 && mark.getBoundingClientRect().right > box.getBoundingClientRect().right) found.push(`† cut off in ${box.querySelector("table")!.getAttribute("aria-label")}`);
    }
    if (phone) for (const el of document.querySelectorAll("main a, main button, main summary")) {
      if (!el.checkVisibility()) continue;
      const box = el.getBoundingClientRect();
      if (box.height < 43.5 || box.width < 43.5) found.push(`small: ${el.textContent}`);
    }
    return [...new Set(found)].slice(0, 12).join(" | ");
  }, phone);

async function look(page: Page, name: string, width: number, whole = true) {
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), `${name}, ${theme}`).toEqual([]);
    if (process.env.CI) continue;
    const style = width < 640 ? 'nav[aria-label="Sections"] { visibility: hidden !important; }' : "";
    await page.screenshot({ path: `test-results/screens/periods-${name}-${theme}-${width}.png`, fullPage: whole, style, animations: "disabled" });
  }
  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
}

test.beforeAll(() => fetch(`${FAKE_URL}/__fake/quarters`, { method: "POST" }).then(() => undefined));
test.afterAll(() => fetch(`${FAKE_URL}/__fake/reset`, { method: "POST" }).then(() => undefined));
// an invented ticker has no logo, and no test may wait for an outside answer: the letter tile stays (as in e2e/companies.spec.ts)
test.beforeEach(({ page }) => page.route("**/_next/image?*", (route) => route.abort()));

for (const [width, height, phone] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1 });

    test(`periods at ${width} px: a company's page through the switch; the quarters scroll in their own box and the name stays`, async ({ page }) => {
      test.setTimeout(120_000);
      await logIn(page);
      await page.goto("/companies");
      await page.locator('[data-company="ZZGRID"]').getByRole("link").first().click();
      await at(page, "year");
      expect(await faults(page, phone), "Annual").toBe("");
      await look(page, "company-annual", width);
      await press(page, "Quarterly");
      await at(page, "quarter");
      await expect(page).toHaveURL(/\/companies\/ZZGRID\?period=quarter$/);
      const table = page.getByRole("table", { name: "Business", exact: true });
      await expect(table.getByRole("columnheader")).toHaveText([/^Measure$/, /^Q4 FY2024/, /^Q1 FY2025/, /^Q2 FY2025/, /^Q3 FY2025/, /^Q4 FY2025/, /^Q1 FY2026/, /^Q2 FY2026/, /^Q3 FY2026\s*Sep 30, 2026$/]);
      // the newest is in sight at once, and the first column stays while the others move under it
      const across = (n: number) => table.getByRole("columnheader").nth(n).evaluate((el) => [el.getBoundingClientRect().left, window.innerWidth - el.getBoundingClientRect().right].every((room) => room >= 0));
      expect(await across(8), "the newest quarter is inside the screen").toBe(true);
      const name = table.locator("tbody th").first();
      const left = () => name.evaluate((el) => Math.round(el.getBoundingClientRect().left));
      const [start, box] = [await left(), table.locator("..")];
      expect(await box.evaluate((el) => el.scrollWidth > el.clientWidth), "it scrolls on a phone alone").toBe(phone);
      if (phone) {
        await box.evaluate((el) => { el.scrollLeft = -el.scrollWidth; });
        expect(await across(1), "the oldest one too, after the move").toBe(true);
        expect(await left()).toBe(start);
        const edge = await name.evaluate((el) => el.getBoundingClientRect().right);
        expect(await table.getByRole("columnheader").nth(1).evaluate((el) => el.getBoundingClientRect().left), "the oldest quarter is not under the name").toBeGreaterThanOrEqual(edge - 1);
      }
      expect(await faults(page, phone), "Quarterly").toBe("");
      await look(page, "company-quarterly", width);
      // the explanation of "calculated" stands in the panel, the tapped quarter first
      await table.locator('[data-row="revenue_shown"] [data-figure]').nth(4).click();
      const open = page.getByTestId("explain");
      await expect(open.getByTestId("explain-period").first()).toContainText("Quarter 4 of fiscal 2025, ended Dec 31, 2025");
      await expect(open.getByTestId("explain-period").first()).toContainText("the fiscal year less its first nine months");
      await look(page, "calculated", width, false);
      await page.keyboard.press("Escape");
      await page.getByTestId("more").locator("summary").click();
      expect(await faults(page, phone), "Quarterly, More detail").toBe("");
      await look(page, "company-quarterly-more", width);
      await press(page, "Last 12 months");
      await at(page, "twelve");
      await expect(page.getByRole("table", { name: "Business", exact: true }).getByRole("columnheader")).toHaveText([/^Measure$/, /^12 months\s*Sep 30, 2026$/]);
      expect(await faults(page, phone), "Last 12 months").toBe("");
      await look(page, "company-twelve", width);
      // the switch is no step of the way back: "Back" leads to the list
      await page.getByTestId("back-link").click();
      await expect(page).toHaveURL(/\/companies$/);
      // a company read before quarters were stored
      await page.goto("/companies/ZZTOOL?period=quarter");
      await expect(page.getByTestId("no-quarters")).toContainText("Quarters come with the next reading.");
      await expect(page.locator("main table")).toHaveCount(0);
      expect(await faults(page, phone), "no quarters").toBe("");
      await look(page, "company-none", width);
    });

    test(`periods at ${width} px: Compare, quarter beside quarter with both dates`, async ({ page }) => {
      test.setTimeout(120_000);
      await logIn(page);
      await page.goto(COMPARE);
      await at(page, "quarter");
      const newest = page.locator('[data-quarters="revenue_growth"] [data-place="2026-09-30"]');
      await expect(newest.locator("[data-day]")).toHaveText(["Sep 30, 2026", "Oct 31, 2026"]);
      await expect(page.locator('[data-quarters="revenue_growth"] [data-place]')).toHaveCount(8);
      await expect(page.getByRole("region", { name: "Growth", exact: true })).toContainText("matched to Invented Grid Works’ quarters, at most 45 days apart");
      expect(await faults(page, phone), "two").toBe("");
      await look(page, "compare-two", width);
      await page.goto("/companies/compare?companies=ZZGRID,ZZVALE,ZZTOOL,ZZMILL&angle=profitability&period=quarter");
      await at(page, "quarter");
      await expect(page.getByTestId("compare-warning")).toHaveText(["Quarters come with the next reading: ZZTOOL, ZZMILL."]);
      expect(await faults(page, phone), "four").toBe("");
      await look(page, "compare-four", width);
      await press(page, "Annual");
      await at(page, "year");
      await expect(page).toHaveURL(/angle=profitability&period=year$/);
      await expect(page.locator("[data-ends]:visible").first()).toHaveText("Dec 31, 2025");
      expect(await faults(page, phone), "four, Annual").toBe("");
      await look(page, "compare-four-annual", width);
    });
  });
}
