// PLAN-0017 T5 — Companies in the browser (SPEC-0026 REQ-2601, REQ-2603 to REQ-2608, REQ-2615, REQ-2617, REQ-2621, REQ-2622, REQ-2625;
// AC-2601, AC-2604 to AC-2606, AC-2616, AC-2617, AC-2624, AC-2625): the list and a company's page on three INVENTED companies
// (e2e/companies-sample.ts), and T9's "Add" (REQ-2602; AC-2602). No real database, no outside address, no run. What needs no browser is in tests/companies.test.tsx; few
// tests with much in each, because all browser checks share one time limit. "No outside call" is in e2e/outside-calls.spec.ts.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { FAKE_URL } from "./fake-supabase";
import { dress } from "./dress";
import { logIn } from "./session";

const BOTH = ["light", "dark"];
const PAGE = "/companies/ZZTOOL";
const be = (role: "owner" | "viewer" | "none") => fetch(`${FAKE_URL}/__fake/today?role=${role}&quiet=1`, { method: "POST" });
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

/** Numbers that wrap, cells wider than their room, lines thicker than 1 px, and (on a phone) controls under 44 px: all in one
 *  line, so that a failure on another machine names them. */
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
      if (name && box.checkVisibility() && box.scrollWidth > box.clientWidth && !(phone && name === "All measures")) found.push(`table scrolls: ${name} by ${box.scrollWidth - box.clientWidth} px`);
    }
    if (phone) for (const el of document.querySelectorAll("main a, main button, main summary")) {
      if (!el.checkVisibility()) continue;
      const box = el.getBoundingClientRect();
      const layer = getComputedStyle(el, "::before");
      if (Math.max(box.height, parseFloat(layer.height) || 0) < 43.5 || Math.max(box.width, parseFloat(layer.width) || 0) < 43.5) found.push(`small: ${el.textContent}`);
    }
    return [...new Set(found)].join(" | ");
  }, phone);

/** What a reader sees on the main view, "More detail" closed: the words that are shown, without what is only read out. */
const shownWords = (page: Page) =>
  page.evaluate(() => {
    const said: string[] = [];
    const walk = document.createTreeWalker(document.querySelector("main")!, NodeFilter.SHOW_TEXT);
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      const el = node.parentElement!;
      if (el.checkVisibility() && !el.closest(".sr-only, dialog")) said.push(node.textContent!);
    }
    return said.join(" ");
  });
/** The tables a reader sees, each with the number of its columns. */
const tablesShown = (page: Page) => page.evaluate(() => [...document.querySelectorAll("main table")].filter((t) => t.checkVisibility()).map((t) => `${t.getAttribute("aria-label")}: ${t.querySelectorAll("thead th").length}`));
/** The closed page's height on a phone before the owner's order of 2026-12-29 (docs/screens/companies, the picture of that day: 10,546 px at two device pixels a point). */
const PHONE_BEFORE = 5273;

test.afterEach(() => be("owner"));
const put = (body: object) => fetch(`${FAKE_URL}/__fake/companies`, { method: "POST", body: JSON.stringify(body) }).then((r) => r.json() as Promise<{ additions: string[] }>);
// The logo of a company comes through the site's own image route, which asks an outside service for it: an invented ticker has
// none, and no test may wait for an outside answer. The letter tile stays, as it does for every company without a logo.
test.beforeEach(({ page }) => page.route("**/_next/image?*", (route) => route.abort()));

