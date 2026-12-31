// PLAN-0017 T8 — Compare in the browser (SPEC-0026 REQ-2614, REQ-2615, REQ-2621; AC-2614 to AC-2617, AC-2624), on INVENTED companies:
// ZZTOOL and ZZBANK, and ZZFORG, ZZMILL and ZZLOSS that /__fake/compare puts beside them (e2e/companies-sample.ts). No real database, no
// outside address. What needs no browser is in tests/companies-compare.test.tsx; few tests with much in each, because all browser checks
// share one time limit. "No outside call" is in e2e/outside-calls.spec.ts.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { FAKE_URL } from "./fake-supabase";
import { logIn } from "./session";

const FOUR = "/companies/compare?companies=ZZTOOL,ZZFORG,ZZMILL,ZZLOSS";
const TWO = "/companies/compare?companies=ZZTOOL,ZZFORG";
const be = (role: "owner" | "viewer" | "none") => fetch(`${FAKE_URL}/__fake/today?role=${role}&quiet=1`, { method: "POST" });
/** The theme, and the end of the colour fades it starts: half-way through one a text is paler than it is in either theme. */
const dress = (page: Page, theme: string) => page.evaluate(async (t) => {
  document.documentElement.dataset.theme = t;
  await new Promise((painted) => requestAnimationFrame(painted));
  await Promise.allSettled(document.getAnimations().flatMap((a) => (a instanceof CSSTransition ? [a.finished] : [])));
}, theme);
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** The page with this angle open: the content itself, not the grey that stands while it loads. */
const shown = (page: Page, angle: string) => expect(page.locator(`[data-testid="compare-angle"][data-angle="${angle}"]`)).toBeVisible();
const open = async (page: Page, address: string, angle: string) => {
  await page.goto(address);
  await shown(page, angle);
};
const row = (page: Page, id: string) => page.locator(`[data-row="${id}"]:visible`);
const TABLE = '[data-testid^="compare-table"]:visible';

/** Both looks: no sideways scroll, the accessibility scan, and on the builder's own machine a picture; GitHub's run has no use for the
 *  pictures and little time. The picture is taken of the content: the open angle must be there first. */
async function look(page: Page, name: string, width: number, angle: string, scan = true) {
  for (const theme of ["light", "dark"]) {
    await dress(page, theme);
    await shown(page, angle);
    if (scan) {
      const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), `${name}, ${theme}`).toEqual([]);
    }
    expect(await sideways(page), `${name}, ${theme}: sideways`).toBeLessThanOrEqual(0);
    if (process.env.CI) continue;
    const style = width < 640 ? 'nav[aria-label="Sections"] { visibility: hidden !important; }' : "";
    await page.screenshot({ path: `test-results/screens/compare-${name}-${theme}-${width}.png`, fullPage: true, style, animations: "disabled" });
  }
  await dress(page, "light");
}

/** Numbers that wrap, cells and bars wider than their room, cells that touch, a measure's name broken into more than three lines, a
 *  table wider than its card, and (on a phone) controls under 44 px: all in one line, so that a failure on another machine names them. */
