// The whole valuation as PDF (SPEC-0028 REQ-2852, AC-2847): one document with every view that has figures in the order of the tabs, nothing to
// press, nothing cut at the edge of an A4 sheet, the same from a phone and a computer, and no request of its own. INVENTED company, the
// answers of tests/fixtures; no real database, no outside address.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { forPage } from "../lib/companies/valuation-service";
import { FAKE_URL } from "./fake-supabase";
import { logIn } from "./session";

const read = (name: string) => (JSON.parse(readFileSync(path.resolve(__dirname, `../tests/fixtures/${name}.json`), "utf8")) as { whole: object }).whole;
const TYPED = read("valuation-lab-sample"); // growth of Base typed as 12%; no multiples
const FULL = read("valuation-lab-bars-sample"); // every bar drawn
/** The width between the margins of the sheet (globals.css, "@page valuation"), in CSS pixels. */
const SHEET = 680;

let asked = 0;
async function open(page: Page, whole: object, search: string, width: number, choose?: (form: Locator) => Promise<void>) {
  asked = 0;
  await page.setViewportSize({ width, height: 900 });
  await page.route("**/api/companies/valuation", (route) => {
    asked += 1;
    return route.fulfill({ json: forPage(whole) });
  });
  await page.goto(`/companies/ZZFORG/valuation${search}`);
  await expect(page.getByTestId("lab-start")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save as PDF" }), "nothing to print before a valuation stands").toHaveCount(0);
  await choose?.(page.getByTestId("lab-generate"));
  await page.getByTestId("lab-start").click();
  await expect(page.getByTestId("lab")).toHaveAttribute("data-phase", "ready");
}
const paper = (page: Page) => page.locator("[data-lab-paper]");

/** Presses the button by the keyboard, as the browser does it: "beforeprint" comes before the window. Gives the file's name. */
async function save(page: Page): Promise<string | undefined> {
  await page.evaluate(() => {
    window.print = () => {
      document.documentElement.dataset.file = document.title;
      window.dispatchEvent(new Event("beforeprint"));
      window.dispatchEvent(new Event("afterprint"));
    };
  });
  await page.getByRole("button", { name: "Save as PDF" }).focus();
  await page.keyboard.press("Enter");
  await expect(paper(page)).toHaveCount(1);
  await expect(paper(page), "it stands on paper alone").toBeHidden();
  return page.evaluate(() => document.documentElement.dataset.file);
}

/** The page as the sheet has it. */
async function onSheet(page: Page) {
  await page.setViewportSize({ width: SHEET, height: 1000 });
  await page.emulateMedia({ media: "print" });
}

/** What is wrong on the sheet: over its edge, hidden in a box, smaller than 7.5 points, one text on another, or there to be pressed. */
const faults = (page: Page) =>
  page.evaluate((sheet) => {
    const found: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("body *")) {
      if (!el.checkVisibility()) continue;
      const box = el.getBoundingClientRect();
      const name = `${el.tagName} ${el.closest("[data-paper-view]")?.getAttribute("data-paper-view") ?? ""} ${(el.textContent ?? "").trim().slice(0, 40)}`;
      if (box.width > 1 && (box.right > sheet + 0.5 || box.left < -0.5)) found.push(`over the edge: ${name} ${Math.round(box.right)}`);
      if (/auto|scroll|hidden/.test(getComputedStyle(el).overflowX) && el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 1) found.push(`hidden rest: ${name}`);
      if ([...el.childNodes].some((one) => one.nodeType === 3 && one.textContent!.trim()) && parseFloat(getComputedStyle(el).fontSize) < 9.99) found.push(`small: ${name}`);
      if (el.matches("button, input, select, summary, dialog, nav, [role=tab], [role=tablist], [role=slider], [role=radio], a.rounded-ctl")) found.push(`to be pressed: ${name}`);
    }
    for (const row of document.querySelectorAll<HTMLElement>("[data-lab-paper] tr")) {
      const cells = [...row.children].map((one) => {
        const range = document.createRange();
        range.selectNodeContents(one);
        return range.getBoundingClientRect();
      });
      cells.forEach((one, i) => i && one.width && cells[i - 1].width && one.left < cells[i - 1].right + 3 && found.push(`one over the other: ${row.textContent!.slice(0, 60)}`));
    }
    return [...new Set(found)];
  }, SHEET);

test.beforeEach(async ({ page }) => {
  await fetch(`${FAKE_URL}/__fake/today?role=owner&quiet=1`, { method: "POST" });
  await fetch(`${FAKE_URL}/__fake/compare`, { method: "POST" });
  await page.route("**/_next/image?*", (route) => route.abort());
  await logIn(page);
});
test.afterAll(async () => {
  await fetch(`${FAKE_URL}/__fake/reset`, { method: "POST" });
});