for (const [width, height, phone] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1 });

    test(`Companies at ${width} px: the list, a company from its summary to More detail, and the bank`, async ({ page }) => {
      test.setTimeout(90_000);
      await logIn(page);
      await page.goto("/companies");
      const rows = page.getByTestId("company-row");
      await expect(rows).toHaveCount(4);
      const tool = page.locator('[data-company="ZZTOOL"]');
      await expect(tool).toContainText("Invented Tools");
      await expect(tool).toContainText("Nov 5, 2026");
      await expect(rows.nth(2)).toContainText("The SEC's list has no company with this ticker.");
      await expect(rows.nth(3), "asked for longer ago than 15 minutes").toContainText("No answer came");
      const tab = page.getByRole("navigation", { name: "Companies", exact: true });
      await expect(tab.getByRole("link")).toHaveText(["Companies", "Compare", "Valuation"]);
      await expect(tab.locator('[aria-current="page"]')).toHaveText(["Companies"]);
      expect(await faults(page, phone)).toBe("");
      await look(page, "list", width, { scan: phone ? BOTH : [] });

      await tool.getByRole("link").click();
      await page.waitForURL((u) => u.pathname === PAGE);
      await page.reload(); // the browser keeps the list it left, with a window of the same name
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Invented Tools");
      await expect(tab.locator('[aria-current="page"]'), "a company's page is under the tab Companies").toHaveText(["Companies"]);
      await expect(page.getByTestId("summary")).toContainText("Revenue grew 11.5% to $10.24 billion in fiscal 2026");
      await look(page, "page-top", width, { whole: false });
      await look(page, "page", width, { scan: phone ? BOTH : [] });
      // a: what the company is and five large figures, each with its five years, then "In short"
      const head = page.getByTestId("company-head");
      await expect(head.locator("[data-logo]")).toBeVisible();
      await expect(head).toContainText("ZZTOOL");
      await expect(head.getByTestId("head-industry")).toHaveText("Industrials and aerospacedraft");
      await expect(head).toContainText("Newest report filed Nov 5, 2026");
      const tiles = page.getByTestId("tile");
      await expect(tiles).toHaveCount(5);
      await expect(tiles.nth(0)).toContainText("$10.24bnUp 11.5% on 2025");
      await expect(tiles.nth(4)).toContainText("0.37×0.40× in 2025");
      await expect(page.getByTestId("spark")).toHaveCount(5);
      // d: the failed check in one line near the top; what passed or could not run is not on the main view
      await expect(page.locator("p[data-testid=failed-check]")).toHaveText("An audit check failed: “the balance sheet balances” does not hold at Jun 30, 2025, off by $12 million. It touches the figures of fiscal 2025 and fiscal 2026. Annual report to Jun 30, 2026 (10-K), filed Aug 14, 2026");
      await expect(page.getByTestId("checks")).toBeHidden();
      await expect(page.getByTestId("stage-two")).toHaveCount(1);
      // b: the charts carry the page
      for (const picture of ["revenue-picture", "margins-picture", "cash-profit-picture", "cash-picture"]) await expect(page.getByTestId(picture)).toBeVisible();
      // c: sources, crosses, "restated", "not reported" and the checks that could not run are off the main view
      expect(await shownWords(page)).not.toMatch(/restated|not reported|†|Sources?:|could not run|passed|not checked/i);
      // f: on a phone no table of more than three columns, and shorter than it was; the line in the log says by how much
      const tables = await tablesShown(page);
      expect(tables, "look B: the charts carry the page, with one table of three columns").toEqual(["Quality and debt: 3"]);
      if (phone) {
        const height = await page.evaluate(() => document.documentElement.scrollHeight);
        console.log(`PHONE HEIGHT ${height} of ${PHONE_BEFORE}`);
        expect(height).toBeLessThan(PHONE_BEFORE);
      }
      expect(await faults(page, phone)).toBe("");
      await sections(page);

      // a calculated measure opens its formula (e2e/companies-formula.spec.ts has the panel itself): its exact name, the period, the
      // figures it was worked out from with their reports, and its notes; Escape gives the place back
      const open = page.getByTestId("explain");
      const panel = page.getByTestId("formula-panel");
      const ratio = page.getByRole("button", { name: "Return on capital", exact: true }).first();
      await (phone ? ratio.tap() : ratio.click());
      await expect(panel.getByTestId("formula-exact")).toHaveText("Return on operating assets, plain");
      await expect(panel).toContainText("Fiscal 2026");
      await expect(panel.getByTestId("formula-history")).toContainText("The last 5 years");
      await expect(panel.getByTestId("formula-parts").getByRole("button").first()).toHaveText(/Operating income\$1\.71 billion$/);
      await panel.getByTestId("formula-parts").getByRole("button").first().click();
      await expect(panel.getByRole("link").first()).toHaveAttribute("href", /^https:\/\/www\.sec\.gov\//);
      await page.keyboard.press("Escape");
      await expect(panel).toHaveCount(0);
      await expect(ratio).toBeFocused();
      // a tap on a figure: its own period first, with what it rests on, its notes and its report
      await page.getByRole("table", { name: "Quality and debt" }).locator('[data-row="return_on_operating_assets"] [data-figure]').nth(1).click();
      await expect(panel).toContainText("Fiscal 2025");
      await expect(panel.getByTestId("formula-notes")).toContainText("Audit check failed: the balance sheet balances.");
      await panel.getByRole("button", { name: "Close" }).click();
      await tiles.nth(0).click();
      await expect(open).toContainText("Revenue as the company reports it.");
      await expect(open.getByTestId("explain-period").first()).toContainText("Fiscal 2026");
      await expect(open.getByTestId("explain-period").nth(1)).toContainText("Restated");
      await look(page, "words", width, { scan: phone ? BOTH : [], whole: false });
      await open.getByRole("button", { name: "Close" }).click();
      // a figure in the bars opens its own row at its own year
      await page.getByTestId("bar-growth").nth(2).click();
      await expect(panel).toContainText("Revenue growth over one year");
      await expect(panel).toContainText("Fiscal 2024");
      await panel.getByRole("button", { name: "Close" }).click();
      await page.getByTestId("bar-amount").nth(1).click();
      await expect(open.getByTestId("explain-period").first()).toContainText("Fiscal 2023");
      await open.getByRole("button", { name: "Close" }).click();

      // More detail unfolds what is here already: nothing is asked of anybody
      const asked: string[] = [];
      page.on("request", (r) => asked.push(r.url()));
      const more = page.getByTestId("more");
      await more.locator("> summary").click();
      for (const part of await more.locator("details > summary").all()) await part.click();
      await page.getByRole("table", { name: "All measures" }).getByRole("button", { name: "Yearly revenue growth, five years", exact: true }).click();
      await expect(panel.getByTestId("formula-notes")).toContainText(/Fiscal 2022.*Not enough history/);
      await panel.getByRole("button", { name: "Close" }).click();
      await expect(page.getByTestId("check-not-run")).toHaveCount(5);
      await expect(page.getByTestId("check-not-run").first()).toBeVisible();
      await expect(page.getByTestId("more")).toContainText("restated");
      await expect(page.getByTestId("more-restated")).toContainText("First reported: $9.11 billion");
      await expect(page.getByTestId("more-reports")).toContainText("an amended report, filed Nov 20, 2024");
      await expect(page.getByTestId("more-definitions")).toContainText("Operating income plus depreciation and amortisation.");
      expect(asked, "unfolding asks for nothing").toEqual([]);
      expect(await faults(page, phone)).toBe("");
      await look(page, "more", width, { scan: phone ? [] : ["light"] });
      if (phone) {
        await page.setViewportSize({ width: 320, height: 700 });
        const wide = await page.evaluate(() => [...document.querySelectorAll("main *")].filter((el) => el.checkVisibility() && !el.closest(".overflow-x-auto") && el.getBoundingClientRect().right > document.documentElement.clientWidth).map((el) => `${el.tagName} ${el.textContent!.slice(0, 60)}`));
        expect(wide, "320 px: beyond the edge").toEqual([]);
        expect(await sideways(page), "320 px").toBeLessThanOrEqual(0);
        expect((await faults(page, phone)).split(" | ").filter((fault) => fault && !fault.startsWith("table scrolls")).join(" | "), "320 px").toBe("");
      }

      await page.goto("/companies/zzbank");
      await expect(page.getByTestId("company-without-figures")).toContainText("comes with the banks’ method");
      await expect(page.getByRole("table")).toHaveCount(0);
      await look(page, "bank", width, { scan: phone ? BOTH : [] });
    });
  });
}