const faults = (page: Page, phone: boolean) =>
  page.evaluate((phone) => {
    const found: string[] = [];
    const seen = (el: Element) => el.checkVisibility();
    for (const cell of document.querySelectorAll("main td [data-value]")) {
      if (!seen(cell)) continue;
      const number = document.createRange();
      number.selectNodeContents(cell.firstElementChild!.firstChild!);
      if (number.getClientRects().length > 1) found.push(`wrapped: ${cell.textContent}`);
      const [its, room] = [number.getBoundingClientRect(), cell.closest("td")!.getBoundingClientRect()];
      if (its.left < room.left - 0.5 || its.right > room.right + 0.5) found.push(`too wide: ${cell.textContent}`);
    }
    for (const table of [...document.querySelectorAll("main table")].filter(seen)) {
      const [its, room] = [table.getBoundingClientRect(), table.closest("section")!.getBoundingClientRect()];
      if (its.right > room.right + 0.5 || its.left < room.left - 0.5) found.push(`table too wide: ${table.getAttribute("aria-label")} by ${Math.round(its.right - room.right)} px`);
      for (const inner of table.querySelectorAll("th > *, td > *")) {
        const [box, cell] = [inner.getBoundingClientRect(), inner.parentElement!.getBoundingClientRect()];
        if (box.right > cell.right + 0.5 || box.left < cell.left - 0.5) found.push(`wider than its cell: ${inner.textContent} by ${Math.round(Math.max(box.right - cell.right, cell.left - box.left))} px`);
      }
      for (const line of table.querySelectorAll("tbody tr")) {
        const texts = [...line.querySelectorAll("td [data-value] > span:first-child, td [data-reason]")].map((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return { text: el.textContent, box: range.getBoundingClientRect() };
        });
        texts.forEach((one, i) => {
          const next = texts[i + 1];
          if (next && next.box.left - one.box.right < 4 && one.box.bottom > next.box.top && next.box.bottom > one.box.top) found.push(`touch: ${one.text} and ${next.text}`);
        });
      }
      for (const name of table.querySelectorAll("tbody th button")) {
        const lines = name.getBoundingClientRect().height / parseFloat(getComputedStyle(name).lineHeight);
        if (name.textContent!.length < 60 && lines > 3.5) found.push(`name in ${Math.round(lines)} lines: ${name.textContent}`);
      }
    }
    for (const el of document.querySelectorAll("main [data-bar], main [data-end], main [data-company] *, main [data-glance] *")) {
      if (!seen(el)) continue;
      const [its, room] = [el.getBoundingClientRect(), el.closest("section, a")!.getBoundingClientRect()];
      if (its.left < room.left - 0.5 || its.right > room.right + 0.5) found.push(`outside its card: ${el.textContent || el.getAttribute("data-bar")}`);
    }
    // the small pictures fill their row: no hole at its right
    const glance = document.querySelector("[data-testid='compare-glance']");
    if (glance) {
      const tiles = [...glance.children].filter(seen).map((el) => el.getBoundingClientRect());
      const right = Math.max(...tiles.filter((t) => Math.abs(t.top - tiles.at(-1)!.top) < 2).map((t) => t.right));
      if (glance.getBoundingClientRect().right - right > 2) found.push(`a hole after the small pictures: ${Math.round(glance.getBoundingClientRect().right - right)} px`);
    }
    if (phone) for (const el of document.querySelectorAll("main a, main button, main summary")) {
      if (!seen(el)) continue;
      const box = el.getBoundingClientRect();
      if (box.height < 43.5 || box.width < 43.5) found.push(`small: ${el.textContent}`);
    }
    return [...new Set(found)].join(" | ");
  }, phone);

const view = (page: Page) => page.evaluate(() => {
  const main = document.querySelector("main")!;
  return [...main.querySelectorAll("[data-value], [data-reason], [data-best], [aria-current], [data-period], [data-testid='compare-warning']")].map((el) => `${el.tagName} ${el.getAttribute("data-value") ?? ""} ${el.textContent}`).join("\n");
});
const fontOf = (page: Page) => page.locator("main table td [data-value]:visible").first().evaluate((el) => getComputedStyle(el).fontFamily);

test.beforeAll(() => fetch(`${FAKE_URL}/__fake/compare`, { method: "POST" }).then(() => undefined));
test.afterAll(() => fetch(`${FAKE_URL}/__fake/reset`, { method: "POST" }).then(() => undefined));
test.afterEach(() => be("owner"));
// an invented ticker has no logo, and no test may wait for an outside answer: the letter tile stays (as in e2e/companies.spec.ts)
test.beforeEach(({ page }) => page.route("**/_next/image?*", (route) => route.abort()));

