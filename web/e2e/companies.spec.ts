// PLAN-0017 T5 — Companies in the browser (SPEC-0026 REQ-2601, REQ-2603 to REQ-2608, REQ-2615, REQ-2617, REQ-2621, REQ-2622, REQ-2625;
// AC-2601, AC-2604 to AC-2606, AC-2616, AC-2617, AC-2624, AC-2625): the list and a company's page on three INVENTED companies
// (e2e/companies-sample.ts). No real database, no outside address. What needs no browser is in tests/companies.test.tsx; few
// tests with much in each, because all browser checks share one time limit. "No outside call" is in e2e/outside-calls.spec.ts.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { FAKE_URL } from "./fake-supabase";
import { logIn } from "./session";

const BOTH = ["light", "dark"];
const PAGE = "/companies/ZZTOOL";
const be = (role: "owner" | "viewer" | "none") => fetch(`${FAKE_URL}/__fake/today?role=${role}&quiet=1`, { method: "POST" });
const dress = (page: Page, theme: string) => page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Both looks: no sideways scroll, the accessibility scan (once per view: everything unfolded at 1440 px in light, the rest at 375 px in both), and on the
 *  builder's own machine a picture; GitHub's run has no use for the pictures and little time. */
async function look(page: Page, name: string, width: number, { scan = [] as string[], whole = true } = {}) {
  for (const theme of ["light", "dark"]) {
    await dress(page, theme);
    if (scan.includes(theme)) {
      const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), `${name}, ${theme}`).toEqual([]);
    }
    expect(await sideways(page), `${name}, ${theme}: sideways`).toBeLessThanOrEqual(0);
    if (process.env.CI) continue;
    const style = whole && width < 640 ? 'nav[aria-label="Sections"] { visibility: hidden !important; }' : "";
    await page.screenshot({ path: `test-results/screens/companies-${name}-${theme}-${width}.png`, fullPage: whole, style, animations: "disabled" });
  }
  await dress(page, "light");
}

/** Numbers that wrap, cells wider than their room, lines thicker than 1 px, and (on a phone) controls under 44 px. */
const faults = (page: Page, phone: boolean) =>
  page.evaluate((phone) => {
    const found: string[] = [];
    for (const el of document.querySelectorAll("main *")) {
      if (!el.checkVisibility()) continue;
      const css = getComputedStyle(el);
      for (const side of ["Top", "Right", "Bottom", "Left"] as const) if (parseFloat(css[`border${side}Width`]) > 1) found.push(`line: ${el.className}`);
    }
    for (const cell of document.querySelectorAll("main td [data-value]")) {
      if (!cell.checkVisibility()) continue;
      const number = document.createRange();
      number.selectNodeContents(cell.firstElementChild!.firstChild!); // the number's own text, without what is only read out
      if (number.getClientRects().length > 1) found.push(`wrapped: ${cell.textContent}`);
      const [its, room] = [number.getBoundingClientRect(), cell.closest("td")!.getBoundingClientRect()];
      if (its.left < room.left - 0.5 || its.right > room.right + 0.5) found.push(`too wide: ${cell.textContent}`);
    }
    for (const box of document.querySelectorAll("main .overflow-x-auto")) {
      const name = box.querySelector("table")?.getAttribute("aria-label");
      // six columns of amounts do not fit a phone: this one table, behind "More detail", scrolls in its own box
      if (box.checkVisibility() && box.scrollWidth > box.clientWidth + 1 && !(phone && name === "All measures")) found.push(`table scrolls: ${name}`);
    }
    if (phone) for (const el of document.querySelectorAll("main a, main button, main summary")) {
      if (!el.checkVisibility()) continue;
      const box = el.getBoundingClientRect();
      const layer = getComputedStyle(el, "::before");
      if (Math.max(box.height, parseFloat(layer.height) || 0) < 43.5 || Math.max(box.width, parseFloat(layer.width) || 0) < 43.5) found.push(`small: ${el.textContent}`);
    }
    return [...new Set(found)];
  }, phone);

test.afterEach(() => be("owner"));

