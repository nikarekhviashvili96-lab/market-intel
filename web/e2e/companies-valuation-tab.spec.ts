// The valuation as a main page of Companies (the owner's order of 2027-01-01, D-782), in the browser, on the INVENTED companies: the third
// tab and its choice of a company, the button at the top of a company's page on every view, the change of company inside the lab, the plain
// sentence where there is no valuation, and the way from a missing input to its slider. The valuation is switched on for ZZFORG, ZZLOSS and
// ZZMILL alone (playwright.config.ts). The calculation is answered here with what the real rules and the real engine said
// (tests/fixtures/valuation-lab-sample.json, valuation-lab-missing-sample.json). No real database, no outside address. What needs no
// browser, a bank and a company without figures among it, is in tests/companies-valuation-door.test.ts.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { formatDate } from "../lib/format";
import { forPage } from "../lib/companies/valuation-service";
import { FAKE_URL } from "./fake-supabase";
import { logIn } from "./session";

type Sent = { company: string; mine: Record<string, Record<string, string>> };
const read = (name: string) => JSON.parse(readFileSync(path.resolve(__dirname, `../tests/fixtures/${name}.json`), "utf8")) as Record<string, object>;
const SAMPLE = read("valuation-lab-sample");
const MISSING = read("valuation-lab-missing-sample");
const ON = ["ZZFORG", "ZZLOSS", "ZZMILL"];

/** The calculation's place; `missing`: the company whose sales to capital the rules cannot suggest. */
async function service(page: Page, missing = false): Promise<Sent[]> {
  const asked: Sent[] = [];
  await page.route("**/api/companies/valuation", (route) => {
    const sent = route.request().postDataJSON() as Sent;
    asked.push(sent);
    const whole = missing ? (sent.mine.base?.sales_to_capital ? MISSING.after : MISSING.whole) : SAMPLE.whole;
    return route.fulfill({ json: forPage(structuredClone(whole)) }).catch(() => {});
  });
  return asked;
}

/** Both looks: no sideways scroll of the page, nothing too small to touch on a phone, the accessibility scan, and on the builder's machine a picture. */
async function look(page: Page, name: string, phone: boolean) {
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    await page.evaluate(() => Promise.allSettled(document.getAnimations().map((one) => one.finished)));
    const wide = await page.evaluate(() => (document.documentElement.scrollWidth > document.documentElement.clientWidth ? [...document.querySelectorAll("body *")].filter((el) => el.checkVisibility() && el.getBoundingClientRect().right > document.documentElement.clientWidth + 1).map((el) => `${el.tagName}.${String(el.className).slice(0, 60)}`).slice(0, 12) : []));
    expect(wide, `${name}, ${theme}: sideways`).toEqual([]);
    const small = await page.evaluate(() => [...document.querySelectorAll("main button, main input:not([type=radio], [type=checkbox]), main summary, main label:has(input), main a")].flatMap((el) => {
      const box = el.getBoundingClientRect();
      return el.checkVisibility() && (box.height < 43.5 || box.width < 43.5) ? [`${el.tagName} ${el.textContent?.slice(0, 30)} ${Math.round(box.width)}x${Math.round(box.height)}`] : [];
    }));
    if (phone) expect(small, `${name}, ${theme}: small`).toEqual([]);
    const axe = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(" ")} ${n.any[0]?.message ?? ""}`).join(" | ")}`), `${name}, ${theme}`).toEqual([]);
    if (!process.env.CI) await page.screenshot({ path: `test-results/screens/valuation-tab-${name}-${phone ? "phone" : "computer"}${theme === "dark" ? "-dark" : ""}.png`, fullPage: true, animations: "disabled" });
  }
  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
}

/** The raw daily closes of the invented companies and their rows in the registry, in place of those before. */
const priced = (basis: [string, string, number][]) => fetch(`${FAKE_URL}/__fake/companies`, { method: "POST", body: JSON.stringify({ basis }) });
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