for (const [width, height, phone] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1 });

    test(`Compare at ${width} px: four companies through every angle, then two`, async ({ page }) => {
      test.setTimeout(150_000);
      await logIn(page);
      await open(page, FOUR, "growth");
      await expect(page.getByTestId("compare-companies").locator("a:not([aria-label])")).toHaveCount(4);
      await expect(page.getByTestId("compare-warning")).toHaveText(["Fiscal years end at different times: ZZTOOL June 2026, ZZFORG June 2026, ZZMILL December 2025, ZZLOSS September 2026."]);
      await expect(page.getByTestId("compare-failed")).toHaveText("An audit check failed, so the figures that rest on it are left empty here: ZZTOOL, ZZMILL (the balance sheet balances).");
      // all four small pictures are there; on a phone the one of the open angle is the chart under them
      await expect(page.getByTestId("compare-glance").locator("a")).toHaveCount(4);
      await expect(page.getByTestId("compare-glance").locator("a:visible")).toHaveCount(phone ? 3 : 4);
      await expect(page.getByTestId("compare-chart").locator("[data-bar]")).toHaveCount(2); // growth: the two without a failed check
      await expect(page.getByRole("navigation", { name: "Angle" }).getByRole("link")).toHaveText(["Growth", "Profitability", "Quality and returns", "Debt", "Market multiples", "Price over time"]);
      if (phone) {
        // the sentences take at most three lines, the rest behind a tap
        const notes = page.getByTestId("compare-notes").locator("p");
        expect(await notes.evaluate((p) => Math.round(p.getBoundingClientRect().height / parseFloat(getComputedStyle(p).lineHeight)))).toBeLessThanOrEqual(3);
        await page.getByTestId("compare-notes-all").click();
        await expect(page.getByTestId("compare-failed")).toBeInViewport();
        await page.reload();
        await shown(page, "growth");
      }
      expect(await faults(page, phone), "growth").toBe("");
      await look(page, "four-growth", width, "growth");

      for (const [name, angle] of [["Profitability", "profitability"], ["Quality and returns", "quality"], ["Debt", "debt"], ["Market multiples", "multiples"]] as const) {
        await page.getByRole("navigation", { name: "Angle" }).getByRole("link", { name, exact: true }).click();
        await shown(page, angle);
        await expect(page).toHaveURL(new RegExp(`companies=ZZTOOL,ZZFORG,ZZMILL,ZZLOSS&angle=${angle}&period=year$`));
        await expect(page.getByTestId("compare-chart")).toHaveCount(1);
        await expect(page.locator(TABLE)).toHaveCount(1);
        expect(await page.locator(TABLE).locator("thead th").count()).toBe(phone ? 4 : 5);
        expect(await faults(page, phone), angle).toBe("");
        await look(page, `four-${angle}`, width, angle, angle === "debt");
      }
      // the best figure is marked by a word; an empty cell gives its reason behind the tap
      const ratio = row(page, "ev_to_ebitda");
      await expect(ratio.locator("[data-best]")).toHaveText(["best"]);
      await ratio.locator("[data-reason]").last().click();
      await expect(page.getByTestId("explain")).toContainText("No stored price");
      await page.getByTestId("explain").getByRole("button", { name: "Close" }).click();
      await ratio.locator("[data-value]").first().click();
      await expect(page.getByTestId("explain")).toContainText("Uses the stored close of Dec 24, 2026.");
      await expect(page.getByTestId("explain").getByRole("link")).not.toHaveCount(0);
      await page.getByTestId("explain").getByRole("button", { name: "Close" }).click();

      // price over time: every line starts at 100; a line that ends early says the day of its own last close; no stored close: no line
      await page.getByRole("navigation", { name: "Angle" }).getByRole("link", { name: "Price over time" }).click();
      await shown(page, "price");
      await expect(page.getByTestId("price-start")).toContainText("Every line starts at 100 on ");
      const lines = await page.locator("[data-line]").evaluateAll((all) => all.map((l) => [l.getAttribute("data-line"), l.getAttribute("data-first"), l.getAttribute("data-last-day")]));
      expect(lines.map(([name, first]) => `${name} ${first}`)).toEqual(["ZZTOOL 100", "ZZFORG 100", "ZZMILL 100"]);
      expect(lines[2][2]! < lines[0][2]!, "ZZMILL's line ends before the others").toBe(true);
      await expect(page.getByTestId("price-older")).toContainText("ZZMILL: last stored close ");
      await expect(row(page, "price").locator("[data-note]")).toHaveText([/last stored close /]);
      await expect(row(page, "price").locator("[data-reason]")).toHaveText(["no stored price"]);
      expect(await faults(page, phone), "price").toBe("");
      await look(page, "four-price", width, "price");

      // two companies of one playbook: "Industry" is there, and the last twelve months say whose they are
      await open(page, `${TWO}&angle=industry&period=twelve`, "industry");
      await expect(page.getByRole("navigation", { name: "Angle" }).getByRole("link", { name: "Industry" })).toHaveAttribute("aria-current", "page");
      await expect(page.getByRole("heading", { name: "Industry: Industrials and aerospace" })).toBeVisible();
      await expect(page.getByTestId("compare-warning")).toHaveText(["No quarterly report since the year end, so the last twelve months are the fiscal year: ZZFORG."]);
      expect(await faults(page, phone), "two, industry").toBe("");
      await look(page, "two-industry", width, "industry");
      await open(page, `${TWO}&angle=profitability&period=year`, "profitability");
      await expect(page.getByTestId("compare-warning")).toHaveCount(0);
      await expect(page.locator(TABLE)).toHaveAttribute("data-testid", "compare-table");
      expect(await faults(page, phone), "two").toBe("");
      await look(page, "two-profitability", width, "profitability", false);
      // the digits of its table are those of a company's own tables
      const font = await fontOf(page);
      await page.getByTestId("compare-more").locator("summary").click();
      await expect(page.getByTestId("compare-more").getByRole("link", { name: /Annual report to Jun 30, 2026/ })).toHaveCount(2);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      await page.goto("/companies/ZZTOOL");
      await expect(page.getByTestId("company-head")).toBeVisible();
      expect(await fontOf(page), "the digits font of the company page's tables").toBe(font);
    });
  });
}

