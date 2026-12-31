// PICTURES ONLY (D-759 point 4, D-762): the two looks of a company's page and the formula panel, on MICROSOFT's rows as the real job made
// them (/__fake/microsoft; tests/fixtures/companies-msft-sample.json). It runs only where the server was started with E2E_COMPANY_LOOKS=1
// (a local run); everywhere else, GitHub's run included, the address is "not found" and these checks are skipped. The pictures go to
// company-page-pictures/ at the root of the repository.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { FAKE_URL } from "./fake-supabase";
import { logIn } from "./session";

const ON = process.env.E2E_COMPANY_LOOKS === "1";
const OUT = "../company-page-pictures";
const CAPITAL = '[data-formula="return_on_operating_assets"]';

/** The page wider than the screen, or a number of the key figures or of the panel that leaves its box or wraps. */
const faults = (page: Page) =>
  page.evaluate(() => {
    const found: string[] = [];
    const wide = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    if (wide > 0) found.push(`sideways by ${wide}`);
    for (const el of document.querySelectorAll("[data-key], [data-testid='formula-result'], [data-testid='formula-figures'] .whitespace-nowrap, [data-testid='formula-parts'] .whitespace-nowrap")) {
      if (!el.checkVisibility()) continue;
      const text = document.createRange();
      text.selectNodeContents(el);
      const room = (el.closest("button, [data-testid='formula-drawn'], dialog") ?? el.parentElement!).getBoundingClientRect();
      const its = text.getBoundingClientRect();
      if (its.left < room.left - 0.5 || its.right > room.right + 0.5) found.push(`leaves its box: ${el.textContent}`);
      if (text.getClientRects().length > 1) found.push(`wrapped: ${el.textContent}`);
    }
    return found.join(" | ");
  });

async function inBothThemes(page: Page, name: string, shot: (file: string) => Promise<unknown>, scope?: string) {
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    const axe = new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]);
    const { violations } = await (scope ? axe.include(scope) : axe).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), `${name}, ${theme}`).toEqual([]);
    await shot(`${OUT}/${name}-${theme}.png`);
  }
  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
}

test.skip(!ON, "the looks are open only on a server started with E2E_COMPANY_LOOKS=1");
test.beforeAll(() => fetch(`${FAKE_URL}/__fake/microsoft`, { method: "POST" }).then(() => undefined));
test.afterAll(() => fetch(`${FAKE_URL}/__fake/reset`, { method: "POST" }).then(() => undefined));
// no test may wait for an outside answer: the letter tile stays in place of the logo
test.beforeEach(({ page }) => page.route("**/_next/image?*", (route) => route.abort()));

