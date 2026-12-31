// PLAN-0018 T4, T5 — the valuation block in the browser (SPEC-0027 REQ-2703, REQ-2712, REQ-2714, REQ-2716; AC-2703, AC-2712, AC-2716), on
// the INVENTED companies ZZFORG (healthy), ZZLOSS (like Boeing: Bear and Bull have no margin) and ZZMILL (many warnings). The block is
// switched on for these three alone (playwright.config.ts); the calculation is answered here with what the real engine said
// (e2e/valuation-sample.ts). No real database, no outside address. What needs no browser is in tests/companies-valuation*.test.ts(x).
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { FAKE_URL } from "./fake-supabase";
import { logIn } from "./session";
import { DRIVERS, SHARED } from "../lib/companies/valuation";
import { sampleAnswer } from "./valuation-sample";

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
    return route.fulfill({ json: sampleAnswer(it.as ?? IDS[company], mine) }).catch(() => {}); // a newer change may have stopped this one
  });
  return it;
}
const block = (page: Page) => page.getByTestId("valuation");
const shown = (page: Page, name: string) => block(page).locator(`[data-case=${name}] [data-value]`);
const slider = (page: Page, id: string) => block(page).locator(`[data-slider=${id}]`);
const ready = (page: Page) => expect(block(page)).toHaveAttribute("data-phase", "ready");
const open = async (page: Page, ticker: string, search = "") => {
  await page.goto(`/companies/${ticker}${search}`);
  await ready(page);
};