test("Compare: choose, copy the address and open it again; odd addresses; a bank; from the company's page", async ({ page, context }) => {
  test.setTimeout(90_000);
  await logIn(page);
  // nothing chosen: the page asks for two, and the search field offers the companies of the list before a letter is typed
  await page.goto("/companies/compare");
  await expect(page.getByTestId("compare-few")).toBeVisible();
  const field = page.getByRole("combobox", { name: "Company to compare" });
  await expect(page.getByRole("button", { name: "Choose", exact: true })).toBeEnabled();
  for (const ticker of ["ZZTOOL", "ZZMILL", "ZZLOSS"]) {
    await field.click();
    await page.locator(`[role="option"][data-symbol="${ticker}"]`).click();
    await expect(page.locator(`[data-company="${ticker}"]`)).toBeVisible();
  }
  await expect(page).toHaveURL(/\/companies\/compare\?companies=ZZTOOL,ZZMILL,ZZLOSS&angle=growth&period=year$/);
  await shown(page, "growth");
  await page.getByRole("navigation", { name: "Angle" }).getByRole("link", { name: "Debt" }).click();
  await expect(page).toHaveURL(/angle=debt&period=year$/);
  await shown(page, "debt");
  await page.getByRole("navigation", { name: "Period" }).getByRole("link", { name: "Last 12 months" }).click();
  await expect(page).toHaveURL(/companies=ZZTOOL,ZZMILL,ZZLOSS&angle=debt&period=twelve$/);
  await expect(page.locator('[data-period]:visible').first()).toHaveText("12 months");
  // the copied address opens the same view in a new window
  const [address, seen] = [page.url(), await view(page)];
  const second = await context.newPage();
  await second.route("**/_next/image?*", (route) => route.abort());
  await second.goto(address);
  await shown(second, "debt");
  expect(await view(second)).toBe(seen);
  expect(seen).toContain("12 months");
  await second.close();

  // a fifth company is refused with a sentence, after unknown and doubled names are dropped; a name that is none; an angle that does not exist
  await open(page, "/companies/compare?companies=ZZNOPE,ZZTOOL,zztool,ZZFORG,ZZMILL,ZZLOSS,ZZBANK", "growth");
  await expect(page.getByTestId("compare-note")).toHaveText(["ZZNOPE is not on the site, so it was left out.", "Compare shows at most four companies: ZZBANK was left out."]);
  await expect(page.getByTestId("compare-companies").locator("a:not([aria-label])")).toHaveText([/ZZTOOL/, /ZZFORG/, /ZZMILL/, /ZZLOSS/]);
  await open(page, "/companies/compare?companies=ZZTOOL,ZZNOPE,%3Cb%3E,ZZFORG&angle=verdict&period=x", "growth");
  await expect(page.getByTestId("compare-note")).toHaveText([
    "One name in the address is not a company’s ticker and was left out.",
    "The address names an angle that does not exist, so the first one is shown.",
    "The address names a period that does not exist, so the fiscal year is shown.",
    "ZZNOPE is not on the site, so it was left out.",
  ]);
  await open(page, `${FOUR}&angle=industry`, "growth");
  await expect(page.getByTestId("compare-note")).toContainText("do not share an industry playbook");
  await page.goto("/companies/compare?companies=ZZTOOL");
  await expect(page.getByTestId("compare-few")).toBeVisible();

  // a bank beside an ordinary company (AC-2617)
  await open(page, "/companies/compare?companies=ZZTOOL,ZZBANK&angle=profitability", "profitability");
  await expect(row(page, "operating_margin").locator("[data-reason]")).toHaveText(["does not fit"]);
  await row(page, "operating_margin").locator("[data-reason]").click();
  await expect(page.getByTestId("explain")).toContainText("Does not fit this kind of company");
});