/** The small card in both looks: nothing leaves it, the accessibility scan, and on the builder's machine a picture. */
async function cardLook(page: Page, phone: boolean) {
  const card = page.locator("#valuation");
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    await page.evaluate(() => Promise.allSettled(document.getAnimations().map((one) => one.finished)));
    expect(await card.evaluate((el) => [...el.querySelectorAll("*")].filter((one) => one.getBoundingClientRect().right > el.getBoundingClientRect().right + 0.5).map((one) => one.textContent)), theme).toEqual([]);
    const axe = await new AxeBuilder({ page }).include("#valuation").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), theme).toEqual([]);
    if (!process.env.CI) await card.screenshot({ path: `test-results/screens/valuation-card-${phone ? "phone" : "computer"}${theme === "dark" ? "-dark" : ""}.png`, style: 'nav[aria-label="On this page"], body header.sticky { visibility: hidden !important; }', animations: "disabled" });
  }
  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
}

const openTab = (page: Page) => page.getByRole("navigation", { name: "Companies", exact: true }).locator('[aria-current="page"]');

test.beforeEach(async ({ page }) => {
  await fetch(`${FAKE_URL}/__fake/today?role=owner&quiet=1`, { method: "POST" });
  await fetch(`${FAKE_URL}/__fake/compare`, { method: "POST" });
  await priced([]);
  await page.route("**/_next/image?*", (route) => route.abort()); // an invented ticker has no logo: nothing is asked outside
  await logIn(page);
});
// the reset leaves the role as it is: a viewer left behind would be the reader of the next file's tests
test.afterEach(() => fetch(`${FAKE_URL}/__fake/today?role=owner&quiet=1`, { method: "POST" }));
test.afterAll(async () => {
  await fetch(`${FAKE_URL}/__fake/reset`, { method: "POST" });
});