/** Both looks: no sideways scroll, nothing cut or too small to touch, the accessibility scan, and on the builder's machine a picture. */
async function look(page: Page, name: string, width: number) {
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${name}, ${theme}: sideways`).toBeLessThanOrEqual(0);
    expect(await faults(page, width < 640), `${name}, ${theme}`).toBe("");
    const axe = await new AxeBuilder({ page }).include("[data-testid=valuation]").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), `${name}, ${theme}`).toEqual([]);
    if (process.env.CI) continue;
    await page.locator('section[aria-label="Valuation"]').screenshot({ path: `test-results/screens/valuation-${name}-${theme}-${width}.png`, style: 'nav[aria-label="Sections"], body header.sticky { visibility: hidden !important; }', animations: "disabled" });
  }
  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
}
const faults = (page: Page, phone: boolean) =>
  page.evaluate((phone) => {
    const found: string[] = [];
    const block = document.querySelector("[data-testid=valuation]")!;
    const room = block.closest("section")!.getBoundingClientRect();
    for (const el of block.querySelectorAll("*")) {
      if (!el.checkVisibility() || el.closest(".sr-only")) continue;
      const box = el.getBoundingClientRect();
      if (box.left < room.left || box.right > room.right + 0.5) found.push(`outside the card: ${el.tagName} ${el.textContent?.slice(0, 30)}`);
    }
    for (const number of block.querySelectorAll("[data-value], [data-difference]")) if (new Set([...number.getClientRects()].map((box) => Math.round(box.top))).size > 1) found.push(`wrapped: ${number.textContent}`);
    for (const el of block.querySelectorAll("button, input:not([type=radio]), label:has(input)")) {
      const box = el.getBoundingClientRect();
      if (el.checkVisibility() && phone && (box.height < 43.5 || box.width < 43.5)) found.push(`small: ${el.tagName} ${el.textContent}`);
    }
    return [...new Set(found)].join(" | ");
  }, phone);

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
  await page.getByTestId("valuation-assumptions").click();
  await page.addStyleTag({ content: "[data-testid=valuation-sensitivity] * { letter-spacing: .4px !important; }" });
  const box = page.getByTestId("valuation-sensitivity").locator(".overflow-x-auto");
  expect(await box.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeGreaterThan(5);
  await expect(box).toHaveAttribute("tabindex", "0");
  const axe = await new AxeBuilder({ page }).include("[data-testid=valuation]").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
});

for (const width of [375, 1440]) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height: width === 375 ? 812 : 900 } });

    test(`the block on three companies at ${width} px: what stands first, and what one press opens`, async ({ page }) => {
      test.setTimeout(90_000);
      await service(page);
      await open(page, "ZZFORG");
      for (const name of ["bear", "base", "bull"]) await expect(shown(page, name)).toHaveText(value("ZZFORG", {}, name));
      await expect(block(page).locator("input[type=range]")).toHaveCount(4);
      await expect(page.getByTestId("valuation-behind")).toHaveCount(0);
      await expect(page.getByTestId("valuation-implied")).toContainText("the price equals our value if revenue grows 8.8% a year");
      await expect(page.getByTestId("stage-two")).toHaveText("The conclusion comes in stage 2.");
      // each mark stands where its value does: Bear and Base left of the close, Bull right of it
      const at = await block(page).getByTestId("valuation-track").evaluateAll((all) => all.map((one) => Number((one as SVGElement).dataset.at) - Number((one as SVGElement).dataset.close)));
      expect(at.map(Math.sign)).toEqual([-1, -1, 1]);
      await look(page, "healthy", width);
      // AC-2716, AC-2725: before the press the switch and the four sliders with their fields; after it every input of the table
      await expect(block(page).locator("input")).toHaveCount(11);
      await page.getByTestId("valuation-assumptions").click();
      await expect(page.getByTestId("valuation-methods").locator("li")).toHaveCount(5);
      await expect(page.getByTestId("valuation-sensitivity").locator("[data-cell]")).toHaveCount(25);
      for (const field of [...DRIVERS, ...SHARED]) await expect(page.getByTestId("valuation-behind").locator(`[data-input=${field}]`), field).toBeVisible();
      await look(page, "healthy-assumptions", width);

      await open(page, "ZZLOSS");
      await expect(block(page).locator("[data-value]")).toHaveCount(1);
      await expect(page.getByTestId("valuation-no-value")).toContainText("No value for Bear and Bull: this company's own margins are from loss years, so the rules set no margin for them.");
      await expect(page.getByTestId("valuation-reach")).toContainText("alone would give the price of $61.80");
      await look(page, "boeing-like", width);

      await open(page, "ZZMILL");
      await expect(page.getByTestId("valuation-warning")).toHaveCount(3);
      await look(page, "warnings", width);
      await page.getByTestId("valuation-more").click();
      expect(await page.getByTestId("valuation-warning").count()).toBeGreaterThan(5);
      await look(page, "warnings-all", width);
    });

    test(`beside the three values at ${width} px: the line under them, the distance from the price, and a last year's sales to capital`, async ({ page }) => {
      test.setTimeout(90_000);
      const its = await service(page);
      its.as = "FARBELOW";
      await open(page, "ZZFORG");
      await expect(page.getByTestId("valuation-keeps")).toContainText("Base would be $235.25 (+$45.81).");
      await expect(page.getByTestId("valuation-gap").getByRole("heading")).toHaveText("Why Base stands 53.8% below the price");
      await expect(page.getByTestId("valuation-gap").locator("[data-gap]")).toHaveCount(3);
      await expect(page.getByTestId("valuation-reach")).toHaveText("An operating margin reached of about 36.2% alone would give the price of $410.00; Base uses 16.9%.");
      expect(its.asked).toHaveLength(1);
      await look(page, "far-below", width);
      its.as = "FARABOVE";
      await open(page, "ZZFORG");
      await expect(page.getByTestId("valuation-gap").locator("[data-gap]")).toHaveCount(1);
      await expect(page.getByTestId("valuation-reach")).toContainText("alone would give the price of $96.40");
      await look(page, "far-above", width);
      its.as = "SLOWER";
      await open(page, "ZZFORG");
      await expect(page.getByTestId("valuation-last-year")).toContainText("Last year's sales to capital of 1.44 is the lowest");
      await expect(page.getByTestId("valuation-gap")).toHaveCount(0);
      await look(page, "slower", width);
    });

    test(`what the review changed at ${width} px: nothing to start from, a part of an address refused, the cost of capital set directly`, async ({ page }) => {
      test.setTimeout(90_000);
      const its = await service(page);
      its.as = "NOCAPITAL";
      await open(page, "ZZFORG");
      await expect(page.getByTestId("valuation-missing").locator("li").first()).toContainText("Invested capital of year 0 is missing");
      await expect(block(page).locator("input, button")).toHaveCount(0);
      await look(page, "missing-figure", width);
      its.as = null;

      await open(page, "ZZFORG", "?growth_base=12&wacc_direct=2");
      await expect(page.getByTestId("valuation-address")).toContainText("Not used from the address: wacc_direct=2: Growth for ever of 3.00%");
      await expect(shown(page, "base")).toHaveText(value("ZZFORG", { base: { growth: "12" } }));
      expect(new URL(page.url()).search).toBe("?growth_base=12");
      await look(page, "address-part-refused", width);

      await open(page, "ZZLOSS", "?case=bear&wacc_direct=9");
      await expect(slider(page, "wacc_direct")).toContainText("Suggested 8.10%, changed by me");
      await page.getByTestId("valuation-assumptions").click();
      await expect(page.getByTestId("valuation-cost-line")).toContainText("The parts below do not make it; they would give 8.10%.");
      await look(page, "cost-set-directly", width);
    });
  });
}