for (const [width, height, phone] of [[1440, 900, false], [375, 812, true]] as const) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1 });

    for (const version of ["a", "b"] as const) {
      test(`look ${version} at ${width} px: the line of sections, the page, and the formula panel of the return on capital`, async ({ page }) => {
        test.setTimeout(180_000);
        await logIn(page);
        await page.goto(`/companies/MSFT/look/${version}`);
        const line = page.getByRole("navigation", { name: "On this page" });
        // "Valuation" only when it is live: it is not
        await expect(line.getByRole("link")).toHaveText(["Summary", "Business", "Quality and debt", "Cash", "Peers"]);
        await expect(line.locator('[aria-current="location"]')).toHaveText("Summary");
        await expect(page.getByRole("navigation", { name: "Period" }).getByRole("link")).toHaveText(["Annual", "Quarterly", "Last 12 months"]);
        expect(await faults(page)).toBe("");

        const hide = phone ? 'nav[aria-label="Sections"] { visibility: hidden !important; }' : "";
        await inBothThemes(page, `${version}-page-${width}`, (path) => page.screenshot({ path, fullPage: true, style: hide, animations: "disabled" }));
        await inBothThemes(page, `${version}-top-${width}`, (path) => page.screenshot({ path, animations: "disabled" }));

        // the line stays on top and marks the section the reader is in
        await line.getByRole("link", { name: "Cash" }).click();
        await expect(line.locator('[aria-current="location"]')).toHaveText("Cash");
        expect((await line.boundingBox())!.y).toBeLessThan(1);
        await expect(page.locator("#cash")).toBeInViewport();
        await line.getByRole("link", { name: "Summary" }).click();
        await expect(line.locator('[aria-current="location"]')).toHaveText("Summary");

        // the name and the figure are one button with the small sign; it opens the formula, and the page does not move
        const button = page.locator(CAPITAL);
        await expect(button.getByTestId("formula-sign")).toBeVisible();
        const before = await page.evaluate(() => window.scrollY);
        await button.click();
        const panel = page.getByTestId("formula-panel");
        await expect(panel).toBeVisible();
        await expect(panel).toHaveAttribute("data-shape", phone ? "sheet" : "panel");
        expect(await page.evaluate(() => window.scrollY)).toBe(before);
        const [own, from, screen] = [(await panel.boundingBox())!, (await button.locator("[data-key]").boundingBox())!, page.viewportSize()!];
        if (phone) {
          // a sheet from below, as wide as the screen
          expect(Math.round(own.y + own.height)).toBe(screen.height);
          expect(Math.round(own.width)).toBe(screen.width);
        } else {
          // beside the figure, never over it, and whole on the screen
          expect(own.x >= from.x + from.width || own.x + own.width <= from.x).toBe(true);
          expect(own.y).toBeGreaterThanOrEqual(0);
          expect(own.y + own.height).toBeLessThanOrEqual(screen.height);
        }
        // top to bottom: name, result and period; the fraction in words; with figures and "= result"; the parts; the sentence; five years
        const result = (await page.locator('[data-key="return_on_operating_assets"]').textContent())!;
        await expect(panel.getByRole("heading")).toHaveText("Return on operating assets, plain");
        await expect(panel.getByTestId("formula-result")).toHaveText(result);
        await expect(panel.getByTestId("formula-words").locator("[data-fraction]")).toHaveCount(1);
        await expect(panel.getByTestId("formula-words")).toContainText("Operating income × (1 − Tax rate used)");
        await expect(panel.getByTestId("formula-words")).toContainText("Average of opening and closing net operating assets, plain");
        await expect(panel.getByTestId("formula-figures")).toContainText(`= ${result}`);
        await expect(panel.getByTestId("formula-parts").getByRole("button")).toHaveCount(4);
        await expect(panel.getByTestId("formula-tells")).toContainText("Higher is better.");
        const order = await panel.evaluate((el) => ["formula-result", "formula-words", "formula-figures", "formula-parts", "formula-tells", "formula-history"].map((id) => el.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect().top));
        expect(order).toEqual([...order].sort((a, b) => a - b));
        expect(await faults(page)).toBe("");
        await inBothThemes(page, `${version}-panel-${width}`, (path) => page.screenshot({ path, animations: "disabled" }), '[data-testid="formula-panel"]');

        // a part opens its line in the report, its period and the link to the filing
        const part = panel.getByTestId("formula-parts").getByRole("button").first();
        await part.click();
        await expect(part).toHaveAttribute("aria-expanded", "true");
        const source = panel.getByTestId("formula-part").first();
        await expect(source).toContainText("Line in the report: OperatingIncomeLoss");
        await expect(source).toContainText("Period: Jul 1, 2025 to Jun 30, 2026");
        await expect(source.getByRole("link")).toHaveAttribute("href", /^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/789019\//);
        await inBothThemes(page, `${version}-panel-part-${width}`, (path) => page.screenshot({ path, animations: "disabled" }), '[data-testid="formula-panel"]');

        // closed by Esc, and by a press outside; the focus is back on the figure
        await page.keyboard.press("Escape");
        await expect(panel).toBeHidden();
        await expect(button).toBeFocused();
        await button.click();
        await expect(panel).toBeVisible();
        await page.mouse.click(phone ? 180 : 60, phone ? 40 : 500);
        await expect(panel).toBeHidden();
        expect(await page.evaluate(() => window.scrollY)).toBe(before);
        if (phone) {
          // and by a swipe down on the sheet's handle
          await button.click();
          await expect(panel).toBeVisible();
          await panel.getByTestId("formula-handle").evaluate((el) => {
            const touch = (type: string, y: number) => el.dispatchEvent(new TouchEvent(type, { bubbles: true, touches: type === "touchend" ? [] : [new Touch({ identifier: 1, target: el, clientX: 180, clientY: y })] }));
            touch("touchstart", 300);
            touch("touchmove", 420);
          });
          await panel.getByTestId("formula-handle").evaluate((el) => el.dispatchEvent(new TouchEvent("touchend", { bubbles: true, touches: [] })));
          await expect(panel).toBeHidden();
        }
      });
    }
  });
}