/** The industry stands behind "More detail", the first part there (the owner's wish of 2026-12-31): two presses. */
async function openIndustry(page: Page) {
  const block = page.getByTestId("industry");
  await expect(block).toBeHidden();
  await page.getByTestId("more").locator("> summary").click();
  await page.getByTestId("more-industry").locator("> summary").click();
  await expect(block).toBeVisible();
}

/** The line of sections: under the site's own bar wherever the page stands; a press jumps to the section, below the line, and marks it. */
async function sections(page: Page) {
  const line = page.getByRole("navigation", { name: "On this page" });
  await expect(line.getByRole("link")).toHaveText(["Summary", "Business", "Quality and debt", "Cash", "Peers"]);
  await expect(line.locator("[aria-current]")).toHaveText("Summary");
  const place = () => line.evaluate((el) => [el.getBoundingClientRect().top - document.querySelector("header")!.getBoundingClientRect().bottom, el.getBoundingClientRect().bottom]);
  const steps = await page.evaluate(() => window.history.length);
  for (const [name, id] of [["Quality and debt", "quality"], ["Business", "business"]]) {
    await line.getByRole("link", { name }).click();
    await expect(line.locator("[aria-current]")).toHaveText(name);
    const [apart, under] = await place();
    expect(Math.abs(apart), "right under the site's bar").toBeLessThanOrEqual(1);
    const top = await page.locator(`#${id}`).evaluate((el) => el.getBoundingClientRect().top);
    expect(top, `${name} starts below the line`).toBeGreaterThanOrEqual(under);
    expect(top).toBeLessThan(under + 40);
  }
  expect(await page.evaluate(() => window.history.length), "a jump is no step of the way back").toBe(steps);
  await line.getByRole("link", { name: "Peers" }).click();
  await expect(line.locator("[aria-current]")).toHaveText("Peers");
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(line.locator("[aria-current]")).toHaveText("Summary");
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
      await openIndustry(page);
      const block = page.getByTestId("industry");
      await expect(block.getByTestId("industry-which")).toContainText("Proposed from the SEC’s industry code, because the SEC lists the company under industry code 3490");
      const table = page.getByRole("table", { name: "Industry: Industrials and aerospace" });
      await expect(table.locator("[data-under]")).toHaveCount(3);
      await expect(table).toContainText("Inventory equalled 16.6% of a year's revenue at the end of fiscal 2026, up from 16.5% in fiscal 2022; for comparison: the total of the US group “Machinery” was 16.6% (January 2026).");
      await table.getByRole("button", { name: "Inventory to revenue", exact: true }).click();
      await expect(page.getByTestId("formula-parts").getByRole("button")).toHaveText([/Inventory\$1\.70 billion$/, /Revenue\$10\.24 billion$/]);
      await page.keyboard.press("Escape");
      expect(await faults(page, phone)).toBe("");
      await part(page, "industry", "industry", width);
    });

    test(`change the industry at ${width} px: his choice stays after a reload; a viewer's press writes nothing`, async ({ page }) => {
      await logIn(page);
      await page.goto(PAGE);
      const which = page.getByTestId("industry-which");
      const box = page.getByTestId("industry-choice");
      const change = page.getByRole("button", { name: "Change the industry" });
      await openIndustry(page);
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
      await openIndustry(page);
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
      await openIndustry(page);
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
      await expect(page.getByTestId("industry").getByTestId("draft")).toHaveCount(4);
      await expect(page.getByTestId("company-head").getByTestId("draft")).toHaveCount(1);
      await page.getByTestId("more").locator("> summary").click();
      const fold = page.getByTestId("more-playbook");
      await fold.locator("> summary").click();
      await expect(fold.getByTestId("playbook").getByTestId("draft")).toHaveText("draft");
      await expect(fold.getByTestId("industry-notes")).toContainText("was read on");
      await expect(fold.getByTestId("playbook-measure")).toHaveCount(6);
      await expect(fold).toContainText("Aircraft under construction stay in stock for years.");
      await expect(fold).toContainText("Not read yet: figures taken from a filing's text come with the second half of stage 1.");
      expect(await faults(page, phone)).toBe("");
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      await part(page, "more-playbook", "playbook", width);
    });
  });
}