test("a slider: one calculation when it is let go, the old values marked while it runs, the address, a reload, and back (AC-2703, AC-2712)", async ({ page }) => {
  const its = await service(page);
  const writes: string[] = [];
  page.on("request", (r) => { if (r.method() !== "GET" && !r.url().endsWith("/api/companies/valuation")) writes.push(r.url()); });
  await open(page, "ZZFORG");
  const bar = slider(page, "growth").getByRole("slider");
  await bar.scrollIntoViewIfNeeded();
  // the keyboard: one step of a tenth
  await bar.focus();
  its.wait = 700;
  await page.keyboard.press("ArrowRight");
  await expect(block(page)).toHaveAttribute("data-phase", "asking");
  await expect(page.getByTestId("valuation-values")).toHaveAttribute("data-old", "true");
  await expect(page.getByTestId("valuation-status")).toHaveText("Calculating… The values shown are from before this change.");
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
  await expect(page.getByTestId("valuation-failed")).toBeVisible();
  await page.waitForTimeout(1_000);
  expect(its.asked, "one drag, one request (the owner, 2026-12-31)").toHaveLength(3);
  its.down = false;
  // the address
  await open(page, "ZZFORG", "?growth_base=12&wacc_direct=9");
  const both = { base: { growth: "12" }, shared: { wacc_direct: "9" } };
  await expect(shown(page, "base")).toHaveText(value("ZZFORG", both));
  await page.reload();
  await ready(page);
  await expect(shown(page, "base")).toHaveText(value("ZZFORG", both));
  expect([...new URL(page.url()).searchParams].sort()).toEqual([["growth_base", "12"], ["wacc_direct", "9"]]);
  await look(page, "changed", 375);
  await page.getByTestId("valuation-return-all").click();
  await expect(shown(page, "base")).toHaveText(value("ZZFORG"));
  expect(new URL(page.url()).search).toBe("");
  expect(writes, "nothing is written by opening or moving").toEqual([]);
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
  const its = await service(page);
  await open(page, "ZZFORG", "?margin_bull=lots");
  await expect(page.getByTestId("valuation-address")).toHaveText("Not used from the address: margin_bull=lots is not a number.");
  const cost = slider(page, "wacc_direct").getByRole("textbox");
  await cost.fill("2");
  await cost.press("Enter");
  await expect(slider(page, "wacc_direct").getByTestId("valuation-refused")).toContainText("Growth for ever of 3.00% is at or above the cost of capital of 2.00%");
  await expect(shown(page, "base")).toHaveText(value("ZZFORG"));
  await look(page, "refused", 375);
  its.down = true;
  await cost.fill("9");
  await cost.press("Enter");
  await expect(page.getByTestId("valuation-failed")).toContainText("Could not calculate: the calculation did not answer. No value is shown.");
  await expect(block(page).locator("[data-value]")).toHaveCount(0);
  await look(page, "failed", 375);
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
    return route.fulfill({ json: sampleAnswer("ZZFORG", { shared: { wacc_direct: "9" } }) });
  });
  // every value of Base that stands on the page at any moment
  await page.addInitScript(() => {
    const seen = ((window as unknown as { seenBase: string[] }).seenBase = [] as string[]);
    new MutationObserver(() => {
      const now = document.querySelector("[data-testid=valuation] [data-case=base] [data-value]")?.textContent;
      if (now && seen.at(-1) !== now) seen.push(now);
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
  await open(page, "ZZFORG", "?wacc_direct=8.27");
  await expect(shown(page, "base")).toHaveText(value("ZZFORG"));
  expect(await page.evaluate(() => (window as unknown as { seenBase: string[] }).seenBase)).toEqual([value("ZZFORG")]);
  expect(value("ZZFORG", { shared: { wacc_direct: "9" } })).not.toBe(value("ZZFORG"));
  expect(new URL(page.url()).search).toBe("");
  await expect(slider(page, "wacc_direct")).not.toContainText("changed by me");
  await expect(page.getByTestId("valuation-address")).toHaveCount(0);
  await page.waitForTimeout(1_000);
  expect([direct, its.asked], "one question more, and no loop").toEqual([[{ shared: { wacc_direct: "8.27" } }], [{}]]);
  // with a part in the same link the cost of the company's own parts is a value of the owner's, and stays
  await open(page, "ZZFORG", "?wacc_direct=9&risk_free=2.5");
  await expect(shown(page, "base")).toHaveText(value("ZZFORG", { shared: { wacc_direct: "9", risk_free: "2.5" } }));
  expect([...new URL(page.url()).searchParams].sort()).toEqual([["risk_free", "2.5"], ["wacc_direct", "9"]]);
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
  expect(new URL(page.url()).search).toBe("?growth_base=12");
  // a number typed and the switch pressed at once: the change goes to its own case
  await growth.fill("8.3");
  await block(page).getByRole("radio", { name: "Bull" }).click();
  await expect(shown(page, "base")).toHaveText(value("ZZFORG", { base: { growth: "8.3" } }));
  expect(new URL(page.url()).searchParams.get("growth_base")).toBe("8.3");
});

for (const width of [375, 1440]) {
  test.describe(`the list at ${width} px`, () => {
    test.use({ viewport: { width, height: width === 375 ? 812 : 900 } });
    test("a part of the cost of capital, the growth for ever refused, and back again (AC-2721, AC-2723)", async ({ page }) => {
      test.setTimeout(60_000);
      const its = await service(page);
      await open(page, "ZZFORG");
      await page.getByTestId("valuation-assumptions").click();
      const row = (id: string) => page.getByTestId("valuation-behind").locator(`[data-input=${id}]`);
      const put = async (id: string, text: string) => { await row(id).getByRole("textbox").fill(text); await row(id).getByRole("textbox").press("Enter"); };
      await put("beta_unlevered", "1.1");
      await expect(shown(page, "base")).toHaveText(value("ZZFORG", { shared: { beta_unlevered: "1.1" } }));
      await expect(row("beta_unlevered")).toContainText("Suggested 0.8700, changed by me");
      await put("growth_forever", "10");
      await expect(row("growth_forever").getByTestId("valuation-refused")).toContainText("Growth for ever of 10.00% is at or above the cost of capital");
      await expect(shown(page, "base")).toHaveText(value("ZZFORG", { shared: { beta_unlevered: "1.1" } }));
      expect(new URL(page.url()).search).toBe("?beta_unlevered=1.1");
      await look(page, "assumptions-changed-refused", width);
      const follows = page.getByTestId("valuation-follows");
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
  await expect(block(page)).toHaveCount(0);
  const ask = () => page.request.post("/api/companies/valuation", { data: { company: Object.keys(IDS)[0], mine: {} } });
  await fetch(`${FAKE_URL}/__fake/today?role=viewer&quiet=1`, { method: "POST" });
  await page.goto("/companies/ZZFORG");
  await expect(block(page)).toHaveCount(0);
  const refused = await ask();
  expect([refused.status(), await refused.json()]).toEqual([404, { error: "Not found." }]);
});
