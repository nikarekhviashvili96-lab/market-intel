// The cash river in the browser (SPEC-0028 REQ-2849, REQ-2850; AC-2845; D-774 point 3, D-779) on the INVENTED companies of e2e/companies-sample.ts:
// the year, the table behind one press, the wide form at
// 1440 pixels and the upright one at 375, light and dark; and the movement (D-783 C): it builds itself once in view, the current runs while
// it is in view, "Play" and "Pause", nothing that moves on paper or for whoever asked for less motion. The sums are tests/companies-cash-river.test.tsx's. On the builder's own
// machine it also leaves the pictures the owner looks at; GitHub's run has no use for them.
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { forPage } from "../lib/companies/valuation-service";
import { dress } from "./dress";
import { FAKE_URL } from "./fake-supabase";
import { logIn } from "./session";

const SHOTS = process.env.RIVER_SHOTS;
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const card = (page: Page) => page.locator('section[aria-label="Cash river"]');
async function shot(page: Page, box: Locator, name: string) {
  if (!SHOTS || process.env.CI) return;
  // the page's own bars stay on top while it scrolls: not part of the card's picture
  await box.screenshot({ path: path.join(SHOTS, `${name}.png`), animations: "disabled", style: "header, nav, [data-testid=lab-strip], .sticky, .fixed { visibility: hidden !important; }" });
}
/** The end of the building, or of the change to another year: from here on the widths and places are the layout's own. */
const settled = (box: Locator) => expect(box.locator("figure").first()).not.toHaveAttribute("data-motion", /./, { timeout: 8000 });
/** Every text of the picture inside its box and not smaller than the page's smallest text (12 px), and no text on another. */
const faults = (box: Locator) => box.evaluate((root) => {
  const found: string[] = [];
  const frame = root.getBoundingClientRect();
  const texts = [...root.querySelectorAll("svg text, ol li span > span, figcaption, p")].filter((el) => el.checkVisibility());
  const boxes = texts.map((el) => ({ said: el.textContent ?? "", box: el.getBoundingClientRect(), svg: el instanceof SVGElement }));
  for (const { said, box, svg } of boxes) {
    if (box.left < frame.left - 0.5 || box.right > frame.right + 0.5) found.push(`cut: ${said}`);
    if (svg && box.height < 12) found.push(`small: ${said} (${box.height})`);
  }
  for (const el of texts) if (!(el instanceof SVGElement) && parseFloat(getComputedStyle(el).fontSize) < 12) found.push(`small: ${el.textContent}`);
  const drawn = boxes.filter((b) => b.svg);
  for (const a of drawn) for (const b of drawn) if (a !== b && a.box.left < b.box.right - 1 && b.box.left < a.box.right - 1 && a.box.top < b.box.bottom - 1 && b.box.top < a.box.bottom - 1 && a.said < b.said) found.push(`over each other: ${a.said} | ${b.said}`);
  return found;
});

test.beforeEach(({ page }) => page.route("**/_next/image?*", (route) => route.abort()));
// ZZBURN, the invented company whose business used cash in its newest year, is the one the fake adds for the river
test.beforeEach(() => fetch(`${FAKE_URL}/__fake/river`, { method: "POST" }).then(() => undefined));
test.afterEach(() => fetch(`${FAKE_URL}/__fake/reset`, { method: "POST" }).then(() => undefined));