for (const [width, height, phone] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`peers, ${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1 });
    test.beforeEach(() => test.setTimeout(90_000));
    test.afterEach(() => fetch(`${FAKE_URL}/__fake/reset?quiet=1`, { method: "POST" }));
    const put = (n: number) => fetch(`${FAKE_URL}/__fake/peers?n=${n}`, { method: "POST" });

    test(`peers at ${width} px: the proposal, a figure's source, his choice after a reload, and a viewer's press writes nothing`, async ({ page }) => {
      await put(6);
      await logIn(page);
      await page.goto(PAGE);
      const block = page.getByTestId("peers");
      const table = page.getByRole("table", { name: "Peers" });
      const heads = table.locator("thead th:visible");
      await expect(page.getByTestId("peers-which")).toHaveText("Proposed: the same industry, nearest in revenue.");
      await expect(table.locator("tbody tr")).toHaveCount(6);
      // on a phone the company beside one peer, and a button for each of the others; on a wide screen all seven
      await expect(heads).toHaveCount(phone ? 3 : 8);
      await expect(heads.nth(2)).toHaveText(/ZZGEAR.*Jun 2026$/);
      expect(await faults(page, phone)).toBe("");
      expect(await shownWords(page)).not.toMatch(/restated|not reported|†|Sources?:|could not run|passed|not checked/i);
      await part(page, "peers", "peers", width);
      if (phone) for (const theme of BOTH) {
        await dress(page, theme);
        const axe = await new AxeBuilder({ page }).include('[data-testid="peers"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
        expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), theme).toEqual([]);
      }
      await dress(page, "light");
      if (phone) await page.getByTestId("peers-beside").getByRole("button", { name: "ZZCAST" }).tap();
      const open = page.getByTestId("explain");
      const cast = (row: string) => table.locator(`[data-row="${row}"] td:nth-child(5) [data-figure]`);
      await expect(cast("net_debt_to_ebitda")).toHaveText("not meaningful");
      await cast("return_on_operating_assets").click();
      await expect(open).toContainText("Not reported by the company");
      await page.keyboard.press("Escape");
      await cast("revenue_shown").click();
      await expect(open.getByRole("heading")).toHaveText("Revenue, ZZCAST");
      await expect(open.getByRole("link")).toHaveAttribute("href", "https://www.sec.gov/invented/ZZCAST");
      await page.keyboard.press("Escape");
      expect(await faults(page, phone), "with another peer beside it").toBe("");

      const box = page.getByTestId("peers-choice");
      await block.getByRole("button", { name: "Confirm or change the peers" }).click();
      await expect(box.getByRole("combobox")).toHaveCount(6);
      await box.getByLabel("Peer 1").selectOption({ label: "ZZSHOP, Invented Stores" });
      await box.getByLabel("Peer 6").selectOption("");
      const small = await box.evaluate((el) => [...el.querySelectorAll("select, button")].filter((one) => one.getBoundingClientRect().height < 43.5).map((one) => one.textContent));
      if (phone) expect(small, "44 px to the finger").toEqual([]);
      const axe = await new AxeBuilder({ page }).include('[data-testid="peers-choice"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      expect(axe.violations.map((v) => v.id)).toEqual([]);
      await part(page, "peers-choice", "peers-choice", width);
      await box.getByRole("button", { name: "Save" }).click();
      await expect(box).toBeHidden();
      await page.reload();
      await expect(page.getByTestId("peers-which")).toHaveText("Your choice.");
      await expect(heads.nth(2)).toHaveText(/ZZSHOP.*Jan 2026$/);
      await expect(table.locator("thead th")).toHaveCount(7);

      await block.getByRole("button", { name: "Change the peers" }).click();
      await box.getByLabel("Peer 1").selectOption("");
      await be("viewer");
      await box.getByRole("button", { name: "Save" }).click();
      await expect(box.getByRole("alert")).toHaveText("Not saved: only the site's owner can do this.");
      await be("owner");
      await page.reload();
      await expect(heads.nth(2)).toHaveText(/ZZSHOP.*Jan 2026$/);
    });

    test(`peers at ${width} px: three on the site and one more needed; none, and the sentence`, async ({ page }) => {
      await put(3);
      await logIn(page);
      await page.goto(PAGE);
      await expect(page.getByTestId("peers-which")).toHaveText("Proposed: the same industry, nearest in revenue. 1 more needed for a set of four.");
      expect(await faults(page, phone)).toBe("");
      await part(page, "peers", "peers-three", width);
      await put(0);
      await page.reload();
      await expect(page.getByTestId("peers-which")).toHaveText("No peers are on the site yet: no other company here has the playbook “Industrials and aerospace”.");
      await expect(page.getByRole("table", { name: "Peers" })).toHaveCount(0);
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

// PLAN-0017 T9. GitHub is never asked: the site of these checks has no start token, so a press that passes every check ends at "not set
// up"; the one accepted press is answered here and its wish put into the fake, as the route does (tests/companies-add.test.ts).
for (const [width, height, phone] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`add, ${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1 });
    test.afterEach(() => fetch(`${FAKE_URL}/__fake/reset?quiet=1`, { method: "POST" }));

    test(`add a company at ${width} px: the box, each sentence, and the list that looks again by itself`, async ({ page }) => {
      test.setTimeout(120_000);
      await logIn(page);
      await page.goto("/companies");
      const box = page.getByRole("combobox", { name: "Ticker or company" });
      const button = page.getByRole("button", { name: "Add", exact: true });
      const said = page.getByTestId("add-said");
      const rows = page.getByTestId("company-row");
      const press = async (ticker: string) => {
        await box.fill(ticker);
        await (phone ? button.tap() : button.click());
      };

      // one line, tall enough for a finger, and letters a phone does not zoom into
      await expect(said).toContainText("A US company by its ticker");
      const [its, beside] = [(await box.boundingBox())!, (await button.boundingBox())!];
      expect(Math.abs(its.y + its.height / 2 - beside.y - beside.height / 2)).toBeLessThan(2);
      expect(beside.x).toBeGreaterThan(its.x + its.width);
      expect(await box.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
      if (phone) expect([its.height, beside.height, beside.width].every((side) => side >= 44), "44 px").toBe(true);

      // refused by the site's own server, with nothing stored
      await press("no ticker");
      await expect(said).toContainText("Type a ticker of at most 15");
      await look(page, "add-bad", width);
      await press("zztool");
      await expect(said).toHaveText("ZZTOOL is already on the site. Open Invented Tools");
      await expect(said.getByRole("link")).toHaveAttribute("href", "/companies/ZZTOOL");
      expect(await faults(page, phone)).toBe("");
      await look(page, "add-there", width, { scan: phone ? BOTH : [] });
      await press("ZZNEW");
      await expect(said).toHaveText("Adding a company is not set up on this site.");
      expect((await put({})).additions, "nothing was stored").not.toContain("ZZNEW");

      // accepted: the wish stands in the list at once, and the answer comes without a touch
      let sent: unknown;
      await page.route("**/api/companies/add", async (route) => {
        sent = route.request().postDataJSON();
        await put({ wish: "ZZNEW" });
        await route.fulfill({ status: 202, json: { started: true } });
      });
      await press("zznew");
      const wish = rows.filter({ hasText: "ZZNEW" });
      await expect(wish).toContainText("Waiting to be read");
      await expect(said).toContainText("ZZNEW waits to be read.");
      await expect(box).toHaveValue("");
      expect(sent).toEqual({ ticker: "ZZNEW" });
      expect(await faults(page, phone)).toBe("");
      await look(page, "add-waits", width, { scan: phone ? BOTH : [] });
      await put({ reading: { outcome: "unknown ticker", detail: "The SEC's list has no company with this ticker." } });
      await expect(said).toHaveText("The SEC’s list has no company with the ticker ZZNEW. Nothing was added.", { timeout: 20_000 });
      await expect(wish).toContainText("Unknown ticker");
      await look(page, "add-unknown", width, { scan: phone ? BOTH : [] });
      await page.unroute("**/api/companies/add");

      // the other answers of the job, each on a page opened again
      const bank = { id: "00000000-0000-4000-8000-0000000009a1", cik: "990009", name: "Invented Lending Company", ticker: "ZZLEND", year_end_month: 12, kind: "financial", financial_kind: "other", accounting_rules: "us_gaap", industry_code: "6141", latest_filed: null };
      const answers: [string, object, string][] = [
        ["late", { wish: "ZZLATE", minutes: 16 }, "No answer about ZZLATE came within 15 minutes"],
        ["failed", { wish: "ZZFAIL", reading: { outcome: "failed", detail: "The SEC has no figures in structured form for this company." } }, "ZZFAIL could not be read. The list says why"],
        ["bank", { wish: "ZZLEND", company: bank, reading: { outcome: "stored", company_id: bank.id } }, "ZZLEND is on the list with its name only. Banks and other financial companies come later"],
      ];
      for (const [name, rowsPut, text] of answers) {
        await fetch(`${FAKE_URL}/__fake/reset?quiet=1`, { method: "POST" });
        await put(rowsPut);
        await page.reload();
        await expect(said).toContainText(text);
        await look(page, `add-${name}`, width);
      }

      // the server's two limits, through the real route
      await press("ZZTWO");
      await expect(said).toHaveText("A company was asked for less than two minutes ago. Add the next one in a moment.");
      await look(page, "add-twice", width);
      for (let i = 0; i < 20; i++) await put({ reading: { addition_id: null, outcome: "stored", company_id: `00000000-0000-4000-8000-0000000008${10 + i}` } }); // as if added by hand
      await press("ZZMORE");
      await expect(said).toHaveText("20 new companies a day is the limit, those for a comparison and those added by hand included. Add the next one after midnight in Tbilisi.");
      await look(page, "add-limit", width);
    });
  });
}