test("a computer and a phone give the same document: the strip, every view with figures, every assumption, and nothing to press", async ({ page }) => {
  test.setTimeout(120_000);
  const texts: string[] = [];
  for (const width of [1440, 375]) {
    await page.emulateMedia({ media: "screen" });
    await open(page, TYPED, "?growth_base=12", width);
    const heading = (await page.locator("main h1").first().innerText()).trim();
    expect(await save(page), "the file's name").toBe(heading);
    await onSheet(page);
    const its = paper(page);
    await expect(its.locator("[data-strip=value]")).toContainText("$189.62");
    await expect(its.locator("[data-strip=price]")).toContainText("$195.20");
    await expect(its.locator("[data-strip=price]")).toContainText("Feb 27, 2026");
    await expect(its.locator("[data-strip=terminal]")).toContainText("59.3% of the value");
    expect(await its.locator("[data-strip]").evaluateAll((all) => all.filter((one) => one.checkVisibility()).map((one) => (one as HTMLElement).dataset.strip)), "each figure of the strip once").toEqual(["value", "price", "difference", "wacc", "growth_forever", "implied", "terminal"]);
    await expect(its.getByRole("heading", { name: "Return on capital against WACC" })).toHaveCount(1);
    // REQ-2735, AC-2737: the PDF says once what the range from Bear to Bull is worth
    await expect(its.getByTestId("valuation-range")).toHaveText(/in most cases/);
    // REQ-2736, AC-2738: the line "two in three" under the three cases; REQ-2737: the sentence under the growth of 12% of this case
    await expect(its.getByTestId("valuation-two-in-three")).toHaveText(/two in three had a margin between 8% and 21% five years later\. .*Each holds alone, not for both together/);
    // a start of 12% gives 6.5% a year on average over five years, inside the range, so the paper has no such sentence (with one: tests/companies-valuation-two-in-three.test.tsx)
    await expect(its.getByTestId("valuation-outside")).toHaveCount(0);
    // the views in the order of the tabs; no multiple has figures here, and Monte Carlo was not run
    expect(await its.locator("[data-paper-title]").allInnerTexts()).toEqual(["Summary", "Forecast", "WACC", "DCF", "Scenarios", "Sensitivity", "Money flow", "Assumptions of Base, with their sources", "About this document"]);
    await expect(its.getByTestId("lab-left-out").getByRole("listitem")).toHaveText([/^Multiples: /, /^Monte Carlo: /]);
    await expect(its.getByTestId("lab-paper-assumptions").locator("[data-assumption=growth]")).toContainText("changed by me");
    await expect(its.getByTestId("lab-paper-about")).toContainText("Version of the rules and the calculation");
    await expect(page.getByTestId("lab"), "the page itself is not on the sheet").toBeHidden();
    expect(await faults(page)).toEqual([]);
    texts.push(await its.innerText());
    expect(asked, "printing asks for nothing").toBe(1);
  }
  expect(texts[1]).toBe(texts[0]);
});

/** The bars of a football field: which ones, and which of them have a shape or a mark. */
const barsOf = (field: Locator) => field.locator("[data-bar]").evaluateAll((all) => all.map((one) => `${(one as HTMLElement).dataset.bar} ${one.querySelector("[data-shape], [data-point]") ? "drawn" : "grey"}`));

for (const peers of [true, false]) {
  test(`every bar drawn, "Peer multiples" ${peers ? "chosen" : "not chosen"}: Multiples has the bars of its tab, each with its working, and nothing is cut`, async ({ page }) => {
    test.setTimeout(120_000);
    // the owner's own choice of peers: without it the method cannot be chosen at all
    await page.goto("/companies/ZZFORG");
    const block = page.getByTestId("peers");
    await block.getByRole("button", { name: /the peers$/ }).click();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(block.getByTestId("peers-which")).toContainText("Your choice.");
    await open(page, FULL, "", 1440, (form) => form.getByRole("checkbox", { name: "Peer multiples" }).setChecked(peers));
    await page.getByRole("tab", { name: "Multiples" }).click();
    const tab = await barsOf(page.getByTestId("lab-multiples").getByTestId("lab-field"));
    expect(tab.filter((one) => /^peers_.* drawn$/.test(one)), "the tab shows the peers' bars").toHaveLength(4);
    await page.getByRole("tab", { name: "Scenarios" }).click();
    const all = await barsOf(page.getByTestId("lab-field"));
    expect(all.some((one) => /^peers_.* drawn$/.test(one)), "the football field shows them only when chosen").toBe(peers);
    await save(page);
    await onSheet(page);
    const views = await paper(page).locator("[data-paper-view]").evaluateAll((all) => all.map((one) => (one as HTMLElement).dataset.paperView));
    expect(views).toEqual(["summary", "forecast", "wacc", "dcf", "scenarios", "sensitivity", "multiples", "money-flow"]);
    expect(await barsOf(paper(page).locator("[data-paper-view=multiples]")), "the paper has the bars of the tab").toEqual(tab);
    expect(await barsOf(paper(page).locator("[data-paper-view=scenarios]"))).toEqual(all);
    await expect(paper(page).locator("[data-paper-view=multiples] [data-testid=lab-bar-working]")).toHaveCount(tab.filter((one) => one.endsWith(" drawn")).length);
    expect(await faults(page)).toEqual([]);
  });
}