for (const width of [375, 1440]) {
  const phone = width === 375;
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height: phone ? 812 : 900 } });

    test("the tab Valuation: the companies of the list with their logos, a press opens the lab, and nothing is calculated on the way", async ({ page }) => {
      test.setTimeout(90_000);
      const asked = await service(page);
      await page.goto("/companies/valuation");
      await expect(page.getByRole("heading", { level: 1, name: "Valuation" })).toBeVisible();
      await expect(openTab(page)).toHaveText("Valuation");
      const list = page.getByTestId("valuation-companies");
      // those the valuation is switched on for, and no other
      const names = await list.getByRole("link").evaluateAll((links) => links.map((a) => a.getAttribute("href")));
      expect(names).toContain("/companies/ZZFORG/valuation");
      for (const href of names) expect(ON.map((one) => `/companies/${one}/valuation`), "only companies it is switched on for").toContain(href);
      await look(page, "choice", phone);
      await list.getByRole("link", { name: /ZZFORG/ }).click();
      await expect(page).toHaveURL(/\/companies\/ZZFORG\/valuation$/);
      await expect(page.getByTestId("lab-generate")).toBeVisible();
      // the lab of a company is a page of the tab Valuation
      await expect(openTab(page)).toHaveText("Valuation");
      expect(asked, "nothing is calculated before Generate").toEqual([]);
    });

    test("the search field chooses, and inside the lab another company opens fresh: nothing of the first reaches the second", async ({ page }) => {
      test.setTimeout(90_000);
      const asked = await service(page);
      await page.goto("/companies/valuation");
      const field = page.getByRole("combobox", { name: "Company to value" });
      // his companies stand in the list before he types
      await field.focus();
      await expect(page.getByRole("option").first()).toBeVisible();
      await field.fill("ZZFORG");
      await page.getByRole("option", { name: /ZZFORG/ }).first().click();
      await expect(page).toHaveURL(/\/companies\/ZZFORG\/valuation$/);
      // a valuation of the first company, with a value of his own in the address
      await page.goto("/companies/ZZFORG/valuation?growth_base=12");
      await page.getByTestId("lab-start").click();
      await expect(page.getByTestId("lab")).toHaveAttribute("data-phase", "ready");
      expect(asked.length).toBeGreaterThan(0);
      const before = asked.length;
      if (!phone) await look(page, "lab-change", phone);
      const change = page.getByTestId("lab-change").getByRole("combobox", { name: "Value another company" });
      await change.focus();
      // the company that is open is not offered again
      await expect(page.getByTestId("lab-change").getByRole("option", { name: /ZZFORG/ })).toHaveCount(0);
      if (phone) await look(page, "lab-change", phone);
      await change.fill("ZZMILL");
      await page.getByTestId("lab-change").getByRole("option", { name: /ZZMILL/ }).first().click();
      await expect(page).toHaveURL(/\/companies\/ZZMILL\/valuation$/);
      expect(new URL(page.url()).search, "no value of the first company in the address").toBe("");
      // the second company starts where every company starts: with the choice of the methods, and no figure on the page
      await expect(page.getByTestId("lab-generate")).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 })).toContainText("valuation");
      await expect(page.getByRole("heading", { level: 1 })).not.toContainText("Forge");
      // (the page he came from may be kept, hidden, for the way back: nothing of it is shown)
      await expect(page.getByTestId("lab").filter({ visible: true })).toHaveCount(0);
      await expect(page.getByTestId("lab-strip").filter({ visible: true })).toHaveCount(0);
      expect(asked.length, "the change of company calculates nothing").toBe(before);
    });

    test("a company's page has the button Valuation at the top and the small card with the newest close in Annual, Quarterly and the last twelve months, and calculates nothing", async ({ page }) => {
      test.setTimeout(90_000);
      const asked = await service(page);
      const calls: string[] = [];
      page.on("request", (r) => void (/valuation(_service)?$/.test(new URL(r.url()).pathname) && r.method() !== "GET" && calls.push(r.url())));
      await priced([["ZZFORG", daysAgo(2), 180], ["ZZFORG", daysAgo(1), 1204.5]]);
      for (const view of ["", "?period=quarter", "?period=twelve"]) {
        await page.goto(`/companies/ZZFORG${view}`);
        const button = page.getByTestId("open-valuation");
        await expect(button, view).toHaveCount(1);
        await expect(button, view).toHaveText("Valuation");
        await expect(button, view).toHaveAttribute("href", "/companies/ZZFORG/valuation");
        // at the top, in the head beside the name
        await expect(page.getByTestId("company-head").getByTestId("open-valuation"), view).toBeVisible();
        const box = await button.boundingBox();
        expect(box!.height, `${view}: a 44 px target on a phone`).toBeGreaterThanOrEqual(phone ? 44 : 30);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${view}: sideways`).toBeLessThanOrEqual(0);
        // the small card: the newest stored close with its currency and day, one button, and nothing of the old block
        const card = page.getByTestId("price-card");
        await expect(card, view).toHaveCount(1);
        await expect(card.locator("[data-price]"), view).toHaveText("$1,204.50");
        await expect(card, view).toContainText(`Stored close of ${formatDate(daysAgo(1))}, in US dollars`);
        const generate = card.getByRole("link", { name: "Generate valuation" });
        await expect(generate, view).toHaveAttribute("href", "/companies/ZZFORG/valuation");
        expect((await generate.boundingBox())!.height, `${view}: the card's button`).toBeGreaterThanOrEqual(phone ? 44 : 30);
        await expect(page.getByTestId("valuation"), view).toHaveCount(0);
        await expect(page.locator("main input[type=range]"), view).toHaveCount(0);
        // the line of sections leads to it, where the view has one
        const line = page.getByTestId("section-line");
        if (view === "" || (await line.count())) {
          await line.getByRole("link", { name: "Valuation" }).click();
          await expect(card, view).toBeInViewport();
        }
      }
      await page.goto("/companies/ZZFORG");
      await cardLook(page, phone);
      expect([asked, calls], "opening the page in any view asks for no calculation").toEqual([[], []]);
      if (!process.env.CI) await page.screenshot({ path: `test-results/screens/valuation-tab-company-${phone ? "phone" : "computer"}.png`, animations: "disabled" });
      await page.getByTestId("generate-valuation").click();
      await expect(page).toHaveURL(/\/companies\/ZZFORG\/valuation$/);
      await expect(page.getByTestId("lab-generate")).toBeVisible();
      // a company the valuation is not switched on for has no button
      await page.goto("/companies/ZZTOOL?period=quarter");
      await expect(page.getByTestId("company-head")).toBeVisible();
      await expect(page.getByTestId("open-valuation")).toHaveCount(0);
      await expect(page.getByTestId("price-card")).toHaveCount(0);
      // no stored close: the sentence, and the button stays
      await priced([["ZZLOSS", daysAgo(1), 60]]);
      await page.goto("/companies/ZZFORG?period=twelve");
      await expect(page.getByTestId("price-card")).toContainText("No usable price is stored.");
      await expect(page.getByTestId("price-card").locator("[data-price]")).toHaveCount(0);
      await expect(page.getByTestId("generate-valuation")).toBeVisible();
      expect([asked, calls]).toEqual([[], []]);
    });

    test("where there is no valuation the page says why in one sentence and offers another company: never empty, never “not found”", async ({ page }) => {
      test.setTimeout(90_000);
      const asked = await service(page);
      await page.goto("/companies/ZZTOOL/valuation");
      const none = page.getByTestId("lab-none");
      await expect(none).toHaveAttribute("data-state", "switched-off");
      await expect(none).toContainText("The valuation is not switched on for");
      await expect(page.getByText("could not be found")).toHaveCount(0);
      await expect(page.getByRole("combobox", { name: "Value another company" })).toBeVisible();
      await expect(openTab(page)).toHaveText("Valuation");
      await look(page, "none", phone);
      // a ticker no company of the site has
      await page.goto("/companies/ZZNONE/valuation");
      // (the invented database answers every ticker with its newest wish, so the sentence here is the one of a company not read yet; each
      // sentence by itself is in tests/companies-valuation-door.test.ts)
      await expect(none).toHaveAttribute("data-state", /^(not-on-site|not-read)$/);
      await expect(none).toContainText(/No company on the site is called ZZNONE|its reports are not read/);
      await expect(page.getByText("could not be found")).toHaveCount(0);
      await expect(page.getByRole("heading", { level: 1 })).toContainText(", valuation");
      // from there to a company that can be valued
      const field = page.getByRole("combobox", { name: "Value another company" });
      await field.fill("ZZFORG");
      await page.getByRole("option", { name: /ZZFORG/ }).first().click();
      await expect(page).toHaveURL(/\/companies\/ZZFORG\/valuation$/);
      await expect(page.getByTestId("lab-generate")).toBeVisible();
      expect(asked).toEqual([]);
    });

    test("a missing input: the lab says what is missing and why, one press leads to its slider, and the value appears when it is set", async ({ page }) => {
      test.setTimeout(90_000);
      const asked = await service(page, true);
      await page.goto("/companies/ZZFORG/valuation");
      await page.getByTestId("lab-start").click();
      await expect(page.getByTestId("lab")).toHaveAttribute("data-phase", "ready");
      const said = page.getByTestId("lab-no-case");
      await expect(said).toContainText("No value for Bear, Base and Bull: sales to capital is missing: the history gives 1 yearly value, and the rule needs three.");
      await expect(said).toContainText("Set \u201cSales to capital\u201d for Bear, Base and Bull under Assumptions to see a value.");
      await expect(page.getByTestId("lab-strip").locator("[data-strip=value] dd")).toHaveText("none");
      await look(page, "missing", phone);
      const set = said.getByTestId("lab-set");
      await expect(set).toHaveText("Go to Sales to capital");
      await set.click();
      const rail = page.getByTestId(phone ? "lab-sheet" : "lab-rail");
      if (phone) await expect(rail).toHaveAttribute("open", "");
      const bar = rail.locator("[data-slider=sales_to_capital]").getByRole("slider");
      await expect(bar).toBeFocused();
      const before = asked.length;
      await page.keyboard.press("ArrowRight");
      await expect.poll(() => asked.length).toBeGreaterThan(before);
      expect(asked.at(-1)!.mine.base?.sales_to_capital, "the slider of Base was set").toBeTruthy();
      if (phone) await page.keyboard.press("Escape");
      await expect(page.getByTestId("lab")).toHaveAttribute("data-phase", "ready");
      // Base has its value now, as the engine gave it; Bear and Bull still say what they lack
      await expect(page.getByTestId("lab-strip").locator("[data-strip=value] dd")).toHaveText("$188.33");
      await expect(page.getByTestId("lab-no-case")).toContainText("No value for Bear and Bull: sales to capital is missing");
    });
  });
}

test("a viewer: no tab, and “not found” at the tab's address and at a lab, with no word of the valuation", async ({ page }) => {
  await fetch(`${FAKE_URL}/__fake/today?role=viewer&quiet=1`, { method: "POST" });
  for (const address of ["/companies/valuation", "/companies/ZZFORG", "/companies/ZZFORG/valuation", "/companies/ZZNONE/valuation"]) {
    await page.goto(address);
    await expect(page.getByText("could not be found"), address).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Companies", exact: true }), address).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Valuation" }), address).toHaveCount(0);
    await expect(page.getByTestId("lab-none"), address).toHaveCount(0);
    await expect(page.getByTestId("valuation-choose"), address).toHaveCount(0);
    await expect(page.getByTestId("price-card"), address).toHaveCount(0);
    await expect(page.locator("main"), address).not.toContainText(/valuation/i);
  }
});