// the owner's orders of 2026-12-30: the list as an overview, on five invented companies
for (const [width, height, phone] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`overview, ${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1 });
    test.afterEach(() => fetch(`${FAKE_URL}/__fake/reset?quiet=1`, { method: "POST" }));

    test(`the overview at ${width} px: the same facts, sorted, filtered, Back, and four marked for Compare`, async ({ page }) => {
      test.setTimeout(120_000);
      await fetch(`${FAKE_URL}/__fake/compare`, { method: "POST" });
      const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
      await put({ closes: [["ZZTOOL", ago(2), 120.5], ["ZZTOOL", ago(1), 122.31], ["ZZFORG", ago(2), 48.2], ["ZZFORG", ago(1), 47.1]] } as object);
      await logIn(page);
      await page.goto("/companies");
      const rows = page.locator("[data-company]");
      const names = () => rows.evaluateAll((all) => all.map((row) => (row as HTMLElement).dataset.company));
      await expect(rows).toHaveCount(5);
      const tool = page.locator('[data-company="ZZTOOL"]');
      for (const fact of ["Industrials and aerospace", "United States", "$122.31", "+1.50%", "+11.5%", "Nov 5, 2026"]) await expect(tool).toContainText(fact.replace("+11.5", "11.5"));
      await expect(page.locator('[data-company="ZZBANK"] [data-column="margin"]')).toContainText("does not fit");
      await expect(tool.getByTestId("revenue-line")).toBeVisible();
      expect(await faults(page, phone)).toBe("");
      await look(page, "overview", width, { scan: BOTH });

      const first = await names();
      if (phone) await page.getByRole("combobox", { name: "Sort by" }).selectOption("growth");
      else await page.getByRole("columnheader", { name: "Revenue growth" }).getByRole("button").click();
      await expect(page).toHaveURL(/\/companies\?sort=growth$/);
      await expect.poll(async () => (await names()).at(-1), "what is missing stands last").toBe("ZZBANK");
      expect(await names()).not.toEqual(first);
      await page.getByRole("combobox", { name: "Country" }).selectOption({ label: "Ireland" });
      await expect(rows).toHaveCount(1);
      await expect(page).toHaveURL(/sort=growth&country=IE$/);
      await page.reload();
      await expect(rows, "the address holds the choice").toHaveCount(1);
      await page.goBack();
      await expect(rows).toHaveCount(5);
      await page.goBack();
      await expect(page).toHaveURL(/\/companies$/);
      await expect.poll(names).toEqual(first);

      await page.locator('[data-company="ZZBANK"] [data-column="margin"]').getByRole("button").click();
      await expect(page.getByTestId("explain")).toContainText("Does not fit this kind of company");
      await page.keyboard.press("Escape");
      const boxes = rows.getByRole("checkbox");
      for (let i = 0; i < 4; i++) await boxes.nth(i).press("Space");
      await boxes.nth(4).click();
      await expect(boxes.nth(4)).not.toBeChecked();
      await expect(page.getByTestId("companies-marked")).toContainText("at most");
      await look(page, "overview-marked", width, { whole: false });
      await page.getByRole("link", { name: "Compare 4" }).click();
      await expect(page).toHaveURL(new RegExp(`/companies/compare\\?companies=${first.slice(0, 4).join(",")}$`));
    });
  });
}

for (const [width, height, phone] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`search, ${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1 });
    test.afterEach(() => fetch(`${FAKE_URL}/__fake/reset?quiet=1`, { method: "POST" }));

    test(`search a company at ${width} px: the suggestions, and one that is on the site opens`, async ({ page }) => {
      test.setTimeout(60_000);
      await logIn(page);
      const cik = ((await (await fetch(`${FAKE_URL}/__fake/companies`, { method: "POST", body: "{}" })).json()) as { tool: string }).tool;
      await put({ listings: [
        ["ZZTOOL", "INVENTED TOOLS COMPANY", "NYSE", cik], ["ZZTOOLP", "INVENTED TOOLS COMPANY", "NYSE", cik],
        ["ZZMICRO", "INVENTED MICRO DEVICES AND VERY LONG NAMES INTERNATIONAL HOLDINGS CORP /DE/", "Nasdaq", "990501"], ["ZZOTC", "INVENTED OVER THE COUNTER INC", null, "990502"],
      ], records: { 990501: { registered_country: "JP", business_country: "JP", kind: "ordinary", annual_form: "20-F", structured: true } } });
      await page.goto("/companies");
      const box = page.getByRole("combobox", { name: "Ticker or company" });
      await expect(page.getByRole("button", { name: "Add", exact: true })).toBeEnabled();
      await box.fill("invented");
      const found = page.getByTestId("ticker-suggestions").getByRole("option"); // the filters of the list have options too
      await expect(found).toHaveCount(4);
      await expect(found.nth(0)).toContainText("On the site");
      await expect(found.nth(1), "the other share class of it").toContainText("On the site");
      await expect(found.nth(2)).not.toContainText("On the site");
      await expect(found.nth(2)).toContainText("Japan, main country to be confirmed · Ordinary company (proposed) · structured figures exist");
      for (let i = 0; i < 4; i++) await expect(found.nth(i).locator("[data-logo]")).toBeVisible();
      expect((await found.nth(0).boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect(await sideways(page)).toBe(0);
      await look(page, "search", width, { scan: BOTH, whole: false });
      await box.press("ArrowDown");
      await box.press("Enter");
      await page.waitForURL((u) => u.pathname === PAGE);
    });
  });
}