// the owner's order of 2026-12-30: a company that is not on the site is read for the comparison only. The press on "Choose" is answered here
// and its wish put into the fake, as the route does (tests/companies-add.test.ts); what the job would store is put there too.
for (const [width, height, phone] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`for a comparison only, ${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1 });
    test(`Compare at ${width} px: one that is not on the site is read, shows by itself, stays off the list, and one press adds it`, async ({ page }) => {
      test.setTimeout(120_000);
      const put = (body: object) => fetch(`${FAKE_URL}/__fake/companies`, { method: "POST", body: JSON.stringify(body) });
      const picture = async (name: string, whole = true) => {
        for (const theme of ["light", "dark"]) {
          await dress(page, theme);
          const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
          expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), `${name}, ${theme}`).toEqual([]);
          expect(await sideways(page), `${name}, ${theme}: sideways`).toBeLessThanOrEqual(0);
          if (phone && whole) {
            await page.setViewportSize({ width: 320, height: 812 });
            expect(await sideways(page), `${name}, ${theme}: sideways at 320 px`).toBeLessThanOrEqual(0);
            await page.setViewportSize({ width, height: 812 });
          }
          if (!process.env.CI) await page.screenshot({ path: `test-results/screens/compare-${name}-${theme}-${width}.png`, fullPage: whole, animations: "disabled" });
        }
        await dress(page, "light");
      };
      await fetch(`${FAKE_URL}/__fake/compare`, { method: "POST" }); // as it was before
      await put({ hide: "ZZMILL", listings: [["ZZMILL", "INVENTED ROLLING MILLS", "NYSE", "990003"], ["ZZOTC", "INVENTED OVER THE COUNTER INC", null, "990502"]] });
      await logIn(page);
      await page.goto("/companies/compare?companies=ZZTOOL");
      const field = page.getByRole("combobox", { name: "Company to compare" });
      await expect(page.getByRole("button", { name: "Choose", exact: true })).toBeEnabled();
      await field.fill("invented");
      const options = page.getByRole("option");
      await expect(options.filter({ hasText: "Is read first" })).toHaveCount(2);
      await expect(options.first(), "his own come first").toContainText("On your list");
      expect((await options.first().boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await picture("choice", false);
      await page.route("**/api/companies/add", async (route) => {
        expect(route.request().postDataJSON()).toEqual({ ticker: "ZZMILL", comparison: true });
        await put({ wish: "ZZMILL", comparison: true });
        await route.fulfill({ status: 202, json: { started: true } });
      });
      await field.fill("zzmill");
      await expect(options).toHaveCount(1);
      await field.press("Enter");
      await expect(page).toHaveURL(/companies=ZZTOOL,ZZMILL&/);
      const waits = page.locator('[data-waiting="ZZMILL"]');
      await expect(waits).toContainText("Reading, a few minutes.");
      await expect(page.getByTestId("compare-few")).toContainText("by itself");
      await picture("waits");
      await put({ revealed: true, reading: { outcome: "stored" } });
      await expect(page.locator('[data-company="ZZMILL"]'), "without a touch").toBeVisible({ timeout: 25_000 });
      await shown(page, "growth");
      expect(await faults(page, phone)).toBe("");
      await picture("read");

      // it is in no list; its own page opens and one press puts it on the list
      await page.goto("/companies");
      await expect(page.locator('[data-company="ZZTOOL"]')).toBeVisible();
      await expect(page.locator('[data-company="ZZMILL"]')).toHaveCount(0);
      expect(await page.getByRole("main").textContent()).not.toContain("ZZMILL");
      await page.goto("/companies/ZZMILL");
      const only = page.getByTestId("comparison-only");
      await expect(only).toContainText("Read for a comparison only");
      await picture("own-page", false);
      await only.getByRole("button", { name: "Add to my list" }).click();
      await expect(only).toHaveCount(0);
      await page.goto("/companies");
      await expect(page.locator('[data-company="ZZMILL"]')).toBeVisible();

      // a reading that failed says why, and one that never answered offers another try
      await page.unroute("**/api/companies/add");
      await put({ wish: "ZZOTC", comparison: true, minutes: 16 });
      await page.goto("/companies/compare?companies=ZZTOOL,ZZOTC");
      await expect(page.locator('[data-waiting="ZZOTC"]')).toContainText("No answer came within 15 minutes");
      await page.getByRole("button", { name: "Try again: ZZOTC" }).click();
      await expect(page.locator('[data-waiting="ZZOTC"]')).toContainText("not set up on this site");
      await picture("late");
      await page.getByRole("link", { name: /^Take INVENTED OVER/ }).click();
      await expect(page.locator('[data-waiting="ZZOTC"]')).toHaveCount(0);
      await expect(page).toHaveURL(/companies=ZZTOOL&/);
    });
  });
}

test("Compare is the owner's alone: a viewer and an account without a role get not found with no word of a company; nobody gets the login", async ({ page, playwright, baseURL }) => {
  await logIn(page);
  for (const role of ["viewer", "none"] as const) {
    await be(role);
    for (const address of ["/companies/compare", FOUR, `${TWO}&angle=price`]) {
      const text = await (await page.context().request.get(address)).text();
      expect(text, `${role} ${address}: not found`).toMatch(/<meta name="robots" content="noindex"/);
      expect(text, `${role} ${address}`).not.toMatch(/Invented|Forge|Operating margin|Change companies|Fiscal year|best/); // the address itself, which is the reader's own, comes back in the answer
    }
  }
  const signedOut = await playwright.request.newContext({ baseURL });
  const answer = await signedOut.get(FOUR, { maxRedirects: 0 });
  expect([answer.status(), new URL(answer.headers().location, baseURL).pathname]).toEqual([307, "/login"]);
  await signedOut.dispose();
});
