// The topic "Banking Sector Overview" (the owner's order of 2026-12-30, Part 2) in the browser: its tables are rows on a phone and
// tables on a computer, in both themes, and a calculated figure opens to what it is made of. The report is
// tests/fixtures/research-banking.json, what the real code makes of a made-up run about an invented country.
import { readFileSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { FAKE_URL } from "./fake-supabase";
import { logIn } from "./session";

const BODY = JSON.parse(readFileSync(path.resolve(__dirname, "../tests/fixtures/research-banking.json"), "utf-8")) as object;
const post = (address: string, body?: unknown) =>
  fetch(`${FAKE_URL}${address}`, { method: "POST", ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) });

test.beforeEach(async () => {
  await post("/__fake/today?role=owner&quiet=1");
  await post("/__fake/reset");
});

for (const [width, height, mobile] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });

    test(`the tables of a banking sector overview at ${width} px`, async ({ page }) => {
      const stored = (await (await post("/__fake/research", { request: { mode: "overview", country: "Freedonia", topic: null, own_topic: "Banking Sector Overview", created_at: "2026-12-20T10:00:00Z" }, report: { body: BODY } })).json()) as { id: number };
      await logIn(page);
      await page.goto(`/regulatory/research/${stored.id}`);
      await expect(page.getByRole("heading", { level: 1 })).toContainText("Banking Sector Overview");
      await expect(page.getByRole("table", { name: "Key figures" }), "a table for a screen reader at every width").toBeVisible();
      const figure = page.getByTestId("research-key-figure").nth(1);
      const [label, value, date] = await Promise.all([figure.locator("th"), figure.locator("td").nth(0), figure.locator("td").nth(1)].map(async (cell) => (await cell.boundingBox())!));
      if (mobile) expect(date.y, "the date under the name").toBeGreaterThan(label.y);
      else expect([value.x > label.x, date.x > value.x], "side by side").toEqual([true, true]);

      const ratio = page.getByTestId("research-key-figure").filter({ hasText: "Assets to GDP" });
      const calculated = ratio.getByText("Calculated", { exact: true });
      if (mobile) await calculated.tap();
      else await calculated.click();
      await expect(ratio.getByText("9,850 billion", { exact: false })).toBeVisible();
      await ratio.getByRole("button", { name: /^Source/ }).first().click();
      await expect(page.getByTestId("research-source-panel")).toContainText("Total assets | 4,480.0 | 5,120.4");
      await page.keyboard.press("Escape");

      for (const theme of ["light", "dark"]) {
        await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
        const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
        expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), theme).toEqual([]);
        for (const at of mobile ? [320, 375] : [768, 1440]) {
          await page.setViewportSize({ width: at, height });
          expect(await page.evaluate(() => document.documentElement.scrollWidth), `${theme}: sideways at ${at} px`).toBeLessThanOrEqual(at);
        }
        await page.evaluate(() => scrollTo(0, 0));
        await page.screenshot({ path: `test-results/screens/research-banking-${theme}-${width}.png`, fullPage: true, animations: "disabled", style: mobile ? 'nav[aria-label="Sections"] { visibility: hidden !important; }' : "" });
      }
      if (!mobile) {
        await page.emulateMedia({ media: "print" });
        await page.setViewportSize({ width: 718, height: 1000 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth), "print: sideways").toBeLessThanOrEqual(718);
        await page.screenshot({ path: "test-results/screens/research-banking-print.png", fullPage: true, animations: "disabled" });
        // the owner's order of 2026-12-31: no frame for the sheet's edge to cut, no row tied to the next, and a file with the report's own name
        const paper = await page.getByTestId("research-report").evaluate((el) => ({
          sides: [...new Set([...el.querySelectorAll("table")].flatMap((t) => [t, t.parentElement!]).map((x) => getComputedStyle(x).borderLeftWidth + getComputedStyle(x).borderRightWidth))],
          tied: [...el.querySelectorAll("tr *")].filter((x) => getComputedStyle(x).breakAfter === "avoid").length,
          sheet: getComputedStyle(document.querySelector("main")!.closest("body > div")!).getPropertyValue("page"),
        }));
        expect(paper).toEqual({ sides: ["0px0px"], tied: 0, sheet: "report" });
        // the browser prints its own lines (date, title, address) only in a margin that the page's own boxes leave free
        const boxes = await page.evaluate(() => {
          const all = (rules: CSSRuleList): CSSRule[] => [...rules].flatMap((rule) => [rule, ...("cssRules" in rule ? all(rule.cssRules as CSSRuleList) : [])]);
          const sheet = [...document.styleSheets].flatMap((s) => all(s.cssRules)).find((rule) => rule instanceof CSSPageRule && rule.selectorText === "report")!;
          return [...(sheet as unknown as CSSGroupingRule).cssRules].map((rule) => (rule as unknown as { name: string }).name).sort();
        });
        expect(boxes).toEqual(expect.arrayContaining(["bottom-center", "bottom-left", "bottom-right", "top-center", "top-left", "top-right"]));
        // what a calculated figure is made of, its exchange rate with the source, is on paper too
        await expect(page.getByTestId("research-calculated").filter({ hasText: "512.04 pesos" }).locator("li", { hasText: "512.04 pesos" })).toBeVisible();
        await page.emulateMedia({ media: null });
        await page.evaluate(() => { window.print = () => { document.documentElement.dataset.file = document.title; }; }); // it returns at once, as on some phones
        const before = await page.title();
        await page.getByRole("button", { name: "Save as PDF", exact: true }).click();
        await expect(page.locator("html")).toHaveAttribute("data-file", "Freedonia — Banking Sector Overview");
        await page.getByRole("button", { name: "Save as PDF", exact: true }).click(); // a second press before the first window is closed
        await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
        expect(await page.title(), "the page has its own title again").toBe(before);
        await page.pdf({ path: "test-results/screens/research-banking.pdf", preferCSSPageSize: true });
      }
    });
  });
}