for (const [width, height, phone] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`what a company is, ${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1 });
    test.afterEach(() => fetch(`${FAKE_URL}/__fake/reset?quiet=1`, { method: "POST" }));

    test(`what a company is at ${width} px: he confirms the main country and corrects the kind (SPEC-0028 AC-2806)`, async ({ page }) => {
      test.setTimeout(60_000);
      await logIn(page);
      await put({ traits: [
        ["ZZTOOL", "group", "us", "set", "Its newest report is a 10-K or 10-Q under US accounting rules."],
        ["ZZTOOL", "registered_country", "US", "set", "The state of incorporation in the SEC’s record."],
        ["ZZTOOL", "main_country", "US", "stands in", "The registered country: no assets by country were read."],
        ["ZZTOOL", "sector", "Metalworking Machinery & Equipment", "set", "The SEC’s words for its industry code 3540."],
        ["ZZTOOL", "currency", "USD", "set", "The currency of its balance sheet of 2026-12-31."],
        ["ZZTOOL", "accounting_rules", "us_gaap", "set", "Its balance sheet of 2026-12-31 stands under the names of US accounting rules."],
        ["ZZTOOL", "kind", "bank", "proposed", "Its code is a bank’s, but its accounts are an ordinary company’s."],
      ] });
      await page.goto(PAGE);
      const block = page.getByTestId("what-it-is");
      await block.locator("summary").click();
      await expect(block.locator("[data-trait]")).toHaveCount(7);
      await expect(block.getByTestId("trait-mark")).toHaveCount(2);
      const confirm = block.getByRole("button", { name: "Confirm Main country: United States" });
      await expect(confirm).toBeEnabled();
      for (const button of await block.getByRole("button").all()) if (phone) expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await look(page, "what-it-is", width, { scan: BOTH });
      await confirm.click();
      await expect(block.locator('[data-trait="main_country"]')).toContainText("Confirmed by you.");
      await block.getByRole("button", { name: "Correct Kind" }).click();
      if (phone) expect((await block.getByRole("combobox").boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      await block.getByRole("combobox").selectOption("ordinary");
      await block.getByRole("button", { name: "Save" }).click();
      await expect(block.locator('[data-trait="kind"]')).toContainText("Confirmed by you.");
      await expect(block.getByTestId("trait-mark")).toHaveCount(0);
    });

    test(`a company from abroad at ${width} px: its currency, what one security stands for, and the report that could not be read (SPEC-0028 AC-2831, AC-2861)`, async ({ page }) => {
      test.setTimeout(60_000);
      await logIn(page);
      const report = {
        report_form: "20-F", report_filed: "2026-06-10", report_end: "2026-03-31", figures_read: false, figures_why: "the report names no data file", depositary: true, shares_in_one: 8, line: "1 ADS = 8 shares",
        quote: "American Depositary Shares, each representing eight Ordinary Shares", place: "the cover of the annual report", shares: 1170000000, shares_day: "2026-03-31", shares_notes: [],
      };
      await put({ foreign: { ticker: "ZZTOOL", currency: "JPY", report, note: "at 0.0064 US dollars for 1 JPY, the stored rate of 2026-12-24" }, traits: [["ZZTOOL", "group", "other", "set", "It reports to the SEC on form 20-F."], ["ZZTOOL", "currency", "JPY", "set", "The currency of its balance sheet."]] });
      await page.goto(PAGE);
      await expect(page.getByTestId("year-unread")).toHaveText(/The annual report for the year to March 2026 was filed on June 10, 2026; its figures could not be read: the report names no data file\./);
      const facts = page.getByTestId("foreign-facts");
      for (const said of ["1 ADS = 8 shares", "1,170,000,000 as of Mar 31, 2026", "Japanese Yen (JPY)"]) await expect(facts).toContainText(said);
      await expect(page.getByTestId("tiles")).toContainText("JPY ");
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      await look(page, "from-abroad", width, { scan: BOTH });
      await page.goto("/companies");
      await expect(page.locator('[data-company="ZZTOOL"] [data-column="revenue"]')).toContainText("JPY ");
      expect(await sideways(page)).toBeLessThanOrEqual(0);
    });
  });
}

test("a viewer sees no box, and the route that adds is not there for him", async ({ page }) => {
  await logIn(page);
  await be("viewer");
  for (const method of ["POST", "GET", "DELETE"]) {
    const answer = await page.context().request.fetch("/api/companies/add", { method, data: method === "POST" ? { ticker: "ZZNEW" } : undefined });
    expect([answer.status(), await answer.json()], method).toEqual([404, { error: "Not found." }]);
  }
  const search = await page.context().request.get("/api/companies/search?q=invented");
  expect([search.status(), await search.json()]).toEqual([404, { error: "Not found." }]);
  expect((await put({})).additions).not.toContain("ZZNEW");
  expect(await (await page.context().request.get("/companies")).text()).not.toContain("add-company");
});

for (const [width, height, phone] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`one-off gains, ${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1 });
    test.afterEach(() => fetch(`${FAKE_URL}/__fake/reset?quiet=1`, { method: "POST" }));

    test(`one-off gains at ${width} px: the sentence of the chosen period near the large figures, and again behind a figure that rests on it`, async ({ page }) => {
      await fetch(`${FAKE_URL}/__fake/one-off-gains`, { method: "POST" });
      await logIn(page);
      await page.goto(PAGE);
      await expect(page.getByTestId("not-the-business"), "one box").toHaveCount(1);
      const said = page.getByTestId("not-the-business-period");
      await expect(said, "Annual names the fiscal year alone").toHaveCount(1);
      await expect(said.nth(0)).toContainText("In fiscal 2026, a gain of $860 million on things the company sold is not income of the business itself.");
      await expect(said.nth(0)).toBeVisible(); // the page comes in parts: its text is there before it is shown
      expect((await said.nth(0).boundingBox())!.y, "right under the large figures").toBeGreaterThan((await page.getByTestId("tiles").boundingBox())!.y);
      expect((await said.nth(0).boundingBox())!.y).toBeLessThan((await page.getByTestId("summary").boundingBox())!.y);
      expect(await faults(page, phone)).toBe("");
      await look(page, "one-off-gains", width, { scan: phone ? BOTH : [], whole: false });
      await part(page, "not-the-business", "one-off-gains-box", width);
      await page.getByTestId("tile").nth(1).click();
      await expect(page.getByTestId("formula-notes")).toContainText("Operating income of fiscal 2026 may include a gain of $860 million on things the company sold: this figure rests on it.");
      await look(page, "one-off-gains-words", width, { whole: false });
      await page.goto(`${PAGE}?period=twelve`);
      await expect(said).toHaveCount(1);
      await expect(said).toContainText("In the twelve months to Sep 30, 2026, $1.45 billion of income did not come from the business itself");
    });
  });
}

