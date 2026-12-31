// The formula panel of a company's page (the owner's order of 2026-12-31, D-762) on the INVENTED companies: what it shows, that it "never
// covers the figure I pressed", that the page does not jump, and every way to close it. That the shown figures give the shown result is
// tests/companies-formula.test.ts; the rule of the place alone tests/companies-place.test.ts.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { dress } from "./dress";
import { FAKE_URL } from "./fake-supabase";
import { logIn } from "./session";

const PAGE = "/companies/ZZTOOL";
const panelOf = (page: Page) => page.getByTestId("formula-panel");
const scrolled = (page: Page) => page.evaluate(() => Math.round(window.scrollY));

/** By how many pixels the panel lies over each of these; the panel itself is on the screen. */
async function clear(page: Page, those: Locator[], where: string) {
  const own = (await panelOf(page).boundingBox())!;
  const screen = page.viewportSize()!;
  // on a phone the page is moved: then the figure must not hide under the bars that stay on top either
  const bars = screen.width < 640 ? await page.evaluate(() => Math.max(...["header", '[data-testid="section-line"]'].map((s) => document.querySelector(s)!.getBoundingClientRect()).filter((b) => b.top <= 58).map((b) => b.bottom))) : 0;
  for (const [i, one] of those.entries()) {
    const box = (await one.boundingBox())!;
    const over = Math.min(own.x + own.width - box.x, box.x + box.width - own.x, own.y + own.height - box.y, box.y + box.height - own.y);
    expect(over, `${where}: the panel over ${i ? "the name" : "the figure"}`).toBeLessThanOrEqual(0.5);
    expect(box.y, `${where}: in sight`).toBeGreaterThanOrEqual(bars - 0.5);
    expect(box.y + box.height).toBeLessThanOrEqual(screen.height + 0.5);
  }
  expect(own.x, where).toBeGreaterThanOrEqual(0);
  expect(own.x + own.width, where).toBeLessThanOrEqual(screen.width);
  expect(own.y, where).toBeGreaterThanOrEqual(0);
}
/** A number of the panel that wraps or leaves the panel, and a panel or page wider than its room. */
const faults = (page: Page) =>
  page.evaluate(() => {
    const [found, panel] = [[] as string[], document.querySelector('[data-testid="formula-panel"]')!];
    const wide = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    if (wide > 0) found.push(`the page sideways by ${wide}`);
    if (panel.scrollWidth > panel.clientWidth) found.push(`the panel sideways by ${panel.scrollWidth - panel.clientWidth}`);
    for (const el of panel.querySelectorAll(".whitespace-nowrap, .tabular-nums:not(:has(*))")) {
      if (!el.checkVisibility()) continue;
      const text = document.createRange();
      text.selectNodeContents(el);
      if (text.getClientRects().length > 1) found.push(`wrapped: ${el.textContent}`);
      const [its, room] = [text.getBoundingClientRect(), panel.getBoundingClientRect()];
      if (its.left < room.left || its.right > room.right) found.push(`leaves the panel: ${el.textContent}`);
    }
    return found.join(" | ");
  });
