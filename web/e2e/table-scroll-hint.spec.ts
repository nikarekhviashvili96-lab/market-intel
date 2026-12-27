// Design leftovers of 2026-12-27 (D-697; the owner's order of 2026-12-26, "PHONE: no sideways scroll of the page").
// 1. A table that is wider than its card on a phone scrolls inside the card, and while more of it lies to the right a
//    sign stands on the card's right edge (app/components/ScrollHint.tsx); at the end of the scroll the sign is gone
//    and the last column is whole. The page itself never scrolls sideways, and the table's text is the same.
// 2. Holdings at 1440 px: the small note of "Total gain" stands on a line of its own under the value, and the table
//    still fits its card's width.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const DEMO = "00000000-0000-4000-8000-0000000000d1";

/** [name, the page, the table] */
const TABLES: [string, string, string][] = [
  ["stress tests", `/portfolio/analytics?p=${DEMO}&tab=scenarios`, '[data-testid="stress-tests"] table >> nth=0'],
  ["custom shocks", `/portfolio/analytics?p=${DEMO}&tab=scenarios`, '[data-testid="custom-shocks"] table'],
  ["the factsheet's Performance", `/portfolio/analytics/factsheet?p=${DEMO}`, '[data-testid="factsheet-performance"]'],
  ["Watchlist", "/portfolio", '[data-testid="watchlist"]'],
  ["Holdings", `/portfolio/portfolios?p=${DEMO}`, '[data-testid="holdings"]'],
];

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** The box the table scrolls in: its nearest ancestor that scrolls sideways. [what is hidden to the right, its right edge] */
const scrollBox = (table: Locator) =>
  table.evaluate((el) => {
    let box = el.parentElement;
    while (box && !/auto|scroll/.test(getComputedStyle(box).overflowX)) box = box.parentElement;
    if (!box) return null;
    return { hidden: box.scrollWidth - box.clientWidth - box.scrollLeft, right: box.getBoundingClientRect().right };
  });

for (const [name, path, selector] of TABLES) {
  test(`375 px, ${name}: a sign on the right edge while more of the table lies to the right, none at the end`, async ({ page }) => {
    test.setTimeout(120_000);
    await logIn(page);
    await page.goto(path);
    const table = page.locator(selector);
    await expect(table).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("skeleton")).toHaveCount(0, { timeout: 30_000 });
    await table.scrollIntoViewIfNeeded();
    const words = await table.innerText();
    const before = await scrollBox(table);
    expect(before, "the table stands in a box that scrolls sideways").not.toBeNull();
    expect(before!.hidden, "the check itself: at rest part of the table is hidden to the right").toBeGreaterThan(1);
    expect(await sideways(page), "the page itself does not scroll sideways").toBeLessThanOrEqual(0);

    // the sign: on the box's right edge, narrow, never in the way of a tap
    const sign = table.locator("xpath=ancestor::*[@data-scroll-hint][1]").locator('[data-scroll-more="right"]');
    await expect(sign, "the sign that more lies to the right").toBeVisible();
    const signBox = (await sign.boundingBox())!;
    expect(Math.abs(signBox.x + signBox.width - before!.right), "the sign stands on the right edge").toBeLessThanOrEqual(1);
    expect(signBox.width, "narrow: it dims an edge, it does not cover a column").toBeLessThanOrEqual(32);
    expect(await sign.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe("none");
    expect(await sign.getAttribute("aria-hidden")).toBe("true");

    // at the end of the scroll: no sign, and the last column whole inside the box
    await table.evaluate((el) => {
      let box = el.parentElement;
      while (box && !/auto|scroll/.test(getComputedStyle(box).overflowX)) box = box.parentElement;
      box!.scrollLeft = box!.scrollWidth;
    });
    await expect(sign, "no sign at the end of the scroll").toHaveCount(0);
    const after = await scrollBox(table);
    expect(after!.hidden, "the end of the scroll").toBeLessThanOrEqual(1);
    const lastCells = await table.locator("tr > :last-child").evaluateAll((cells) => cells.map((c) => c.getBoundingClientRect().right));
    for (const right of lastCells) expect(right, "the last column ends inside the box").toBeLessThanOrEqual(after!.right + 1);
    expect(await table.innerText(), "nothing the table shows is lost").toBe(words);
    expect(await sideways(page), "the page itself does not scroll sideways").toBeLessThanOrEqual(0);
  });
}

test("1440 px, Holdings: the note of Total gain stands on its own line under the value, and the table fits its card", async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await logIn(page);
  await page.goto(`/portfolio/portfolios?p=${DEMO}`);
  const table = page.getByTestId("holdings");
  await expect(table).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("skeleton")).toHaveCount(0, { timeout: 30_000 });
  const rows = table.locator("tbody tr[data-symbol]");
  expect(await rows.count(), "the check itself: holdings are listed").toBeGreaterThan(0);
  for (const row of await rows.all()) {
    const symbol = await row.getAttribute("data-symbol");
    const value = (await row.getByTestId("holding-total-gain").boundingBox())!;
    const cell = (await row.getByTestId("holding-total-gain").locator("xpath=ancestor::td[1]").boundingBox())!;
    for (const note of await row.locator('[data-testid="holding-return-label"], [data-testid="fx-returns"]').all()) {
      const box = (await note.boundingBox())!;
      expect(box.y, `${symbol}: the note starts under the value`).toBeGreaterThanOrEqual(value.y + value.height - 1);
      expect(box.x, `${symbol}: the note stays in the value's cell`).toBeGreaterThanOrEqual(cell.x - 1);
      expect(box.x + box.width, `${symbol}: the note stays in the value's cell`).toBeLessThanOrEqual(cell.x + cell.width + 1);
    }
  }
  const box = await scrollBox(table);
  expect(box!.hidden, "the ten columns fit the card's width at 1440 px").toBeLessThanOrEqual(1);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await context.close();
});