/** PLAN-0017, segments: numbers of the table that wrap, or that would not fit if the letters were 10 px wider, as GitHub's are. */
const tight = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll('table[aria-label="Segments"] td')].filter((td) => td.checkVisibility()).flatMap((td) => {
    const room = td.getBoundingClientRect().width - parseFloat(getComputedStyle(td).paddingLeft);
    return [...td.querySelectorAll("[data-value] > span, [data-under-figure], [data-reason] > [aria-hidden]")].filter((el) => {
      const text = document.createRange();
      text.selectNodeContents(el);
      return text.getClientRects().length > 1 || text.getBoundingClientRect().width + 10 > room;
    }).map((el) => `${el.textContent} in ${Math.round(room)} px`);
  }));

for (const [width, height, phone] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`segments, ${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1 });
    test.afterEach(() => fetch(`${FAKE_URL}/__fake/reset?quiet=1`, { method: "POST" }));

    test(`segments at ${width} px: three with a row outside that opens, another profit line, and a company without any`, async ({ page }) => {
      test.setTimeout(90_000);
      await fetch(`${FAKE_URL}/__fake/compare`, { method: "POST" });
      await logIn(page);
      await page.goto("/companies/ZZFORG");
      const table = page.getByRole("table", { name: "Segments" });
      const open = page.getByTestId("explain");
      await expect(table.getByTestId("segment")).toHaveCount(3);
      await expect(page.getByTestId("segments-note")).toHaveText("Figures by segment could be read from 2023 on.");
      await expect(table.getByTestId("outside-part")).toHaveCount(0);
      await part(page, "segments", "segments", width);
      const outside = table.getByRole("button", { name: "Not in a segment", exact: true });
      await (phone ? outside.tap() : outside.click());
      await expect(table.getByTestId("outside-part")).toHaveText([/^Corporate0\.12bn/, /^Sales between segments−0\.49bn/]);
      expect(await faults(page, phone)).toBe("");
      expect(await tight(page)).toEqual([]);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      for (const theme of BOTH) {
        await dress(page, theme);
        const axe = await new AxeBuilder({ page }).include('[data-testid="segments"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
        expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), theme).toEqual([]);
      }
      await part(page, "segments", "segments-open", width);
      // the five years, the share's working and the report stand behind a tap
      await table.locator('[data-row="Rings"] [data-figure]').first().click();
      await expect(open.getByTestId("explain-period")).toHaveCount(4);
      await expect(open.getByTestId("explain-period").first()).toContainText("33.0% of the company’s revenue of $30.72 billion. This page divides the two stored figures.");
      await expect(open.getByRole("link").first()).toHaveAttribute("href", /^https:\/\/www\.sec\.gov\//);
      await page.keyboard.press("Escape");
      if (phone) {
        await page.setViewportSize({ width: 320, height: 700 });
        expect(await sideways(page), "320 px").toBeLessThanOrEqual(0);
        await page.setViewportSize({ width, height });
      }

      await page.goto("/companies/ZZMILL");
      await expect(table.getByRole("columnheader")).toHaveText([/^Segment$/, /^Revenue/, /^Growth/, /^Gross profit$/]);
      await expect(page.getByTestId("segments")).not.toContainText(/operating income/i);
      expect(await faults(page, phone)).toBe("");
      expect(await tight(page)).toEqual([]);
      await part(page, "segments", "segments-gross-profit", width);

      await page.goto("/companies/ZZLOSS");
      await expect(page.getByTestId("no-segments")).toHaveText("The company as a whole: segments not available in structured data.");
      await expect(table).toHaveCount(0);
    });
  });
}