for (const [ticker, name] of [["ZZTOOL", "company"], ["ZZBURN", "loss"]]) {
  test(`${ticker}: the wide form at 1440 px and the upright one at 375 px, light and dark; the year and the table`, async ({ page }) => {
    await logIn(page);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(`/companies/${ticker}`);
    const river = card(page);
    await river.scrollIntoViewIfNeeded();
    // "Where the cash went" stays, and the river stands after it
    await expect(page.locator('section[aria-label="Where the cash went"]')).toBeVisible();
    expect(await page.evaluate(() => Boolean(document.querySelector('section[aria-label="Where the cash went"]')!.compareDocumentPosition(document.querySelector('section[aria-label="Cash river"]')!) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
    const years = river.locator("[data-river-year]");
    const drawn: number[] = [];
    for (let i = 0; i < await years.count(); i++) {
      await years.nth(i).click();
      await expect(years.nth(i)).toHaveAttribute("aria-pressed", "true");
      await settled(river);
      if (await river.getByTestId("river-none").count()) {
        await expect(river.getByTestId("river-none")).toHaveText(/^No river for this year: .+\.$/);
        await expect(river.locator("svg")).toHaveCount(0);
        continue;
      }
      drawn.push(i);
      await expect(river.getByTestId("river-wide")).toBeVisible();
      await expect(river.getByTestId("river-upright")).toBeHidden();
      expect(await faults(river), `${ticker}, year ${i}, wide`).toEqual([]);
      // each flow is as wide on the screen as its amount says: one scale for the whole picture
      const widths = await river.locator("[data-link] path:first-child").evaluateAll((paths) => paths.map((p) => [Number(p.parentElement!.dataset.width), parseFloat(getComputedStyle(p).strokeWidth)]));
      for (const [said, real] of widths) expect(real).toBeCloseTo(said, 2);
    }
    expect(drawn.length, `${ticker}: years with a river`).toBeGreaterThan(0);
    await years.nth(drawn.at(-1)!).click();
    await settled(river);
    for (const theme of ["light", "dark"]) {
      await dress(page, theme);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      await shot(page, river, `river-${name}-computer${theme === "dark" ? "-dark" : ""}`);
    }
    await dress(page, "light");

    // the table: behind one press, the picture's own figures
    const table = river.getByTestId("river-table");
    await expect(table).toBeHidden();
    await river.getByTestId("river-table-button").click();
    await expect(table).toBeVisible();
    await expect(river.getByTestId("river-table-button")).toHaveAttribute("aria-expanded", "true");
    const inPicture = await river.locator("[data-node]").evaluateAll((nodes) => nodes.map((g) => [...g.querySelectorAll("text")].map((t) => t.textContent).join(" ")));
    const cells = await table.locator('table[aria-label="Cash river, every flow of the year"] tbody tr').evaluateAll((rows) => rows.map((tr) => [...tr.children].map((td) => td.textContent ?? "")));
    expect(cells.length).toBe(await river.locator("[data-link]").count());
    for (const [from, to] of cells) for (const name of [from, to]) expect(inPicture.some((text) => text.startsWith(name)), name).toBe(true);
    // a point with one flow in: the flow's amount is the point's
    const ends = cells.filter(([, to]) => cells.filter((row) => row[1] === to).length === 1 && !cells.some((row) => row[0] === to));
    for (const [, to, amount] of ends) expect(inPicture).toContain(`${to} ${amount}`);
    // the second half: every point with its total, as the picture writes it
    expect(await table.locator('table[aria-label="Cash river, every point of the year"] tbody tr').evaluateAll((rows) => rows.map((tr) => [...tr.children].map((td) => td.textContent).join(" "))).then((rows) => rows.sort())).toEqual([...inPicture].sort());
    await expect(table).toContainText("Costs and timing: revenue less operating cash flow: costs, interest and tax, and money not yet received or not yet paid.");
    if (ticker === "ZZBURN") {
      // the business used cash: the negative form, an Other that is not nought, and the missing dividend said beside the picture
      expect(inPicture).toEqual(expect.arrayContaining(["Operating cash flow, below nought 0.31bn", "Paid from other cash 0.31bn", "Costs and timing 5.71bn", "Debt raised 1.50bn", "Other, cash in 0.01bn"]));
      await expect(river.getByTestId("river-note").first()).toContainText("inside \u201cOther\u201d");
      await expect(river.getByTestId("river-caption")).toContainText("Amounts in dollars.");
    }
    await river.getByTestId("river-table-button").click();
    await expect(table).toBeHidden();

    // a phone: the upright form, nothing cut, every control large enough for a finger
    await page.setViewportSize({ width: 375, height: 812 });
    await expect(river.getByTestId("river-upright")).toBeVisible();
    await expect(river.getByTestId("river-wide")).toBeHidden();
    expect(await faults(river), `${ticker}, upright`).toEqual([]);
    expect(await river.locator("button").evaluateAll((buttons) => buttons.filter((b) => b.getBoundingClientRect().height < 43.5 || b.getBoundingClientRect().width < 43.5).map((b) => b.textContent))).toEqual([]);
    expect(await river.locator("ol li").count()).toBe(inPicture.length);
    for (const theme of ["light", "dark"]) {
      await dress(page, theme);
      expect(await sideways(page), `${ticker}, 375, ${theme}`).toBeLessThanOrEqual(0);
      await shot(page, river, `river-${name}-phone${theme === "dark" ? "-dark" : ""}`);
    }
  });
}

const moving = (box: Locator) => box.evaluate((root) => root.getAnimations({ subtree: true }).filter((a) => a.playState === "running").length);
/** Everything a reader sees of the drawing: every width, place and text, with what a movement may have left on it. */
const drawing = (box: Locator) => box.evaluate((root) => ["river-wide", "river-upright"].map((id) => root.querySelector(`[data-testid="${id}"]`)!.outerHTML.replace(/ style=""/g, "").replace(/style="width: ?([\d.]+)%;?"/g, (_, width) => `style="width: ${Number(width).toFixed(2)}%"`)).join("\n"));
const away = (page: Page) => page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
const back = (box: Locator) => box.evaluate((root) => root.scrollIntoView({ block: "center", behavior: "instant" }));

test("Play runs through the years with smooth widths and Pause stops everything; nothing at all with less motion", async ({ page }) => {
  await logIn(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/companies/ZZTOOL");
  const river = card(page);
  const figure = river.getByTestId("cash-river");
  const [play, pause] = [river.getByTestId("river-play"), river.getByTestId("river-pause")];
  await back(river);
  await settled(river);
  await expect(play).toHaveText("Play");
  const last = await figure.getAttribute("data-year");
  await play.click();
  await expect(figure).toHaveAttribute("data-playing", "yes");
  const first = await figure.getAttribute("data-year");
  expect(first).not.toBe(last); // from the last year it starts again at the first
  expect(await moving(river)).toBeGreaterThan(0);
  await expect(figure).not.toHaveAttribute("data-year", first!, { timeout: 6000 });
  await pause.click();
  await expect(figure).toHaveAttribute("data-playing", "no");
  const paused = await figure.getAttribute("data-year");
  expect(await moving(river)).toBe(0);
  const stood = await drawing(river);
  await page.waitForTimeout(3200);
  await expect(figure).toHaveAttribute("data-year", paused!);
  expect(await drawing(river)).toBe(stood);
  // run to the end: the years stop by themselves on the last one, and the current goes on
  await play.click();
  await expect(figure).toHaveAttribute("data-year", last!, { timeout: 20_000 });
  await expect(figure).toHaveAttribute("data-playing", "no", { timeout: 6000 });
  expect(await moving(river)).toBeGreaterThan(0);
  // the keyboard: a year by Enter
  await river.locator("[data-river-year]").first().focus();
  await page.keyboard.press("Enter");
  await expect(river.locator("[data-river-year]").first()).toHaveAttribute("aria-pressed", "true");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(play).toBeDisabled();
  await expect(pause).toBeDisabled();
  await expect(river.getByTestId("river-still")).toContainText("less motion");
  expect(await moving(river)).toBe(0);
  const now = await figure.getAttribute("data-year");
  await page.waitForTimeout(3200);
  await expect(figure).toHaveAttribute("data-year", now!);
  // the years and the table still answer
  await river.locator("[data-river-year]").last().click();
  await expect(figure).toHaveAttribute("data-year", last!);
  await expect(figure).not.toHaveAttribute("data-motion", /./);
});

test("Pause also stops a light that is just fading in with a new year", async ({ page }) => {
  await logIn(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/companies/ZZTOOL");
  const river = card(page);
  await expect(river.getByTestId("river-pause")).toBeVisible();
  await page.waitForLoadState("networkidle"); // the page has its full height and the river's own code
  await back(river);
  await expect.poll(() => moving(river), { timeout: 12_000 }).toBeGreaterThan(0); // it has been seen, and something moves
  await settled(river); // it is built, and the current runs
  await expect(river.locator("figure").first()).toHaveClass(/river-run/);
  const fading = () => river.evaluate((root) => root.getAnimations({ subtree: true }).filter((a) => a instanceof CSSTransition && a.playState === "running").length);
  // the fade and the press in one go, so that a slow machine and a fast one see the same moment
  const before = await river.evaluate((root) => {
    const light = root.querySelector<SVGElement>(".river-streak")!;
    void getComputedStyle(light).opacity; // the browser knows where the fade begins
    light.style.opacity = "0";
    const begun = light.getAnimations().filter((a) => a instanceof CSSTransition).length;
    root.querySelector<HTMLElement>('[data-testid="river-pause"]')!.click();
    return begun;
  });
  expect(before).toBe(1); // it does fade while the river runs
  await expect(river.getByTestId("river-pause")).toHaveAttribute("aria-disabled", "true");
  expect(await fading()).toBe(0);
  expect(await moving(river)).toBe(0);
});

for (const width of [1440, 375]) {
  test(`the river builds itself once when it comes into view, to the exact figures and without moving the page; ${width} px`, async ({ page }) => {
    await logIn(page);
    await page.setViewportSize({ width, height: width === 375 ? 812 : 1000 });
    await page.goto("/companies/ZZTOOL");
    const river = card(page);
    const figure = river.getByTestId("cash-river");
    await expect(river.getByTestId("river-pause")).toBeVisible();
    await page.waitForLoadState("networkidle"); // the river's own code has come
    // out of view: as the server drew it, and nothing moves
    expect(await river.evaluate((root) => root.getAnimations({ subtree: true }).length)).toBe(0);
    const exact = await drawing(river);
    const height = await river.evaluate((el) => el.getBoundingClientRect().height);
    await back(river);
    await expect(figure).toHaveAttribute("data-motion", "build");
    // in the middle of it: another picture for the eye, the exact texts in the page, the same space, and something to press
    await expect(river.locator("[data-counting]").first()).toBeAttached();
    expect(await drawing(river)).not.toBe(exact);
    const texts = await river.locator(`[data-testid="river-${width === 375 ? "upright" : "wide"}"] [data-amount]`).evaluateAll((all) => all.map((el) => el.textContent));
    for (const text of texts) expect(exact).toContain(`>${text}<`);
    expect(await river.evaluate((el) => el.getBoundingClientRect().height)).toBe(height);
    await expect(river.getByTestId("river-pause")).toBeEnabled();
    await settled(river);
    expect(await drawing(river)).toBe(exact);
    expect(await river.evaluate((el) => el.getBoundingClientRect().height)).toBe(height);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    // the current: while it is in view, and not out of it
    expect(await moving(river)).toBeGreaterThan(0);
    await away(page);
    await expect.poll(() => moving(river)).toBe(0);
    await back(river);
    await expect.poll(() => moving(river)).toBeGreaterThan(0);
    await expect(figure).not.toHaveAttribute("data-motion", /./);
    expect(await drawing(river)).toBe(exact);
    // "Pause" stops the current, and it stays stopped on coming back
    await river.getByTestId("river-pause").click();
    expect(await moving(river)).toBe(0);
    await away(page);
    await back(river);
    await page.waitForTimeout(300);
    expect(await moving(river)).toBe(0);
  });

  test(`Pause, paper and less motion in the middle of the building leave the finished picture at once; ${width} px`, async ({ page }) => {
    await logIn(page);
    await page.setViewportSize({ width, height: width === 375 ? 812 : 1000 });
    const river = card(page);
    const figure = river.getByTestId("cash-river");
    for (const stop of ["pause", "print", "less"]) {
      await page.emulateMedia({ media: "screen", reducedMotion: "no-preference" });
      await page.goto("/companies/ZZTOOL");
      await expect(river.getByTestId("river-pause")).toBeVisible();
      await page.waitForLoadState("networkidle");
      const exact = await drawing(river);
      await back(river);
      await expect(figure).toHaveAttribute("data-motion", "build");
      if (stop === "pause") await river.getByTestId("river-pause").click();
      else await page.emulateMedia(stop === "print" ? { media: "print" } : { reducedMotion: "reduce" });
      await expect(figure, stop).not.toHaveAttribute("data-motion", /./, { timeout: 500 });
      expect(await drawing(river), stop).toBe(exact);
      expect(await moving(river), stop).toBe(0);
    }
    // asked for less motion before the page opened: nothing ever moves
    await page.goto("/companies/ZZTOOL");
    await expect(river.getByTestId("river-still")).toBeVisible();
    await back(river);
    await page.waitForTimeout(400);
    await expect(figure).not.toHaveAttribute("data-motion", /./);
    expect(await moving(river)).toBe(0);
  });
}

test("left by a link in the middle of the building, and back: the finished picture, not the half-built one", async ({ page }) => {
  await logIn(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/companies/ZZTOOL");
  const river = card(page);
  const figure = river.getByTestId("cash-river");
  await expect(river.getByTestId("river-pause")).toBeVisible();
  await page.waitForLoadState("networkidle");
  const exact = await drawing(river);
  // the same page comes back, not a new one: a mark on it tells
  await figure.evaluate((el) => { el.dataset.mark = "kept"; });
  await back(river);
  await expect(river.locator("[data-counting]").first()).toBeAttached();
  await page.evaluate(() => document.querySelector<HTMLAnchorElement>('a[href="/companies"]')!.click());
  await expect(page).toHaveURL(/\/companies$/);
  await expect(river.filter({ visible: true })).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/companies\/ZZTOOL$/);
  await expect(figure).toBeVisible();
  await expect(figure).toHaveAttribute("data-mark", "kept");
  await expect(figure).not.toHaveAttribute("data-motion", /./);
  await expect(river.locator("[data-counting]")).toHaveCount(0);
  expect(await drawing(river)).toBe(exact);
});

// ---- "Money flow" in the lab (REQ-2850): the same picture for the ten forecast years, on what the real engine said (tests/fixtures/valuation-lab-sample.json)

type Figure = { exact: string; text: string };
type Year = { year: number; revenue: Figure; operating_profit: Figure; operating_costs: Figure; tax: Figure; reinvestment: Figure; free_cash_flow: Figure };
type Sample = { answer: object; lab: { views: { cases: Record<string, { forecast: { years: Year[] } }> } } };
const SAMPLE = JSON.parse(readFileSync(path.resolve(__dirname, "../tests/fixtures/valuation-lab-sample.json"), "utf8")) as { whole: Sample };

test("Money flow in the lab: the forecast years of the case on the screen, every figure the engine's own; 1440 and 375 px, light and dark", async ({ page }) => {
  test.setTimeout(90_000);
  // ZZFORG, the company of the lab, stands among the compared ones
  await fetch(`${FAKE_URL}/__fake/compare`, { method: "POST" });
  await fetch(`${FAKE_URL}/__fake/today?role=owner&quiet=1`, { method: "POST" });
  await logIn(page);
  await page.route("**/api/companies/valuation", (route) => route.fulfill({ json: forPage(structuredClone(SAMPLE.whole) as never) }).catch(() => {}));
  const card = page.locator('section[aria-label="Money flow"]');
  const figure = card.getByTestId("money-flow");
  const texts = (year: Year) => [`Revenue ${year.revenue.text}`, `Operating profit ${year.operating_profit.text}`, `Free cash flow ${year.free_cash_flow.text}`, `Lenders and shareholders ${year.free_cash_flow.text}`, `Reinvestment ${year.reinvestment.text}`, `Tax ${year.tax.text}`, `Operating costs ${year.operating_costs.text}`].sort();
  const shown = async (wide: boolean) => (wide
    ? await card.locator("[data-node]").evaluateAll((nodes) => nodes.map((g) => [...g.querySelectorAll("text")].map((t) => t.textContent).join(" ")))
    : await card.locator("ol li > span:first-child").evaluateAll((rows) => rows.map((row) => [...row.children].map((c) => c.textContent).join(" ")))).sort();
  const cases = SAMPLE.whole.lab.views.cases;
  for (const width of [1440, 375]) {
    const wide = width === 1440;
    await page.setViewportSize({ width, height: wide ? 1000 : 812 });
    await page.goto("/companies/ZZFORG/valuation?growth_base=12");
    await page.getByTestId("lab-start").click();
    await expect(page.getByTestId("lab")).toHaveAttribute("data-phase", "ready");
    await page.getByRole("tab", { name: "Money flow" }).click();
    await expect(page.getByTestId("lab-later")).toHaveCount(0);
    // the first forecast year of Base, the case on the screen
    await expect(figure).toHaveAttribute("data-year", "y1");
    await expect(card.locator("[data-river-year]")).toHaveText(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]);
    await expect(card.getByTestId(wide ? "river-wide" : "river-upright")).toBeVisible();
    await expect(card.getByTestId(wide ? "river-upright" : "river-wide")).toBeHidden();
    expect(await shown(wide)).toEqual(texts(cases.base.forecast.years[0]));
    await card.locator('[data-river-year="y5"]').click();
    await settled(card);
    expect(await shown(wide)).toEqual(texts(cases.base.forecast.years[4]));
    expect(await faults(card), `lab, ${width}`).toEqual([]);
    if (!wide) expect(await card.locator("button").evaluateAll((buttons) => buttons.filter((b) => b.getBoundingClientRect().height < 43.5 || b.getBoundingClientRect().width < 43.5).map((b) => b.textContent))).toEqual([]);
    for (const theme of ["light", "dark"]) {
      await dress(page, theme);
      expect(await sideways(page), `lab, ${width}, ${theme}`).toBeLessThanOrEqual(0);
      await shot(page, card, `river-lab-${wide ? "computer" : "phone"}${theme === "dark" ? "-dark" : ""}`);
    }
    await dress(page, "light");
    // the table: every flow and every point, operating costs with the engine's own amount; nothing says that an amount is missing
    await card.getByTestId("river-table-button").click();
    await expect(card.getByTestId("river-table").locator('table[aria-label="Cash river, every flow of the year"] tbody tr')).toHaveCount(6);
    await expect(card.getByTestId("river-table").locator('table[aria-label="Cash river, every point of the year"] tbody tr').filter({ hasText: "Operating costs" })).toContainText(cases.base.forecast.years[4].operating_costs.text);
    await expect(card).not.toContainText(/no figure|not given/i);
    // another case: its own years, from the first (on a phone the cases stand under the views: the same switch, tried once)
    if (!wide) continue;
    await page.locator('input[type="radio"][value="bear"]').click();
    await expect(figure).toHaveAttribute("data-year", "y1");
    expect(await shown(wide)).toEqual(texts(cases.bear.forecast.years[0]));
    // "Pause" holds over another case and over a tab that was left
    await back(card);
    await expect.poll(() => moving(card)).toBeGreaterThan(0);
    await card.getByTestId("river-pause").click();
    await page.locator('input[type="radio"][value="bull"]').click();
    await expect(card).toContainText("in Bull");
    await back(card);
    await page.waitForTimeout(500);
    expect(await moving(card), "another case").toBe(0);
    await page.getByRole("tab", { name: "Forecast" }).click();
    await page.getByRole("tab", { name: "Money flow" }).click();
    await back(card);
    await page.waitForTimeout(500);
    expect(await moving(card), "the tab again").toBe(0);
    await card.getByTestId("river-play").click();
    await expect.poll(() => moving(card)).toBeGreaterThan(0);
  }
});

// ---- a forecast whose reinvestment is above the profit after tax (tests/fixtures/valuation-lab-negative-sample.json): free cash flow below nought

const NEGATIVE = JSON.parse(readFileSync(path.resolve(__dirname, "../tests/fixtures/valuation-lab-negative-sample.json"), "utf8")) as { whole: Sample };

test("Money flow with a free cash flow below nought: the money from outside under the engine's line name, the sign once; 1440 and 375 px", async ({ page }) => {
  test.setTimeout(90_000);
  // ZZFORG, the company of the lab, stands among the compared ones
  await fetch(`${FAKE_URL}/__fake/compare`, { method: "POST" });
  await fetch(`${FAKE_URL}/__fake/today?role=owner&quiet=1`, { method: "POST" });
  await logIn(page);
  await page.route("**/api/companies/valuation", (route) => route.fulfill({ json: forPage(structuredClone(NEGATIVE.whole) as never) }).catch(() => {}));
  const card = page.locator('section[aria-label="Money flow"]');
  const year = NEGATIVE.whole.lab.views.cases.base.forecast.years[0];
  expect(year.free_cash_flow.text.startsWith("\u2212")).toBe(true);
  const texts = [`Revenue ${year.revenue.text}`, `Operating profit ${year.operating_profit.text}`, `Operating costs ${year.operating_costs.text}`, `Free cash flow, below nought ${year.free_cash_flow.text.slice(1)}`, "Cash handed out the flows that leave it, together", `Reinvestment ${year.reinvestment.text}`, `Tax ${year.tax.text}`].sort();
  for (const width of [1440, 375]) {
    const wide = width === 1440;
    await page.setViewportSize({ width, height: wide ? 1000 : 812 });
    await page.goto("/companies/ZZFORG/valuation?growth_base=12");
    await page.getByTestId("lab-start").click();
    await expect(page.getByTestId("lab")).toHaveAttribute("data-phase", "ready");
    await page.getByRole("tab", { name: "Money flow" }).click();
    await expect(card.getByTestId("money-flow")).toHaveAttribute("data-year", "y1");
    await expect(card.getByTestId(wide ? "river-wide" : "river-upright")).toBeVisible();
    const shown = (wide
      ? await card.locator("[data-node]").evaluateAll((nodes) => nodes.map((g) => [...g.querySelectorAll("text")].map((t) => t.textContent).join(" ")))
      : await card.locator("ol li > span:first-child").evaluateAll((rows) => rows.map((row) => [...row.children].map((c) => c.textContent).join(" ")))).sort();
    expect(shown).toEqual(texts);
    await settled(card);
    // the sign stands once, in the name; and the sentence on the one point that is a sum the engine never writes
    await expect(card.getByTestId(wide ? "river-wide" : "river-upright")).not.toContainText("\u2212");
    await expect(card.getByTestId("river-note").first()).toContainText("The engine has no line of its own for this sum");
    expect(await faults(card), `lab below nought, ${width}`).toEqual([]);
    expect(await sideways(page), `lab below nought, ${width}`).toBeLessThanOrEqual(0);
    await shot(page, card, `river-lab-negative-${wide ? "computer" : "phone"}`);
  }
});
