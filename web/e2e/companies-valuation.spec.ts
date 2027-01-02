// How the valuation answers a hand, in the browser (SPEC-0027 REQ-2703, REQ-2712, REQ-2714, REQ-2716; AC-2703, AC-2712, AC-2716): the sliders, the
// typed numbers, the address, what is refused and what fails. Until 2027-01-01 these tests drove the block on the company's page; the small
// card took its place (D-782 point 3), and they drive the lab, which has the same sliders and the same questions. INVENTED companies:
// ZZFORG (healthy), ZZLOSS (like Boeing: Bear and Bull have no margin) and ZZMILL (many warnings). The calculation is answered here with what
// the real engine said (e2e/valuation-sample.ts); the lab's views beside it are those of tests/fixtures/valuation-lab-sample.json, whatever was
// asked, so no test here reads a view's own figures. No real database, no outside address. Needs no browser: tests/companies-valuation*.test.ts(x).
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { forPage } from "../lib/companies/valuation-service";
import { FAKE_URL } from "./fake-supabase";
import { logIn } from "./session";
import { DRIVERS, SHARED } from "../lib/companies/valuation";
import { sampleAnswer } from "./valuation-sample";

const VIEWS = (forPage(JSON.parse(readFileSync(path.resolve(__dirname, "../tests/fixtures/valuation-lab-sample.json"), "utf8")).whole) as { lab: object }).lab;
/** The engine's answer of the sample with the lab's views beside it; one without values has none. */
const answerOf = (ticker: string, mine = {}) => {
  const one = sampleAnswer(ticker, mine) as { answer: { cases: object } };
  return ticker === "NOCAPITAL" ? one : { ...one, lab: VIEWS };
};

const IDS: Record<string, string> = { "00000000-0000-4000-8000-0000d0000001": "ZZFORG", "00000000-0000-4000-8000-0000d0000008": "ZZMILL", "00000000-0000-4000-8000-0000d000000e": "ZZLOSS" };
type Service = { asked: object[]; wait: number; down: boolean; /** Another company of the sample answers in this page's place. */ as: string | null };
type Num = { text: string };
const value = (ticker: string, mine = {}, name = "base") => `$${(sampleAnswer(ticker, mine) as { answer: { cases: Record<string, { per_share_price_day: Num }> } }).answer.cases[name].per_share_price_day.text}`;

/** The calculation's place: it answers from the sample, slowly or not at all when a test says so. */
async function service(page: Page): Promise<Service> {
  const it: Service = { asked: [], wait: 0, down: false, as: null };
  await page.route("**/api/companies/valuation", async (route) => {
    const { company, mine } = route.request().postDataJSON() as { company: string; mine: Record<string, Record<string, string>> };
    it.asked.push(mine);
    if (it.wait) await new Promise((done) => setTimeout(done, it.wait));
    if (it.down) return route.fulfill({ status: 502, json: { error: "the calculation did not answer" } }).catch(() => {});
    return route.fulfill({ json: answerOf(it.as ?? IDS[company], mine) }).catch(() => {}); // a newer change may have stopped this one
  });
  return it;
}
const lab = (page: Page) => page.getByTestId("lab");
const shown = (page: Page, name: string) => page.getByTestId("lab-cases").locator(`[data-case=${name}] [data-value]`);
/** The rail: open on a computer; on a phone a sheet that one press opens. */
const rail = (page: Page) => page.locator(":is([data-testid=lab-rail], [data-testid=lab-sheet])");
const slider = (page: Page, id: string) => rail(page).locator(`[data-slider=${id}]`);
const ready = (page: Page) => expect(lab(page)).toHaveAttribute("data-phase", "ready");
const open = async (page: Page, ticker: string, search = "") => {
  await page.goto(`/companies/${ticker}/valuation${search}`);
  await page.getByTestId("lab-start").click();
  await ready(page);
};