for (const [width, height, phone] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1 });

    test(`Companies at ${width} px: the list, a company from its summary to More detail, and the bank`, async ({ page }) => {
      test.setTimeout(90_000);
      await logIn(page);
      await page.goto("/companies");
      const rows = page.getByTestId("company-row");
      await expect(rows).toHaveCount(4);
      await expect(rows.nth(0)).toContainText("Invented Tools Company");
      await expect(rows.nth(0)).toContainText("Latest report filed Nov 5, 2026");
      await expect(rows.nth(2)).toContainText("The SEC's list has no company with this ticker.");
      await expect(rows.nth(3)).toContainText("Waiting to be read");
      await expect(page.locator('nav a[href^="/companies"]'), "nothing of Companies is in the menu").toHaveCount(0);
      expect(await faults(page, phone)).toEqual([]);
      await look(page, "list", width, { scan: phone ? BOTH : [] });

      await rows.nth(0).getByRole("link").click();
      await page.waitForURL((u) => u.pathname === PAGE);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Invented Tools Company");
      await expect(page.getByTestId("summary")).toContainText("Revenue grew 11.5% to $10.24 billion in fiscal 2026");
      await expect(page.getByTestId("failed-check")).toContainText("the balance sheet balances, Jun 30, 2025");
      await expect(page.getByTestId("check-not-run")).toHaveCount(5);
      await expect(page.getByTestId("stage-two")).toHaveCount(1);
      expect(await faults(page, phone)).toEqual([]);
      await look(page, "page-top", width, { whole: false });
      await look(page, "page", width, { scan: phone ? BOTH : [] });

      // the measure's words, where it comes from, and an empty cell's reason on a tap; Escape gives the place back
      const open = page.getByTestId("explain");
      const ratio = page.getByRole("button", { name: "Return on operating assets, plain", exact: true }).first();
      await (phone ? ratio.tap() : ratio.click());
      await expect(open).toContainText("operating lease liabilities are deducted");
      await expect(open.getByTestId("explain-period")).toHaveCount(2);
      await expect(open.getByTestId("explain-period").first()).toContainText("Fiscal 2026");
      await expect(open.getByTestId("explain-from").first()).toContainText("Operating income$1.71 billion");
      await expect(open.getByRole("link").first()).toHaveAttribute("href", /^https:\/\/www\.sec\.gov\//);
      await look(page, "words", width, { scan: phone ? BOTH : [], whole: false });
      await page.keyboard.press("Escape");
      await expect(open).toBeHidden();
      await expect(ratio).toBeFocused();
      const growth = page.getByRole("table", { name: "Business" }).getByRole("button", { name: "Revenue growth over one year" });
      await growth.click();
      await expect(open.getByTestId("explain-period").first()).toContainText("Not enough history");
      await open.getByRole("button", { name: "Close" }).click();

      // More detail unfolds what is here already: nothing is asked of anybody
      const asked: string[] = [];
      page.on("request", (r) => asked.push(r.url()));
      const more = page.getByTestId("more");
      await more.locator("> summary").click();
      for (const part of await more.locator("details > summary").all()) await part.click();
      await expect(page.getByTestId("more-restated")).toContainText("First reported: $9.11 billion");
      await expect(page.getByTestId("more-reports")).toContainText("an amended report, filed Nov 20, 2024");
      await expect(page.getByTestId("more-definitions")).toContainText("Operating income plus depreciation and amortisation.");
      expect(asked, "unfolding asks for nothing").toEqual([]);
      expect(await faults(page, phone)).toEqual([]);
      await look(page, "more", width, { scan: phone ? [] : ["light"] });
      if (phone) {
        await page.setViewportSize({ width: 320, height: 700 });
        const wide = await page.evaluate(() => [...document.querySelectorAll("main *")].filter((el) => el.checkVisibility() && !el.closest(".overflow-x-auto") && el.getBoundingClientRect().right > document.documentElement.clientWidth).map((el) => `${el.tagName} ${el.textContent!.slice(0, 60)}`));
        expect(wide, "320 px: beyond the edge").toEqual([]);
        expect(await sideways(page), "320 px").toBeLessThanOrEqual(0);
        expect((await faults(page, phone)).filter((fault) => !fault.startsWith("table scrolls")), "320 px").toEqual([]);
      }

      await page.goto("/companies/zzbank");
      await expect(page.getByTestId("company-without-figures")).toContainText("comes with the banks’ method");
      await expect(page.getByRole("table")).toHaveCount(0);
      await look(page, "bank", width, { scan: phone ? BOTH : [] });
    });
  });
}

/** The part "Industry" by itself, in both looks, for the eye (only on the builder's own machine). */
async function part(page: Page, id: string, name: string, width: number) {
  if (process.env.CI) return;
  for (const theme of BOTH) {
    await dress(page, theme);
    await page.getByTestId(id).screenshot({ path: `test-results/screens/companies-${name}-${theme}-${width}.png`, animations: "disabled", style: "header, nav { visibility: hidden !important; } dialog { max-height: none !important; } [data-testid=playbook] header { visibility: visible !important; }" });
  }
  await dress(page, "light");
}