async function look(page: Page, name: string, width: number) {
  for (const theme of ["light", "dark"]) {
    await dress(page, theme);
    const { violations } = await new AxeBuilder({ page }).include('[data-testid="formula-panel"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), `${name}, ${theme}`).toEqual([]);
    if (!process.env.CI) await page.screenshot({ path: `test-results/screens/formula-${name}-${theme}-${width}.png`, animations: "disabled" });
  }
  await dress(page, "light");
}
/** The control at this height of the screen, whatever its place on the page. */
const bring = (one: Locator, share: number) => one.evaluate((el, part) => window.scrollBy(0, el.getBoundingClientRect().top - window.innerHeight * part), share);

test.beforeAll(() => fetch(`${FAKE_URL}/__fake/quarters`, { method: "POST" }).then(() => undefined));
test.afterAll(() => fetch(`${FAKE_URL}/__fake/reset`, { method: "POST" }).then(() => undefined));
test.beforeEach(({ page }) => page.route("**/_next/image?*", (route) => route.abort()));

for (const [width, height, phone] of [[375, 812, true], [768, 1024, false], [1440, 900, false]] as const) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1 });

    test(`the formula panel at ${width} px: never over the pressed figure or its name; the page stays; focus returns`, async ({ page }) => {
      test.setTimeout(120_000);
      await logIn(page);
      await page.goto(PAGE);
      const panel = panelOf(page);
      const press = (one: Locator) => (phone ? one.tap() : one.click());
      await expect(page.getByTestId("tile").getByTestId("formula-sign"), "four of the five figures are calculated").toHaveCount(4);
      const signed = page.getByTestId("tile").filter({ has: page.getByTestId("formula-sign") });

      // the first, a middle and the last tile
      for (const n of [0, 1, 3]) {
        const tile = signed.nth(n);
        await tile.scrollIntoViewIfNeeded();
        const before = await scrolled(page);
        await press(tile);
        await expect(panel).toHaveAttribute("data-shape", phone ? "sheet" : "panel");
        await clear(page, [tile], `tile ${n}`);
        if (!phone) expect(await scrolled(page), "the page does not move").toBe(before);
        expect(await faults(page)).toBe("");
        // it grows when a part is opened, and still covers nothing
        await press(panel.getByTestId("formula-parts").getByRole("button").first());
        await expect(panel.getByTestId("formula-part").first()).toBeVisible();
        await clear(page, [tile], `tile ${n}, a part opened`);
        await page.keyboard.press("Escape");
        await expect(panel).toHaveCount(0);
        await expect(tile).toBeFocused();
        expect(await scrolled(page), "the page is where it was").toBe(before);
      }

      // what it shows: the return on capital of the last year
      const capital = signed.nth(1);
      await press(capital);
      await expect(panel.getByRole("heading")).toHaveText("Return on capital");
      await expect(panel.getByTestId("formula-exact")).toHaveText("Return on operating assets, plain");
      await expect(panel.getByTestId("formula-result")).toHaveText("21.0%");
      await expect(panel).toContainText("Fiscal 2026, ended Jun 30, 2026");
      await expect(panel.getByTestId("formula-words")).toHaveText(/^Operating income × \(1 − .*\) divided by Average of opening and closing capital in the business$/);
      await expect(panel.getByTestId("formula-figures")).toHaveText(/^\$1\.71 billion × \(1 − [\d.]+%\) divided by \(\$[\d.]+ billion \+ \$[\d.]+ billion\) ÷ 2= 21\.0%$/);
      const parts = panel.getByTestId("formula-parts").getByRole("button");
      await press(parts.first());
      await expect(parts.first()).toHaveAttribute("aria-expanded", "true");
      await expect(panel.getByTestId("formula-part").first()).toContainText(/Line in the report: OperatingIncomeLoss.*Period: Jul 1, 2025 to Jun 30, 2026/);
      await expect(panel.getByTestId("formula-part").first().getByRole("link").first()).toHaveAttribute("href", /^https:\/\/www\.sec\.gov\//);
      await expect(panel.getByTestId("formula-tells")).toHaveText(/^How much profit after tax .* Higher is better\.$/);
      await expect(panel.getByTestId("formula-history").locator("[data-point]")).toHaveCount(5);
      await press(parts.first());
      await look(page, "capital", width);

      // every way to close it
      await panel.getByRole("button", { name: "Close" }).click();
      await expect(panel).toHaveCount(0);
      await expect(capital).toBeFocused();
      await press(capital);
      await expect(panel).toBeVisible();
      if (phone) {
        const handle = panel.getByTestId("formula-handle");
        const at = (clientY: number) => ({ touches: [{ identifier: 0, clientX: 180, clientY }], changedTouches: [{ identifier: 0, clientX: 180, clientY }], targetTouches: [] });
        await handle.dispatchEvent("touchstart", at(300));
        await handle.dispatchEvent("touchmove", at(330));
        await handle.dispatchEvent("touchend", { touches: [], changedTouches: [], targetTouches: [] });
        await expect(panel, "a short pull closes nothing").toBeVisible();
        await handle.dispatchEvent("touchstart", at(300));
        await handle.dispatchEvent("touchmove", at(420));
        await handle.dispatchEvent("touchend", { touches: [], changedTouches: [], targetTouches: [] });
        await expect(panel, "a swipe down closes it").toHaveCount(0);
        await press(capital);
        await page.touchscreen.tap(180, 30);
      } else {
        await capital.click();
        await expect(panel, "a second press on the figure closes it").toHaveCount(0);
        await capital.click();
        await page.mouse.click(4, height / 2); // the empty edge of the page: at 768 px the panel lies over the head
      }
      await expect(panel, "a press outside closes it").toHaveCount(0);
      await expect(capital).toBeFocused();

      // a row of a table: the figure low on the screen, then its name
      const row = page.getByRole("table", { name: "Quality and debt" }).locator('[data-row="cash_against_profit"]');
      const [name, figure, older] = [row.locator("th button"), row.locator("[data-figure]").first(), row.locator("[data-figure]").nth(1)];
      for (const [what, pressed, newest] of [["the figure", figure, figure], ["the name", name, figure], ["the year before", older, older]] as const) {
        await bring(pressed, 0.85);
        const before = await scrolled(page);
        await press(pressed);
        await expect(panel).toBeVisible();
        await expect(panel).toContainText(newest === older ? "Fiscal 2025" : "Fiscal 2026");
        await clear(page, [newest, name], what);
        expect(await faults(page)).toBe("");
        await page.keyboard.press("Escape");
        await expect(pressed).toBeFocused();
        expect(await scrolled(page), what).toBe(before);
      }
      // a failed check is among its notes
      await press(older);
      await expect(panel.getByTestId("formula-notes")).toContainText("Audit check failed: the balance sheet balances.");
      await page.keyboard.press("Escape");

      // the very end of the page, under "More detail", and a measure whose formula cannot be drawn
      const more = page.getByTestId("more");
      await more.locator("> summary").click();
      await more.getByTestId("more-measures").locator("> summary").click();
      const all = page.getByRole("table", { name: "All measures" });
      const middle = all.locator('[data-row="operating_margin"]');
      await bring(middle.locator("[data-figure]").nth(2), 0.9);
      await press(middle.locator("[data-figure]").nth(2));
      await expect(panel).toContainText("Fiscal 2024");
      await clear(page, [middle.locator("[data-figure]").nth(2), middle.locator("th button")], "a middle column");
      await page.keyboard.press("Escape");
      await press(all.locator('[data-row="tax_rate_used"] th button'));
      await expect(panel).toHaveCount(0);
      await expect(page.getByTestId("explain").getByTestId("explain-why")).toHaveText("This rate follows a rule with several cases, so it cannot be drawn as one formula.");
      await page.keyboard.press("Escape");
      // a figure that stands in the report as it is opens what it opened before
      await press(page.getByTestId("tile").first());
      await expect(page.getByTestId("explain")).toContainText("Revenue as the company reports it.");
    });

    if (phone) {
      test("the sheet at the end of the page: a row low on the screen stays free when a part is opened; the page is given back as it was", async ({ page }) => {
        await logIn(page);
        await page.goto("/companies/ZZGRID?period=twelve");
        const panel = panelOf(page);
        await page.getByTestId("more").locator("> summary").click();
        // a company with one report: its last formulas stand less than a sheet's height above the end of the page
        await page.addStyleTag({ content: '[data-testid="more"] li + li { display: none }' });
        const row = page.getByTestId("more").locator("tr:has([data-testid='formula-sign'])").filter({ hasText: /^Market value/ }).last(); // its sheet has room to grow
        const figure = row.locator("[data-figure]").first();
        const state = () => page.evaluate(() => [document.body.style.paddingBottom, document.documentElement.scrollHeight]);
        await bring(figure, 0.8);
        expect(await row.evaluate((el) => document.documentElement.scrollHeight - window.scrollY - el.getBoundingClientRect().bottom), "near the end").toBeLessThan(400);
        const [before, was] = [await scrolled(page), await state()];
        await figure.tap();
        await clear(page, [figure], "a low row");
        expect(parseFloat((await state())[0] as string), "room was added").toBeGreaterThan(0);
        const parts = panel.getByTestId("formula-parts").getByRole("button");
        for (let i = 0; i < (await parts.count()); i++) {
          await parts.nth(i).tap();
          await expect(panel.getByTestId("formula-part").nth(i)).toBeVisible();
          await clear(page, [figure], `a low row, part ${i} opened`);
        }
        // free in the very turn in which the sheet grows, not only once the screen is drawn again
        await page.keyboard.press("Escape");
        await bring(figure, 0.8);
        await figure.tap();
        const over = await figure.evaluate(async (el) => {
          const sheet = document.querySelector('[data-testid="formula-panel"]')!;
          const lies = () => Math.round(el.getBoundingClientRect().bottom - sheet.getBoundingClientRect().top);
          const found = [lies()];
          for (const part of sheet.querySelectorAll<HTMLElement>('[data-testid="formula-parts"] button')) {
            part.click();
            for (let turn = 0; turn < 5; turn++) await null;
            found.push(lies());
          }
          return found;
        });
        expect(Math.max(...over), over.join(", ")).toBeLessThanOrEqual(0);
        await page.keyboard.press("Escape");
        await expect(figure).toBeFocused();
        expect([await scrolled(page), await state()]).toEqual([before, was]);
      });
    } else {
      test(`the formula panel at ${width} px with the keyboard alone: focus goes in, and Tab past either end leads back to the figure`, async ({ page }) => {
        await logIn(page);
        await page.goto(PAGE, { waitUntil: "networkidle" }); // a key pressed before the page listens opens nothing
        const panel = panelOf(page);
        const tile = page.locator('button[data-testid="tile"][data-of="operating_margin"]');
        await tile.focus();
        await page.keyboard.press("Enter");
        await expect(panel).toBeFocused();
        const stops = await panel.locator("button:visible, a[href]:visible").count();
        for (let i = 0; i < stops; i++) {
          await page.keyboard.press("Tab");
          expect(await panel.evaluate((el) => el.contains(document.activeElement)), `stop ${i}`).toBe(true);
        }
        await page.keyboard.press("Tab");
        await expect(panel).toHaveCount(0);
        await expect(tile).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(panel).toBeFocused();
        await page.keyboard.press("Shift+Tab");
        await expect(panel).toHaveCount(0);
        await expect(tile).toBeFocused();
      });
    }

    test(`the formula panel at ${width} px in Quarterly and Last 12 months`, async ({ page }) => {
      test.setTimeout(90_000);
      await logIn(page);
      const panel = panelOf(page);
      await page.goto("/companies/ZZGRID?period=quarter");
      const margin = page.locator('button[data-testid="tile"][data-of="operating_margin"]');
      await margin.click();
      await expect(panel).toContainText("Quarter 3 of fiscal 2026, ended Sep 30, 2026");
      await expect(panel.getByTestId("formula-history")).toContainText("The last 8 quarters");
      await expect(panel.getByTestId("formula-history").locator("[data-point]")).toHaveCount(8);
      await clear(page, [margin], "a quarter's tile");
      expect(await faults(page)).toBe("");
      await look(page, "quarterly", width);
      await page.keyboard.press("Escape");
      await page.goto("/companies/ZZGRID?period=twelve");
      const debt = page.locator('button[data-testid="tile"][data-of="net_debt_to_ebitda"]');
      await debt.click();
      await expect(panel).toContainText("Last twelve months, to Sep 30, 2026");
      await expect(panel.getByTestId("formula-history"), "one period alone has no line").toHaveCount(0);
      await clear(page, [debt], "the twelve months' tile");
      expect(await faults(page)).toBe("");
      await look(page, "twelve", width);
    });
  });
}