/** Both looks: no sideways scroll, no number broken over two lines, nothing too small to touch on a phone, and the accessibility scan. */
async function look(page: Page, name: string, width: number) {
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    await page.evaluate(() => Promise.allSettled(document.getAnimations().map((one) => one.finished)));
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${name}, ${theme}: sideways`).toBeLessThanOrEqual(0);
    expect(await faults(page, width < 640), `${name}, ${theme}`).toBe("");
    const axe = await new AxeBuilder({ page }).include("[data-testid=lab]").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), `${name}, ${theme}`).toEqual([]);
  }
  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
}
const faults = (page: Page, phone: boolean) =>
  page.evaluate((phone) => {
    const found: string[] = [];
    for (const card of document.querySelectorAll(":is([data-testid=lab-cases], [data-testid=lab-before], [data-testid=lab-no-value], [data-testid=lab-failed], [data-testid=lab-rail], [data-testid=lab-sheet], [data-testid=lab-address])")) {
      const room = (card.closest("section") ?? card).getBoundingClientRect();
      for (const el of card.querySelectorAll("*")) {
        if (!el.checkVisibility() || el.closest(".sr-only, caption")) continue;
        const box = el.getBoundingClientRect();
        if (box.left < room.left || box.right > room.right + 0.5) found.push(`outside the card: ${el.tagName} ${el.textContent?.slice(0, 30)}`);
      }
    }
    for (const number of document.querySelectorAll("[data-testid=lab-cases] :is([data-value], [data-difference])")) if (new Set([...number.getClientRects()].map((box) => Math.round(box.top))).size > 1) found.push(`wrapped: ${number.textContent}`);
    for (const el of document.querySelectorAll("[data-testid=lab] :is(button, input:not([type=radio], [type=checkbox]), label:has(input))")) {
      const box = el.getBoundingClientRect();
      if (el.checkVisibility() && phone && (box.height < 43.5 || box.width < 43.5)) found.push(`small: ${el.tagName} ${el.textContent}`);
    }
    return [...new Set(found)].join(" | ");
  }, phone);

// what a hand does is the same on every width; the rail as a phone's sheet: the states below and e2e/companies-lab.spec.ts
test.use({ viewport: { width: 1440, height: 900 } });

test.beforeEach(async ({ page }) => {
  await fetch(`${FAKE_URL}/__fake/today?role=owner&quiet=1`, { method: "POST" });
  await fetch(`${FAKE_URL}/__fake/compare`, { method: "POST" });
  await page.route("**/_next/image?*", (route) => route.abort()); // an invented ticker has no logo: nothing is asked outside
  await logIn(page);
});
// the reset leaves the role as it is: a viewer left behind would be the reader of the next file's tests
test.afterEach(() => fetch(`${FAKE_URL}/__fake/today?role=owner&quiet=1`, { method: "POST" }));
test.afterAll(async () => {
  await fetch(`${FAKE_URL}/__fake/reset`, { method: "POST" });
});

// GitHub's machine draws wider letters than the builder's: there the table of the sensitivity scrolled, and no key reached it (2026-12-31)
test("with wider letters at 375 px the sensitivity scrolls, and the keyboard reaches it", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await service(page);
  await open(page, "ZZFORG");
  await page.getByRole("tab", { name: "Sensitivity" }).click();
  await page.addStyleTag({ content: "[data-testid=valuation-sensitivity] * { letter-spacing: .4px !important; }" });
  const box = page.getByTestId("valuation-sensitivity").locator(".overflow-x-auto");
  expect(await box.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeGreaterThan(5);
  await expect(box).toHaveAttribute("tabindex", "0");
  const axe = await new AxeBuilder({ page }).include("[data-testid=valuation-sensitivity]").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
});

const before = (page: Page) => page.getByTestId("lab-before");
for (const width of [375, 1440]) {
  const phone = width === 375;
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height: phone ? 812 : 900 } });
    const assumptions = async (page: Page) => { if (phone) await page.getByTestId("lab-assumptions").click(); };

    test(`three companies at ${width} px: the three values beside the price, every input of the table, a case without a value, and many warnings`, async ({ page }) => {
      test.setTimeout(90_000);
      await service(page);
      await open(page, "ZZFORG");
      for (const name of ["bear", "base", "bull"]) await expect(shown(page, name)).toHaveText(value("ZZFORG", {}, name));
      await expect(before(page)).toContainText("the price needs revenue to grow 5.4% a year for ten years, to 1.7 times today's");
      // REQ-2735, AC-2737: what the range is worth, once beside the three cases
      await expect(page.getByTestId("lab-cases").getByTestId("valuation-range")).toHaveText("The range from Bear to Bull comes from the company's own past, and in most cases it has been too narrow.");
      // REQ-2736, AC-2738: the line "two in three" below it, on the phone as on the computer
      await expect(page.getByTestId("lab-cases").getByTestId("valuation-two-in-three")).toBeVisible();
      await expect(page.getByTestId("lab-cases").getByTestId("valuation-two-in-three")).toHaveText("Of US companies of all sizes whose margins were about as steady and as high as ZZFORG's, two in three had a margin between 8% and 21% five years later. Of those whose revenue had grown about as fast and as steadily, two in three grew between 0% and 11% a year over the next five years. Each holds alone, not for both together: both at once held for about one in two.");
      // each mark stands where its value does: with the path of growth of SPEC-0027 §4b all three lie left of the close (172.75, 178.45, 184.95 against 195.20)
      const at = await lab(page).getByTestId("valuation-track").evaluateAll((all) => all.map((one) => Number((one as SVGElement).dataset.at) - Number((one as SVGElement).dataset.close)));
      expect(at.map(Math.sign)).toEqual([-1, -1, -1]);
      expect(at[0] < at[1] && at[1] < at[2], "Bear, Base and Bull from left to right").toBe(true);
      // AC-2725: every input of the table stands in the rail, the amounts of "to one share" behind one press
      await assumptions(page);
      await rail(page).locator("details > summary").first().click();
      for (const field of [...DRIVERS, ...SHARED]) await expect(rail(page).locator(`:is([data-slider=${field}], [data-input=${field}])`), field).toBeVisible();
      await look(page, "assumptions-open", width);

      await open(page, "ZZLOSS");
      // a company in losses has all three values; its margin is the industry's, and the result says so (the owner, 2027-01-01)
      await expect(page.getByTestId("lab-cases").locator("[data-value]")).toHaveCount(3);
      await expect(page.getByTestId("valuation-weak").first()).toHaveText("Weak: the company's own figures give no usable value, so this is the average of its industry. Input: Operating margin reached.");
      await expect(page.getByTestId("lab-cases").getByTestId("valuation-range")).toHaveText("Part of this range comes from the industry or the market, not from the company's own past. Ranges made from companies' own past have been too narrow in most cases.");
      await look(page, "boeing-like", width);

      await open(page, "ZZMILL");
      const lines = before(page).getByRole("listitem");
      await expect(lines).toHaveCount(4);
      await before(page).getByRole("button", { name: /^\d+ more$/ }).click();
      const all = await lines.allInnerTexts();
      expect(all.length).toBeGreaterThan(5);
      await look(page, "warnings-all", width);
      // on paper every one stands, also when "more" was not pressed
      await before(page).getByRole("button", { name: "Fewer" }).click();
      await expect(lines).toHaveCount(4);
      await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
      expect(await page.locator("[data-lab-paper] [data-testid=lab-before] li").evaluateAll((items) => items.map((one) => one.textContent!.trim()))).toEqual(all.map((one) => one.trim()));
    });

    test(`beside the three values at ${width} px: new capital's return, what alone would give the price, and a last year's sales to capital`, async ({ page }) => {
      test.setTimeout(90_000);
      const its = await service(page);
      const more = async () => { const button = before(page).getByRole("button", { name: /^\d+ more$/ }); if (await button.count()) await button.click(); };
      its.as = "FARBELOW";
      await open(page, "ZZFORG");
      await more();
      await expect(before(page)).toContainText("Base would be $198.36 (+$20.82).");
      await expect(before(page)).toContainText("An operating margin reached of about 39.7% alone would give the price of $410.00; Base uses 16.9%.");
      expect(its.asked).toHaveLength(1);
      await look(page, "far-below", width);
      its.as = "FARABOVE";
      await open(page, "ZZFORG");
      await more();
      await expect(before(page)).toContainText("alone would give the price of $96.40");
      its.as = "SLOWER";
      await open(page, "ZZFORG");
      await more();
      await expect(before(page)).toContainText("Last year's sales to capital of 1.44 is the lowest");
      await expect(before(page)).not.toContainText("alone would give the price");
      its.as = "ZZLOSS";
      await open(page, "ZZLOSS");
      await more();
      await expect(before(page)).toContainText("alone would give the price of $61.80");
    });

    test(`nothing to start from, a part of an address refused, and the cost of capital set directly, at ${width} px`, async ({ page }) => {
      test.setTimeout(90_000);
      const its = await service(page);
      its.as = "NOCAPITAL";
      await open(page, "ZZFORG");
      await expect(page.getByTestId("lab-no-value").locator("li").first()).toContainText("Invested capital of year 0 is missing");
      await expect(lab(page).locator("input, button")).toHaveCount(0);
      await look(page, "missing-figure", width);
      its.as = null;

      await open(page, "ZZFORG", "?growth_base=12&wacc_direct=2");
      await expect(page.getByTestId("lab-address")).toContainText("Not used from the address: wacc_direct=2: Growth for ever of 3.00%");
      await expect(shown(page, "base")).toHaveText(value("ZZFORG", { base: { growth: "12" } }));
      expect(new URL(page.url()).search).toBe("?growth_base=12");
      await look(page, "address-part-refused", width);

      await open(page, "ZZLOSS", "?case=bear&wacc_direct=9");
      await assumptions(page);
      await expect(slider(page, "wacc_direct")).toContainText("Suggested 8.10%, changed by me");
      await expect(rail(page).getByTestId("valuation-cost-line")).toContainText("The parts below do not make it; they would give 8.10%.");
      // Bear starts at -5% and rises toward the growth for ever: -0.1% a year on average over five years, inside the range, so no sentence
      await expect(rail(page).getByTestId("valuation-outside")).toHaveCount(0);
      await expect(slider(page, "growth").getByTestId("valuation-path")).toHaveText(/^Year 1: \u22122\.6% \u00b7 year 5: 1\.7% \u00b7 year 10: 2\.8% \u00b7 years 1 to 5 on average: \u22120\.1%$/);
      await look(page, "cost-set-directly", width);

      // REQ-2737, AC-2739: a start of 75% lies above the range, and the sentence stands under that slider and no other. AC-2740: the
      // address is from before the path of growth, and says so in one sentence
      await open(page, "ZZFORG", "?growth_base=75");
      await assumptions(page);
      await expect(slider(page, "growth").getByTestId("valuation-outside")).toHaveText("Over the first five years this is 30.3% a year on average. Above this range: at most about one in six such companies of all sizes did better.");
      await expect(rail(page).getByTestId("valuation-outside")).toHaveCount(1);
      await expect(page.getByTestId("lab-older")).toContainText("Your growth of 75% was set when growth stayed level for five years");
      await look(page, "growth-from-an-older-address", width);
    });
  });
}

test("a slider: one calculation when it is let go, the old values marked while it runs, the address, a reload, and back (AC-2703, AC-2712)", async ({ page }) => {
  const its = await service(page);
  const writes: string[] = [];
  const keeps: object[] = []; // "Generate" asks for its valuation to be kept (SPEC-0028 REQ-2846); a slider never does
  page.on("request", (r) => {
    if (r.url().endsWith("/api/companies/valuation/kept")) keeps.push((r.postDataJSON() as { mine: object }).mine);
    else if (r.method() !== "GET" && !r.url().endsWith("/api/companies/valuation")) writes.push(r.url());
  });
  await open(page, "ZZFORG");
  const bar = slider(page, "growth").getByRole("slider");
  await bar.scrollIntoViewIfNeeded();
  // the keyboard: one step of a tenth
  await bar.focus();
  its.wait = 700;
  await page.keyboard.press("ArrowRight");
  await expect(lab(page)).toHaveAttribute("data-phase", "asking");
  await expect(page.getByTestId("lab-cases")).toHaveAttribute("data-old", "true");
  await expect(page.getByTestId("lab-status")).toHaveText("Calculating… The values shown are from before this change.");
  await expect(shown(page, "base")).toHaveText(value("ZZFORG"));
  await ready(page);
  its.wait = 0;
  expect(its.asked).toEqual([{}, { base: { growth: "8.3" } }]);
  await expect(shown(page, "base")).toHaveText(value("ZZFORG", { base: { growth: "8.3" } }));
  // the hand: a drag over many steps asks nothing until it ends
  const box = (await bar.boundingBox())!;
  await page.mouse.move(box.x + 8 + (box.width - 16) * 0.354, box.y + box.height / 2);
  await page.mouse.down();
  for (const to of [0.5, 0.7]) await page.mouse.move(box.x + 8 + (box.width - 16) * to, box.y + box.height / 2, { steps: 5 });
  await page.waitForTimeout(400);
  expect(its.asked).toHaveLength(2);
  await page.mouse.move(box.x + 8 + (box.width - 16) * 0.6, box.y + box.height / 2, { steps: 5 });
  its.down = true; // where exactly it ends is the screen's; the answer to it is not what this part checks
  await page.mouse.up();
  await expect.poll(() => its.asked.length).toBe(3);
  await expect(page.getByTestId("lab-failed")).toBeVisible();
  await page.waitForTimeout(1_000);
  expect(its.asked, "one drag, one request (the owner, 2026-12-31)").toHaveLength(3);
  its.down = false;
  // the address
  await open(page, "ZZFORG", "?growth_base=12&wacc_direct=9");
  const both = { base: { growth: "12" }, shared: { wacc_direct: "9" } };
  await expect(shown(page, "base")).toHaveText(value("ZZFORG", both));
  await page.reload();
  await page.getByTestId("lab-start").click(); // nothing is calculated by itself, and the address keeps his numbers
  await ready(page);
  await expect(shown(page, "base")).toHaveText(value("ZZFORG", both));
  expect([...new URL(page.url()).searchParams].sort()).toEqual([["growth_base", "12"], ["wacc_direct", "9"]]);
  await look(page, "changed", 1440);
  await page.getByTestId("lab-return-all").click();
  await expect(shown(page, "base")).toHaveText(value("ZZFORG"));
  expect(new URL(page.url()).search).toBe("");
  expect(writes, "nothing is written by opening or moving").toEqual([]);
  expect(keeps, "three times Generate, and no slider, no address and no way back among them").toEqual([{}, both, both]);
});

test("a bar taken up again at once asks for its last place alone; a typed number asks after a pause, by itself and once", async ({ page }) => {
  const its = await service(page);
  await open(page, "ZZFORG");
  const bar = slider(page, "growth").getByRole("slider");
  await bar.scrollIntoViewIfNeeded();
  const box = (await bar.boundingBox())!;
  const to = (part: number) => page.mouse.move(box.x + 8 + (box.width - 16) * part, box.y + box.height / 2, { steps: 4 });
  its.down = true; // where exactly the hand ends is the screen's
  await to(0.354);
  await page.mouse.down();
  await to(0.5);
  await page.mouse.up();
  await page.mouse.down(); // within the quarter of a second
  await to(0.6);
  await page.waitForTimeout(600);
  expect(its.asked, "nothing while the hand is still on it").toHaveLength(1);
  await to(0.7);
  await page.mouse.up();
  await expect.poll(() => its.asked.length).toBe(2);
  await page.waitForTimeout(1_000);
  expect(its.asked).toHaveLength(2);

  its.down = false;
  await open(page, "ZZFORG");
  its.asked.length = 0;
  const field = slider(page, "growth").getByRole("textbox");
  await field.fill("");
  await page.waitForTimeout(900);
  await expect(field, "an empty field is no mistake while he types").not.toHaveAttribute("aria-invalid", "true");
  await field.pressSequentially("12", { delay: 60 });
  await expect(shown(page, "base")).toHaveText(value("ZZFORG", { base: { growth: "12" } }));
  await expect(field).toHaveValue("12");
  await field.blur();
  await page.waitForTimeout(900);
  expect(its.asked).toEqual([{ base: { growth: "12" } }]);
  // refused after the pause: leaving the field asks no second time, and the reason stays
  const cost = slider(page, "wacc_direct");
  await cost.getByRole("textbox").fill("2");
  await expect(cost.getByTestId("valuation-refused")).toBeVisible();
  await cost.getByRole("textbox").blur();
  await page.waitForTimeout(900);
  await expect(cost.getByTestId("valuation-refused")).toBeVisible();
  const refused = its.asked.filter((one) => JSON.stringify(one).includes('"wacc_direct":"2"'));
  expect(refused).toHaveLength(1);
});

test("a calculation that fails, a value that is refused, a wrong address: words, and never a wrong number (AC-2712)", async ({ page }) => {
  test.setTimeout(60_000); // three looks, each with two accessibility scans
  const its = await service(page);
  await open(page, "ZZFORG", "?margin_bull=lots");
  await expect(page.getByTestId("lab-address")).toHaveText("Not used from the address: margin_bull=lots is not a number.");
  const cost = slider(page, "wacc_direct").getByRole("textbox");
  await cost.fill("2");
  await cost.press("Enter");
  await expect(slider(page, "wacc_direct").getByTestId("valuation-refused")).toContainText("Growth for ever of 3.00% is at or above the cost of capital of 2.00%");
  await expect(shown(page, "base")).toHaveText(value("ZZFORG"));
  await look(page, "refused", 1440);
  its.down = true;
  await cost.fill("9");
  await cost.press("Enter");
  await expect(page.getByTestId("lab-failed")).toContainText("Could not calculate: the calculation did not answer. No value is shown.");
  await expect(lab(page).locator("[data-value], [data-strip]")).toHaveCount(0);
  await look(page, "failed", 1440);
  await page.setViewportSize({ width: 375, height: 812 });
  await look(page, "failed", 375);
  await page.setViewportSize({ width: 1440, height: 900 });
  its.down = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(shown(page, "base")).toHaveText(value("ZZFORG", { shared: { wacc_direct: "9" } }));
});

test("a link that holds the parts' own cost of capital as shown is Base: no other value is shown on the way, and the address is cleaned", async ({ page }) => {
  const its = await service(page);
  its.wait = 300;
  // the sample has no answer for this cost set directly: a real answer with a cost set directly stands in, which names the parts' 8.27% too
  const direct: object[] = [];
  await page.route("**/api/companies/valuation", async (route) => {
    const { mine } = route.request().postDataJSON() as { mine: Record<string, Record<string, string>> };
    if (mine.shared?.wacc_direct !== "8.27") return route.fallback();
    direct.push(mine);
    return route.fulfill({ json: answerOf("ZZFORG", { shared: { wacc_direct: "9" } }) });
  });
  // every value of Base that stands on the page at any moment
  await page.addInitScript(() => {
    const seen = ((window as unknown as { seenBase: string[] }).seenBase = [] as string[]);
    new MutationObserver(() => {
      const now = document.querySelector("[data-testid=lab-cases] [data-case=base] [data-value]")?.textContent;
      if (now && seen.at(-1) !== now) seen.push(now);
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
  await open(page, "ZZFORG", "?wacc_direct=8.27");
  await expect(shown(page, "base")).toHaveText(value("ZZFORG"));
  expect(await page.evaluate(() => (window as unknown as { seenBase: string[] }).seenBase)).toEqual([value("ZZFORG")]);
  expect(value("ZZFORG", { shared: { wacc_direct: "9" } })).not.toBe(value("ZZFORG"));
  expect(new URL(page.url()).search).toBe("");
  await expect(slider(page, "wacc_direct")).not.toContainText("changed by me");
  await expect(page.getByTestId("lab-address")).toHaveCount(0);
  await page.waitForTimeout(1_000);
  expect([direct, its.asked], "one question more, and no loop").toEqual([[{ shared: { wacc_direct: "8.27" } }], [{}]]);
  // with a part in the same link the cost of the company's own parts is a value of the owner's, and stays
  await open(page, "ZZFORG", "?wacc_direct=9&risk_free=2.5");
  await expect(shown(page, "base")).toHaveText(value("ZZFORG", { shared: { wacc_direct: "9", risk_free: "2.5" } }));
  expect([...new URL(page.url()).searchParams].sort()).toEqual([["risk_free", "2.5"], ["rules", "5"], ["wacc_direct", "9"]]);
});

test("two sliders set quickly, one of them refused: the other is used, and the refused one named", async ({ page }) => {
  const its = await service(page);
  await open(page, "ZZFORG");
  its.wait = 500;
  const [growth, cost] = ["growth", "wacc_direct"].map((id) => slider(page, id).getByRole("textbox"));
  await growth.fill("12");
  await growth.press("Enter");
  await cost.fill("2");
  await cost.press("Enter");
  await expect(slider(page, "wacc_direct").getByTestId("valuation-refused")).toContainText("Your other changes are used.");
  await expect(shown(page, "base")).toHaveText(value("ZZFORG", { base: { growth: "12" } }));
  await expect(slider(page, "growth")).toContainText("changed by me");
  expect(new URL(page.url()).search).toBe("?growth_base=12&rules=5");
  // a number typed and the switch pressed at once: the change goes to its own case
  await growth.fill("8.3");
  await rail(page).getByRole("radio", { name: "Bull" }).click();
  await expect(shown(page, "base")).toHaveText(value("ZZFORG", { base: { growth: "8.3" } }));
  expect(new URL(page.url()).searchParams.get("growth_base")).toBe("8.3");
});

for (const width of [375, 1440]) {
  test.describe(`the parts of the cost of capital at ${width} px`, () => {
    test.use({ viewport: { width, height: width === 375 ? 812 : 900 } });
    test("a part of the cost of capital, the growth for ever refused, and back again (AC-2721, AC-2723)", async ({ page }) => {
      test.setTimeout(60_000);
      const its = await service(page);
      await open(page, "ZZFORG");
      if (width === 375) await page.getByTestId("lab-assumptions").click();
      const row = (id: string) => rail(page).locator(`:is([data-input=${id}], [data-slider=${id}])`);
      const put = async (id: string, text: string) => { await row(id).getByRole("textbox").fill(text); await row(id).getByRole("textbox").press("Enter"); };
      await put("beta_unlevered", "1.1");
      await expect(shown(page, "base")).toHaveText(value("ZZFORG", { shared: { beta_unlevered: "1.1" } }));
      await expect(row("beta_unlevered")).toContainText("Suggested 0.8700, changed by me");
      await put("growth_forever", "10");
      await expect(row("growth_forever").getByTestId("valuation-refused")).toContainText("Growth for ever of 10.00% is at or above the cost of capital");
      await expect(shown(page, "base")).toHaveText(value("ZZFORG", { shared: { beta_unlevered: "1.1" } }));
      expect(new URL(page.url()).search).toBe("?beta_unlevered=1.1&rules=5");
      await look(page, "assumptions-changed-refused", width);
      const follows = rail(page).getByTestId("valuation-follows");
      await expect(follows).toHaveAttribute("data-old", "false");
      its.wait = 900;
      await row("beta_unlevered").getByRole("button").click();
      await expect(follows, "what follows is from before, and says so").toHaveAttribute("data-old", "true");
      // the same number again, before the answer to "back" is there: it is a change
      await put("beta_unlevered", "1.1");
      its.wait = 0;
      await expect(row("beta_unlevered")).toContainText("changed by me");
      await expect.poll(() => its.asked.at(-1)).toEqual({ shared: { beta_unlevered: "1.1" } });
      await expect(follows).toHaveAttribute("data-old", "false");
      await row("beta_unlevered").getByRole("button").click();
      await expect(shown(page, "base")).toHaveText(value("ZZFORG"));
      expect(its.asked.at(-1)).toEqual({});
      expect(new URL(page.url()).search).toBe("");
    });
  });
}

test("switched on for no other company, and nothing for a viewer (AC-2701)", async ({ page }) => {
  await page.goto("/companies/ZZTOOL");
  await expect(page.getByTestId("stage-two")).toHaveText("Conclusion and valuation come in stage 2.");
  await expect(page.getByTestId("price-card")).toHaveCount(0);
  await page.goto("/companies/ZZFORG");
  await expect(page.getByTestId("stage-two")).toHaveText("The conclusion comes in stage 2.");
  const ask = () => page.request.post("/api/companies/valuation", { data: { company: Object.keys(IDS)[0], mine: {} } });
  await fetch(`${FAKE_URL}/__fake/today?role=viewer&quiet=1`, { method: "POST" });
  await page.goto("/companies/ZZFORG");
  await expect(page.getByTestId("price-card")).toHaveCount(0);
  const refused = await ask();
  expect([refused.status(), await refused.json()]).toEqual([404, { error: "Not found." }]);
});