for (const [width, height, phone] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`playbooks, ${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1 });
    test.beforeEach(() => test.setTimeout(90_000));
    test.afterEach(() => fetch(`${FAKE_URL}/__fake/reset?quiet=1`, { method: "POST" }));

    test(`industry measures at ${width} px: the proposal with its reason, and each measure with its sentence`, async ({ page }) => {
      await logIn(page);
      await page.goto(PAGE);
      const block = page.getByTestId("industry");
      await expect(block.getByTestId("industry-which")).toContainText("Proposed from the SEC’s industry code, because the SEC lists the company under industry code 3490");
      const table = page.getByRole("table", { name: "Industry: Industrials and aerospace" });
      await expect(table.locator("[data-under]")).toHaveCount(4);
      await expect(table).toContainText("Inventory equalled 16.6% of a year's revenue at the end of fiscal 2026, up from 16.5% in fiscal 2022; for comparison: the total of the US group “Machinery” was 16.6% (January 2026).");
      await table.getByRole("button", { name: "Inventory as a share of revenue" }).click();
      // in the order of our lines: revenue stands before inventory
      await expect(page.getByTestId("explain").getByTestId("explain-from").first()).toHaveText("Worked out from:Revenue$10.24 billionInventory$1.70 billion");
      await page.keyboard.press("Escape");
      expect(await faults(page, phone)).toEqual([]);
      await part(page, "industry", "industry", width);
    });

    test(`change the industry at ${width} px: his choice stays after a reload; a viewer's press writes nothing`, async ({ page }) => {
      await logIn(page);
      await page.goto(PAGE);
      const which = page.getByTestId("industry-which");
      const box = page.getByTestId("industry-choice");
      const change = page.getByRole("button", { name: "Change the industry" });
      await change.click();
      await expect(box.getByRole("group", { name: "Playbook", exact: true }).getByRole("radio")).toHaveCount(6);
      await box.getByRole("radio", { name: /^Retail/ }).check();
      await box.getByText("A second playbook").click();
      await box.getByRole("group", { name: "Second playbook" }).getByRole("radio", { name: "Software" }).check();
      const small = await box.evaluate((el) => [...el.querySelectorAll("label, button, summary")].filter((one) => one.checkVisibility() && one.getBoundingClientRect().height < 43.5).map((one) => one.textContent));
      if (phone) expect(small, "44 px to the finger").toEqual([]);
      const axe = await new AxeBuilder({ page }).include('[data-testid="industry-choice"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      expect(axe.violations.map((v) => v.id)).toEqual([]);
      await part(page, "industry-choice", "industry-choice", width);
      await box.getByRole("button", { name: "Save" }).click();
      await expect(box).toBeHidden();
      await expect(which).toContainText("Your choice.");
      await page.reload();
      await expect(which).toContainText(/Retail.*and Software.*Your choice\./);
      await expect(page.getByRole("table", { name: "Industry: Retail" })).toBeVisible();
      await part(page, "industry", "industry-two", width);

      await change.click();
      await box.getByRole("radio", { name: "No playbook" }).check();
      await be("viewer");
      await box.getByRole("button", { name: "Save" }).click();
      await expect(box.getByRole("alert")).toHaveText("Not saved: only the site's owner can do this.");
      await be("owner");
      await page.reload();
      await expect(which).toContainText("Retail");
      await change.click();
      await box.getByRole("radio", { name: "No playbook" }).check();
      await box.getByRole("button", { name: "Save" }).click();
      await expect(which).toHaveText("No playbook fitsYour choice.");
      await expect(page.getByTestId("draft")).toHaveCount(0);
      await expect(page.getByTestId("more-playbook")).toHaveCount(0);
    });

    test(`draft at ${width} px: the mark beside what a playbook gives, and the whole playbook under More detail`, async ({ page }) => {
      await logIn(page);
      await page.goto(PAGE);
      await expect(page.getByTestId("industry").getByTestId("draft")).toHaveCount(6);
      await page.getByTestId("more").locator("> summary").click();
      const fold = page.getByTestId("more-playbook");
      await fold.locator("> summary").click();
      await expect(fold.getByTestId("draft")).toHaveText("draft");
      await expect(fold.getByTestId("playbook-measure")).toHaveCount(6);
      await expect(fold).toContainText("Aircraft under construction stay in stock for years.");
      await expect(fold).toContainText("Not read yet: figures taken from a filing's text come with the second half of stage 1.");
      expect(await faults(page, phone)).toEqual([]);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      await part(page, "more-playbook", "playbook", width);
    });
  });
}

test("a viewer, an account without a role and nobody: not found or the login, and no word of a company in the answer; an unknown address; one that waits", async ({ page, playwright, baseURL }) => {
  await logIn(page);
  await page.goto("/companies/ZZWAIT");
  await expect(page.getByTestId("company-waiting")).toContainText("Waiting to be read");
  await page.goto("/companies/ZZNOBODY");
  await expect(page.getByText("could not be found")).toBeVisible();
  for (const role of ["viewer", "none"] as const) {
    await be(role);
    for (const address of ["/companies", PAGE, "/companies/ZZBANK", "/companies/ZZWAIT"]) {
      const text = await (await page.context().request.get(address)).text();
      expect(text, `${role} ${address}: not found`).toMatch(/<meta name="robots" content="noindex"/);
      expect(text, `${role} ${address}`).not.toMatch(/Invented|Waiting to be read|banks’ method|Revenue|Companies/);
    }
  }
  await page.goto(PAGE);
  await expect(page.getByText("could not be found")).toBeVisible();
  const signedOut = await playwright.request.newContext({ baseURL });
  for (const address of ["/companies", PAGE]) {
    const answer = await signedOut.get(address, { maxRedirects: 0 });
    expect([answer.status(), new URL(answer.headers().location, baseURL).pathname], address).toEqual([307, "/login"]);
  }
  await signedOut.dispose();
});
