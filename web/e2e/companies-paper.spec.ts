// The company's page and Compare as PDF (the owner's order of 2026-12-31, D-768): one clear button, a file with its own name, and a sheet on
// which nothing is cut: the valuation's values stand as plain numbers, without what moves them. INVENTED companies, no outside address.
import { expect, test, type Page } from "@playwright/test";
import { FAKE_URL } from "./fake-supabase";
import { logIn } from "./session";
import { sampleAnswer } from "./valuation-sample";

/** The width of an A4 sheet between the margins of globals.css, in CSS pixels. */
const SHEET = 718;

test.beforeEach(async ({ page }) => {
  await fetch(`${FAKE_URL}/__fake/today?role=owner&quiet=1`, { method: "POST" });
  await fetch(`${FAKE_URL}/__fake/compare`, { method: "POST" });
  await page.route("**/_next/image?*", (route) => route.abort());
  await page.route("**/api/companies/valuation", (route) => route.fulfill({ json: sampleAnswer(new URL(page.url()).pathname.split("/").pop()!, {}) }));
  await logIn(page);
});
test.afterAll(async () => {
  await fetch(`${FAKE_URL}/__fake/reset`, { method: "POST" });
});

/** Presses the button; the title the page has while the window is open names the file. */
async function nameOfFile(page: Page): Promise<string | undefined> {
  await page.evaluate(() => { window.print = () => { document.documentElement.dataset.file = document.title; }; });
  const title = await page.title();
  await page.getByRole("button", { name: "Save as PDF" }).click();
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  expect(await page.title()).toBe(title);
  return page.evaluate(() => document.documentElement.dataset.file);
}

/** What the sheet cuts: wider than the sheet, or a box that hides the rest of its content. */
async function cut(page: Page): Promise<string[]> {
  await page.setViewportSize({ width: SHEET, height: 1000 });
  await page.emulateMedia({ media: "print" });
  return page.evaluate((sheet) => {
    const found: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("main *")) {
      if (!el.checkVisibility() || el.closest(".sr-only, svg")) continue;
      const box = el.getBoundingClientRect();
      const name = `${el.tagName} ${el.dataset.testid ?? ""} ${(el.textContent ?? "").trim().slice(0, 40)}`;
      if (box.width > 1 && box.right > sheet + 0.5) found.push(`over the edge: ${name}`);
      if (/auto|scroll|hidden/.test(getComputedStyle(el).overflowX) && el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 1) found.push(`hidden rest: ${name}`);
    }
    return [...new Set(found)];
  }, SHEET);
}

/** Every value and every name of a measure that stands on the page, as it is read; a typed number too. */
const values = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("main :is([data-tile], [data-figure], [data-explain], [data-value], [data-difference], td, th, [data-testid=valuation-warning], [data-testid=peers-list] li p, input[type=text])")]
      .filter((el) => el.checkVisibility() && !el.closest("form:not([data-typed]), dialog, [role=search]"))
      .map((el) => (el instanceof HTMLInputElement ? el.value : (el.textContent ?? "").trim()))
      .filter(Boolean));

/** What still asks to be pressed: a button that is no figure, no measure and no row's name, or a link that looks like a button. */
const presses = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("main :is(button, select, summary, input, a.rounded-ctl)")]
      .filter((el) => el.checkVisibility() && !el.matches("[data-figure], [data-explain], th button, form[data-typed] input, label input:checked") && !el.closest(".sr-only"))
      .map((el) => `${el.tagName} ${el.getAttribute("aria-label") ?? el.textContent}`));

/** On paper: every value of the screen, nothing cut, nothing to press. */
async function whole(page: Page) {
  const screen = await values(page);
  expect(screen.length).toBeGreaterThan(5);
  expect(await cut(page)).toEqual([]);
  const paper = await values(page);
  // a name without a number may stand elsewhere: on a phone the names of a chart's lines are a row of buttons, on the sheet they end the lines
  const text = await page.locator("main").innerText();
  expect(screen.filter((one) => !paper.includes(one) && (/\d/.test(one) || !text.includes(one))), "lost on paper").toEqual([]);
  expect(await presses(page), "only to be pressed").toEqual([]);
}

test("the company's page: the button, the file's name, and a sheet with every value and nothing to press", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/companies/ZZFORG");
  const valuation = page.getByTestId("valuation");
  await expect(valuation).toHaveAttribute("data-phase", "ready");
  expect(await nameOfFile(page)).toBe((await page.locator("main h1").innerText()).trim());
  await valuation.getByTestId("valuation-assumptions").click();
  await whole(page);
  await expect(page.locator("main")).toContainText("Source: the reports the company files with the SEC");
  for (const gone of [page.getByRole("button", { name: "Save as PDF" }), valuation.getByRole("slider").first(), valuation.getByRole("button").first(), page.getByRole("navigation").first()]) await expect(gone).toBeHidden();
  const growth = valuation.locator("[data-slider=growth]").getByRole("textbox");
  await expect(growth, "the number a value rests on stays").toBeVisible();
  await expect(valuation.locator("[data-case=base] [data-value]")).toBeVisible();
  await expect(valuation.getByTestId("valuation-sensitivity")).toBeVisible();
  if (!process.env.CI) await page.pdf({ path: "test-results/paper-company.pdf", preferCSSPageSize: true });
});

test("Compare: the file is named by its companies, and four of them fit the sheet", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/companies/compare?companies=ZZTOOL,ZZFORG,ZZMILL,ZZLOSS");
  expect(await nameOfFile(page)).toBe("Compare — ZZTOOL, ZZFORG, ZZMILL, ZZLOSS");
  await whole(page);
  await expect(page.getByRole("searchbox")).toHaveCount(0);
  if (!process.env.CI) await page.pdf({ path: "test-results/paper-compare.pdf", preferCSSPageSize: true });
});

test("Compare with two companies: the field to choose a third and its hint stay off the sheet", async ({ page }) => {
  await page.goto("/companies/compare?companies=ZZTOOL,ZZFORG");
  const hint = page.getByText("Two to four companies");
  await expect(hint).toBeVisible();
  await whole(page);
  await expect(hint).toBeHidden();
});

test("a valuation with many warnings prints every one, also when \"more\" was not pressed", async ({ page }) => {
  await page.goto("/companies/ZZMILL");
  await expect(page.getByTestId("valuation")).toHaveAttribute("data-phase", "ready");
  const behind = page.getByTestId("valuation-warning-behind");
  expect(await behind.count()).toBeGreaterThan(2);
  await expect(behind.first()).toBeHidden();
  await whole(page);
  for (const line of await behind.all()) await expect(line).toBeVisible();
});

test("peers as a list, one of them not confirmed: the names and reasons stay, \"Remove\" and \"Confirm all\" do not", async ({ page }) => {
  await fetch(`${FAKE_URL}/__fake/peers?n=6&proposed=1`, { method: "POST" });
  await page.goto("/companies/ZZTOOL");
  await expect(page.getByTestId("peers-list")).toBeVisible();
  await expect(page.getByTestId("peers-list").getByRole("button").first()).toBeVisible();
  await whole(page);
  await expect(page.getByTestId("peers-list").getByRole("listitem").first()).toBeVisible();
});