test.describe("a reader in Tbilisi at one in the morning", () => {
  test.use({ timezoneId: "Asia/Tbilisi" });
  test("the document has the reader's own day, not the day before", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-12-31T21:00:00Z"));
    await open(page, TYPED, "?growth_base=12", 1440);
    await expect(page.getByTestId("lab-chosen")).toContainText("Made on Jan 1, 2027");
    await save(page);
    await expect(paper(page).locator("header")).toContainText("made on Jan 1, 2027");
    await expect(paper(page).getByTestId("lab-paper-about")).toContainText("Made on Jan 1, 2027");
  });
});

/** Growth for ever of Base, one step up by the keyboard. */
async function change(page: Page) {
  await page.getByTestId("lab-rail").locator("[data-slider=growth_forever]").getByRole("slider").focus();
  await page.keyboard.press("ArrowRight");
}
const value = (page: Page) => page.getByTestId("lab-strip").locator("[data-strip=value] dd").first().innerText();

test("while a change is calculated there is no document with the old figures; after it the document has the new ones", async ({ page }) => {
  await open(page, TYPED, "?growth_base=12", 1440);
  await save(page);
  const before = await value(page);
  let give = () => {};
  const held = new Promise<void>((done) => { give = done; });
  await page.route("**/api/companies/valuation", async (route) => {
    await held;
    await route.fulfill({ json: forPage(FULL) });
  });
  await change(page);
  await expect(page.getByTestId("lab")).toHaveAttribute("data-phase", "asking");
  await expect(paper(page), "the document made before is gone").toHaveCount(0);
  await expect(page.locator("button", { hasText: "Save as PDF" })).toBeHidden();
  await page.evaluate(() => window.dispatchEvent(new Event("beforeprint"))); // the browser's own keys
  await expect(paper(page), "and none is made").toHaveCount(0);
  give();
  await expect(page.getByTestId("lab")).toHaveAttribute("data-phase", "ready");
  const after = await value(page);
  expect(after).not.toBe(before);
  await expect(paper(page)).toHaveCount(0);
  await save(page);
  await expect(paper(page).locator("[data-strip=value]")).toContainText(after);
  await expect(paper(page).locator("[data-strip=value]")).not.toContainText(before);
});

test("after a refused change the document has the accepted answer", async ({ page }) => {
  await open(page, TYPED, "?growth_base=12", 1440);
  const before = await value(page);
  const refused = structuredClone(FULL) as { answer: { refusals: object[] } };
  refused.answer.refusals = [{ id: "growth_forever", case: "base", sentence: "Growth for ever is at or above the cost of capital." }];
  await page.route("**/api/companies/valuation", (route) => route.fulfill({ json: forPage(refused) }));
  await change(page);
  await expect(page.getByTestId("lab-rail").getByTestId("valuation-refused").first()).toContainText("at or above the cost of capital");
  await expect(page.getByTestId("lab")).toHaveAttribute("data-phase", "ready");
  await save(page);
  await expect(paper(page).locator("[data-strip=value]")).toContainText(before);
  const used = paper(page).getByTestId("lab-paper-assumptions");
  await expect(used.locator("[data-assumption=growth]")).toContainText("changed by me");
  await expect(used.locator("[data-assumption=growth_forever]")).not.toContainText("changed by me");
  await expect(paper(page).getByTestId("lab-changed")).not.toContainText("Growth for ever");
});

test("the money flow stands on the chosen year; a change takes the document away; the browser's own printing makes it too", async ({ page }) => {
  await open(page, TYPED, "?growth_base=12", 1440);
  await page.getByRole("tab", { name: "Money flow" }).click();
  await page.getByTestId("lab").locator("[data-river-year=y4]").click();
  // the browser's own "Print": no button is pressed, and the event is the browser's
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString("latin1");
  await expect(paper(page).getByTestId("money-flow")).toHaveAttribute("data-year", "y4");
  await expect(paper(page).getByTestId("money-flow")).toHaveAttribute("data-playing", "no");
  await expect(paper(page), "a year was chosen").not.toContainText("to print another");
  const sheets = pdf.match(/\/Type\s*\/Page\b/g)?.length ?? 0;
  expect(sheets, "several sheets, and not one for each table").toBeGreaterThan(4);
  expect(sheets).toBeLessThan(16);
  expect(pdf, "A4 upright").toMatch(/\/MediaBox\s*\[\s*0 0 59[45](\.\d+)? 84[12]/);
  await page.getByTestId("lab-rail").getByRole("radio", { name: "Bear" }).check();
  await expect(paper(page)).toHaveCount(0);
});
