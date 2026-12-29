// PLAN-0017 T5 — Companies in the browser (SPEC-0026 REQ-2601, REQ-2603 to REQ-2608, REQ-2615, REQ-2617, REQ-2621, REQ-2622, REQ-2625;
// AC-2601, AC-2604 to AC-2606, AC-2616, AC-2617, AC-2624, AC-2625): the list and a company's page on three INVENTED companies
// (e2e/companies-sample.ts), and T9's "Add" (REQ-2602; AC-2602). No real database, no outside address, no run. What needs no browser is in tests/companies.test.tsx; few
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
const put = (body: object) => fetch(`${FAKE_URL}/__fake/companies`, { method: "POST", body: JSON.stringify(body) }).then((r) => r.json() as Promise<{ additions: string[] }>);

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
      await expect(rows.nth(3), "asked for longer ago than 15 minutes").toContainText("No answer came");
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
      const box = page.getByRole("textbox", { name: "Ticker" });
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
      await expect(said).toHaveText("ZZTOOL is already on the site. Open Invented Tools Company");
      await expect(said.getByRole("link")).toHaveAttribute("href", "/companies/ZZTOOL");
      expect(await faults(page, phone)).toEqual([]);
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
      await expect(wish).toContainText("Asked for, waiting to be read");
      await expect(said).toContainText("ZZNEW is asked for and waits to be read.");
      await expect(box).toHaveValue("");
      expect(sent).toEqual({ ticker: "ZZNEW" });
      expect(await faults(page, phone)).toEqual([]);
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
        ["bank", { wish: "ZZLEND", company: bank, reading: { outcome: "stored", company_id: bank.id } }, "ZZLEND is on the list with its name only. Banks, insurers and other financial companies come later"],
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
      for (let i = 0; i < 10; i++) await put({ wish: `ZZL${i}`, minutes: 5, reading: { outcome: "stored", company_id: bank.id } });
      await press("ZZELEVEN");
      await expect(said).toContainText("Ten new companies a day is the limit");
      await look(page, "add-limit", width);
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
  expect((await put({})).additions).not.toContain("ZZNEW");
  expect(await (await page.context().request.get("/companies")).text()).not.toContain("add-company");
});
