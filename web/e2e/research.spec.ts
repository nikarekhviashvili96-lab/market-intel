// PLAN-0016 T6 and T8 with the owner's order of 2026-12-29 — Research's pages (SPEC-0025 REQ-2501, REQ-2502, REQ-2509,
// REQ-2514, REQ-2516, REQ-2517; the pages' part of AC-2502 to AC-2505, AC-2513, AC-2519, AC-2521, AC-2522), and their tab in
// the menu. The reports are made up and stored in the fake Supabase as a run stores one (POST /__fake/research); the body is
// tests/fixtures/research-report.json, a full report of form 2 about a country that does not exist. No run is started, no
// model and no outside address is asked, no real database is touched. The site under test has no GitHub token, so its own
// route can start nothing: the state and the start are answered in the browser; what the routes themselves decide is in
// tests/research-generate.test.ts.
import { readFileSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { FAKE_URL } from "./fake-supabase";
import { logIn } from "./session";

const LIST = "/regulatory/research";
const START = "/api/research/start";
const STATE = "/api/research/state";
const DELETE = "/api/research/delete";
const tabs = (page: Page) => page.getByRole("navigation", { name: "Regulatory", exact: true });
const ROW = ["Radar", "Newsletter", "Research"];
const BODY = JSON.parse(readFileSync(path.resolve(__dirname, "../tests/fixtures/research-report.json"), "utf-8")) as { sections: { heading: string }[]; in_short: { text: string }[]; not_covered: string };
const FIRST_FORM = JSON.parse(readFileSync(path.resolve(__dirname, "../tests/fixtures/research-overview.json"), "utf-8")) as object;
const LIMIT = "The plan's usage limit was reached before the report was ready. It can work again later.";

const post = (address: string, body?: unknown) =>
  fetch(`${FAKE_URL}${address}`, { method: "POST", ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) });
const be = (role: "owner" | "viewer" | "none") => post(`/__fake/today?role=${role}&quiet=1`);
const store = async (request: object, report?: object) => (await (await post("/__fake/research", { request, report })).json()) as { request: string; id?: number };
const asked = (country: string, day: number, more: object = {}) => ({ mode: "overview", country, topic: "supervision", created_at: `2026-12-${day}T10:00:00Z`, ...more });
type Counts = { yahoo: number; nbg: number; french: number; detail: Record<string, number> };
const counts = async () => (await (await fetch(`${FAKE_URL}/__fake/counts`)).json()) as Counts;


/** What the site's server would say with a token: nothing is held and the form stands there, unless told otherwise. */
const FREE = { now: { kind: "form" }, refusal: null, nextAt: null, usual: 45, asked: true };
type State = Omit<typeof FREE, "now" | "refusal"> & { now: object; refusal: string | null };
/** Answers the two routes in the browser; `state` may be changed between two looks, and `sent` keeps every press. */
async function site(page: Page, first: Partial<State> = {}, press: { status: number; json: object } = { status: 202, json: { started: true } }) {
  const at = { state: { ...FREE, ...first } as State, press, sent: [] as unknown[], looks: 0 };
  await page.route(`**${STATE}`, (route) => {
    at.looks++;
    return route.fulfill({ json: at.state });
  });
  await page.route(`**${START}`, (route) => {
    at.sent.push(route.request().postDataJSON());
    return route.fulfill(at.press);
  });
  return at;
}
/** The page asks its state again when it comes back into view. */
const comeBack = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

/** Both themes: the accessibility scan and no sideways scroll of the page, on a phone at 320 px as well. */
async function scan(page: Page, what: string) {
  for (const scheme of ["light", "dark"]) {
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, scheme);
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), `${what}, ${scheme}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${what}, ${scheme}: sideways`).toBeLessThanOrEqual(0);
  }
  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
  const size = page.viewportSize()!;
  if (size.width !== 375) return;
  await page.setViewportSize({ width: 320, height: size.height }); // the narrowest phone
  expect(await page.evaluate(() => document.documentElement.scrollWidth), `${what}: sideways at 320 px`).toBeLessThanOrEqual(320);
  await page.setViewportSize(size);
}

test.beforeEach(async () => {
  await be("owner");
  await post("/__fake/reset");
});
test.afterEach(async () => {
  await be("owner");
  await post("/__fake/reset");
});

test("the list: the form on top, finished reports only, newest first; what did not finish is one closed line", async ({ page }) => {
  const { id } = await store(asked("Georgia", 20), { body: BODY });
  await store(asked("Secondland", 21, { topic: null, own_topic: "Rules for <b>small</b> banks" }), { status: "refused", reason: "plan_limit" });
  await store(asked("Thirdland", 22));
  await store(asked("Fourthland", 23), { body: BODY });
  await logIn(page);
  await page.goto("about:blank");
  await post("/__fake/counts");
  await (await page.context().request.get(LIST)).body();
  const c = await counts();
  expect([c.yahoo, c.nbg, c.french], "opening the list asks nothing outside").toEqual([0, 0, 0]);

  await site(page);
  await page.goto(LIST);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Research");
  const cards = page.getByTestId("issue-card");
  await expect(cards).toHaveText([`FourthlandSupervision${BODY.in_short[0].text}December 23, 2026`, `GeorgiaSupervision${BODY.in_short[0].text}December 20, 2026`]);
  await expect(cards.getByTestId("flag"), "a flag where the site has one").toHaveCount(1);
  expect((await page.getByTestId("research-form").boundingBox())!.y, "the form stands above the cards").toBeLessThan((await cards.first().boundingBox())!.y);
  await expect(tabs(page).getByRole("link"), "the list stands under its tab").toHaveText(ROW);
  await expect(tabs(page).locator('[aria-current="page"]')).toHaveText(["Research"]);
  await expect(page.getByRole("button", { name: "Delete" }), "no Delete to be seen").toHaveCount(0);
  await scan(page, "the list");

  const fold = page.getByTestId("research-fold");
  await expect(fold.getByText("The work stopped")).toBeHidden();
  await fold.getByText("2 earlier attempts did not finish").click();
  await expect(fold.getByRole("listitem")).toHaveText([/^Thirdland — SupervisionThe work stopped before the report was ready\. December 22, 2026Delete$/, `Secondland — Rules for <b>small</b> banks${LIMIT} December 21, 2026Delete`]);
  await scan(page, "the open fold");
  // every button is a full tap target on a phone
  for (const button of await fold.getByRole("button").all()) expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const third = page.getByRole("group", { name: "Thirdland — Supervision" });
  await third.getByRole("button", { name: "Delete" }).click();
  await expect(third).toContainText("Delete this attempt? This cannot be undone.");
  await third.getByRole("button", { name: "Delete attempt" }).click();
  await expect(fold.locator("summary"), "gone, and the other stays").toHaveText("1 earlier attempt did not finish");

  await cards.nth(1).click();
  await page.waitForURL((u) => u.pathname === `${LIST}/${id}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Georgia — Supervision");
  await expect(tabs(page).getByRole("link"), "one report: the same row").toHaveText(ROW);
  await expect(tabs(page).locator('[aria-current="page"]'), "one report stands under the Research tab").toHaveText(["Research"]);
});

// The owner's order of 2026-12-28 (PLAN-0016, deviations): the tab now, before the first report — Regulatory → Radar,
// Newsletter, Research, the owner's alone.
for (const [width, height, mobile] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`the Research tab, ${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });

    test(`the owner's Regulatory row at ${width} px is Radar, Newsletter, Research, and the tab opens the list`, async ({ page }) => {
      await logIn(page);
      await page.goto("/regulatory/radar");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Radar");
      await expect(tabs(page), "one row of tabs").toHaveCount(1);
      await expect(tabs(page).getByRole("link")).toHaveText(ROW);
      await expect(tabs(page).locator('[aria-current="page"]')).toHaveText(["Radar"]);
      const tab = tabs(page).getByRole("link", { name: "Research" });
      await expect(tab).toHaveAttribute("href", LIST);
      await tab.click();
      await page.waitForURL((u) => u.pathname === LIST);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Research");
      await expect(tabs(page).getByRole("link")).toHaveText(ROW);
      await expect(tabs(page).locator('[aria-current="page"]')).toHaveText(["Research"]);
      await expect(page.locator('nav[aria-label="Sections"]:visible').locator('[aria-current="page"]'), "the current section").toHaveText(["Regulatory"]);
      // the three segments stand whole inside the one track, each a full tap target on a phone, and nothing scrolls sideways
      const row = await tabs(page).evaluate((nav) => {
        const track = nav.querySelector("[data-pill-row]")!.getBoundingClientRect();
        return [...nav.querySelectorAll("a")].map((a) => {
          const b = a.getBoundingClientRect();
          return { name: a.textContent, height: b.height, inside: b.left >= track.left && b.right <= track.right + 1 && b.left >= 0 && b.right <= document.documentElement.clientWidth, whole: a.scrollWidth <= a.clientWidth };
        });
      });
      expect(row).toEqual(ROW.map((name) => ({ name, height: mobile ? 44 : 36, inside: true, whole: true })));
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "sideways").toBeLessThanOrEqual(0);
      await expect(page.getByRole("button", { name: /delete|try again/i }), "nothing stored: nothing to delete or to try again").toHaveCount(0);
    });

    test(`a viewer and an account without a role at ${width} px: no Research tab, no row, and its address is not found`, async ({ page }) => {
      test.setTimeout(90_000);
      await logIn(page);
      for (const role of ["viewer", "none"] as const) {
        await be(role);
        for (const address of [LIST, `${LIST}/1`]) {
          const answer = await page.goto(address);
          await expect(page.getByText("could not be found"), `${role} ${address}`).toBeVisible();
          expect(await answer!.text(), `${role} ${address}: not to be indexed`).toMatch(/<meta name="robots" content="noindex"/);
          await expect(tabs(page), `${role} ${address}: no row of tabs`).toHaveCount(0);
          await expect(page.getByText("Research", { exact: false }), `${role} ${address}: the tab's name is nowhere`).toHaveCount(0);
          await expect(page.locator(`a[href^="${LIST}"]`), `${role} ${address}: no link to it`).toHaveCount(0);
        }
        // a page the reader does see: the menu around it holds nothing of the tab, on screen or in the answer as it left the server
        await page.goto("/markets");
        await expect(page.getByTestId("skeleton")).toHaveCount(0, { timeout: 30_000 });
        await expect(page.locator(`a[href^="${LIST}"]`), `${role} /markets: no link to it`).toHaveCount(0);
        await expect(page.getByRole("link", { name: "Research", exact: true }), `${role} /markets: no tab`).toHaveCount(0);
        const body = await (await page.context().request.get("/markets")).text();
        expect(body.match(/[">](?:Research|Newsletter|Regulatory|Radar)(?=[\\"<])|\/regulatory\/research/g) ?? [], `${role} /markets: no hidden name or address in the answer`).toEqual([]);
      }
    });
  });
}

const NO_BAR = 'nav[aria-label="Sections"] { visibility: hidden !important; }';

/** The page in both themes; `whole`: from top to end, without a phone's fixed menu bar, which would stand across the text. */
async function pictures(page: Page, name: string, width: number, whole = false) {
  const style = whole && width < 640 ? NO_BAR : "";
  for (const scheme of ["light", "dark"]) {
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, scheme);
    await page.screenshot({ path: `test-results/screens/research-${name}-${scheme}-${width}.png`, fullPage: whole, style, animations: "disabled" });
  }
  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
}
const panel = (page: Page) => page.getByTestId("research-source-panel");

for (const [width, height, mobile] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`the report, ${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile ? 2 : 1 });

    test(`a clean report at ${width} px: its parts and nothing else, the numbers open the quotations, the sections stand beside it`, async ({ page }) => {
      test.setTimeout(120_000);
      const { id } = await store(asked("Meridia", 20, { topic: "resolution" }), { body: BODY });
      await logIn(page);
      const outside: string[] = [];
      page.on("request", (r) => outside.push(r.url()));
      await page.goto(`${LIST}/${id}`);
      const report = page.getByTestId("research-report");
      await expect(page.getByRole("heading", { level: 2 })).toHaveText(["In short", "At a glance", ...BODY.sections.map((x) => x.heading), "Sources"]);
      await expect(page.getByTestId("research-date")).toHaveText("December 20, 2026");
      await expect(page.getByRole("table")).toHaveCount(3);
      await expect(report.locator("> :last-child")).toHaveText(BODY.not_covered);
      const links = await report.locator('a[href^="http"]').evaluateAll((as) => as.map((x) => [x.getAttribute("href")!.slice(0, 8), x.getAttribute("target"), x.getAttribute("rel")].join(" ")));
      expect(new Set(links)).toEqual(new Set(["https:// _blank noopener noreferrer"]));
      // the answer as it left the server holds nothing of the record, the methods or an id
      const sent = await (await page.context().request.get(`${LIST}/${id}`)).text();
      expect(sent).toContain("The regime has been used once");
      expect(sent).not.toMatch(/RECORD ONLY|record-only|report-editor|rests_on|not_found|left_out/);
      await scan(page, `the report at ${width} px`);

      // the number: a line does not grow for it, a finger has 44 px, and a tap on a number is that number's
      const numbers = page.getByTestId("research-in-short").getByRole("button");
      const rows = await page.getByTestId("research-section").locator("p").first().evaluate((el) => el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight));
      expect(Math.abs(rows - Math.round(rows)), "every line has the same height").toBeLessThan(0.05);
      const all = report.getByRole("button", { name: /^Sources? \d/ });
      const areas = await all.evaluateAll((els) => els.map((el) => {
        const c = getComputedStyle(el, "::after");
        const word = [...el.previousElementSibling!.getClientRects()].at(-1)!;
        return { wide: parseFloat(c.width), high: parseFloat(c.height), gap: Math.abs(el.getBoundingClientRect().left - word.right) };
      }));
      expect(areas.filter((x) => Math.min(x.high, x.wide) < (mobile ? 44 : 24) - 0.1), "areas too small").toEqual([]);
      expect(areas.filter((x) => x.gap > 4), "right at the word: no gap, never on a line of their own").toEqual([]);
      const wrong: string[] = [];
      for (const one of await all.all()) {
        await (mobile ? one.tap() : one.click());
        if ((await one.getAttribute("aria-expanded")) !== "true") wrong.push((await one.getAttribute("aria-label"))!);
        await page.keyboard.press("Escape");
      }
      expect(wrong, "numbers whose tap opened something else").toEqual([]);

      const press = (i: number) => (mobile ? numbers.nth(i).tap() : numbers.nth(i).click());
      await numbers.first().scrollIntoViewIfNeeded();
      await press(0);
      await expect(panel(page)).toHaveCount(1);
      await expect(panel(page).getByTestId("research-original").first()).toContainText("La Banque centrale de Meridia est l’autorité de résolution.");
      await expect(panel(page).getByTestId("research-translation").first()).toContainText("The Central Bank of Meridia is the resolution authority.");
      await expect(panel(page)).toContainText("Article 4");
      await expect(panel(page), "both sources of the sentence").toContainText("Organic Law on the Central Bank of Meridia");
      await expect(panel(page).getByRole("link", { name: "Open the document" }).first()).toHaveAttribute("href", "https://lois.gouv.meridia.example/banques/resolution");
      const box = (await panel(page).boundingBox())!;
      expect(box.x, "whole on the screen").toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      await scan(page, `an open source at ${width} px`);
      await pictures(page, "source", width);
      await page.keyboard.press("Escape");
      await press(1);
      await expect(panel(page)).toHaveCount(1);
      await press(0); // it stands above the open panel
      await expect(panel(page), "one is open at a time").toHaveCount(1);
      await expect(panel(page)).toContainText("Organic Law on the Central Bank of Meridia");
      await page.keyboard.press("Escape");
      await press(1);
      await expect(panel(page)).not.toContainText("Organic Law on the Central Bank of Meridia");
      await page.keyboard.press("Escape");
      await expect(panel(page)).toHaveCount(0);
      await expect(numbers.nth(1)).toBeFocused();
      // by keyboard: open, on to its link, and past it
      await page.keyboard.press("Enter");
      await page.keyboard.press("Tab");
      await expect(panel(page).getByRole("link").first()).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(panel(page), "the keyboard moved on").toHaveCount(0);
      // in a table the panel is not cut by the table's own frame
      const inTable = page.getByRole("table").last().getByRole("button").last();
      await inTable.scrollIntoViewIfNeeded();
      await (mobile ? inTable.tap() : inTable.click());
      const open = await panel(page).evaluate((el) => {
        const b = el.getBoundingClientRect();
        return { left: b.left, right: b.right, whole: [[b.left + 8, b.top + 8], [b.right - 8, b.bottom - 8]].map(([x, y]) => el.contains(document.elementFromPoint(x, y))) };
      });
      expect(open.whole, "both corners can be seen").toEqual([true, true]);
      expect(open.left).toBeGreaterThanOrEqual(0);
      expect(open.right).toBeLessThanOrEqual(width);
      await (mobile ? page.getByRole("heading", { level: 1 }).tap() : page.getByRole("heading", { level: 1 }).click());
      await expect(panel(page), "a tap outside").toHaveCount(0);

      // the sections: beside the text and in view on a computer, one button on a phone; a jump lands in the open
      const list = page.getByTestId("research-sections");
      const button = list.getByRole("button", { name: "Sections" });
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await expect(list.locator("[aria-current]"), "at the title: the first one").toHaveText(["In short"]);
      await pictures(page, "report-top", width);
      if (mobile) {
        await expect(list.getByRole("link").first()).toBeHidden();
        await button.tap();
        await scan(page, "the open list of sections");
        await pictures(page, "sections-open", width);
        await page.keyboard.press("Escape");
        await expect(button).toBeFocused();
        await expect(button).toHaveAttribute("aria-expanded", "false");
        await button.tap();
      } else {
        const line = await report.locator("section p").first().evaluate((p) => {
          const words = document.createRange();
          words.selectNodeContents(p);
          return (p.textContent!.length / p.getBoundingClientRect().height) * parseFloat(getComputedStyle(p).lineHeight);
        });
        console.log(`research: ${line.toFixed(0)} characters a line`);
        expect(line, "a comfortable column").toBeGreaterThan(60);
        expect(line).toBeLessThan(80);
        await expect(button).toBeHidden();
      }
      await expect(list.getByRole("link")).toHaveText(["In short", "At a glance", ...BODY.sections.map((x) => x.heading), "Sources"]);
      const middle = BODY.sections[4].heading;
      const jump = list.getByRole("link", { name: middle });
      await (mobile ? jump.tap() : jump.click());
      const heading = page.getByRole("heading", { level: 2, name: middle });
      await expect(heading).toBeInViewport();
      const cover = mobile ? (await button.boundingBox())! : (await page.locator("body > header").boundingBox())!;
      await expect.poll(async () => (await heading.boundingBox())!.y, { message: "below what is fixed on top" }).toBeGreaterThanOrEqual(cover.y + cover.height);
      await expect(list.locator("[aria-current]")).toHaveText([middle]);
      if (mobile) await expect(list.getByRole("link").first(), "the list has closed").toBeHidden();
      else await expect(list.getByRole("link").first(), "the list stays in view").toBeInViewport();
      if (!mobile) await page.mouse.move(5, 400); // the pointer rests on no section
      await pictures(page, "report-middle", width);
      await page.getByTestId("research-sources").evaluate((el) => window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 100, behavior: "instant" }));
      await expect(list.locator("[aria-current]"), "it follows the reader").toHaveText(["Sources"]);
      if (!mobile) {
        // a window so tall that the page ends before the last heading comes up
        await page.setViewportSize({ width, height: 2000 });
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
        await expect(list.locator("[aria-current]")).toHaveText(["In short"]);
        await list.getByRole("link", { name: "Sources" }).click();
        await expect(list.locator("[aria-current]"), "in a tall window").toHaveText(["Sources"]);
        await page.setViewportSize({ width, height });
      }
      const site = new URL(page.url()).origin;
      expect(outside.filter((url) => /^https?:/.test(url) && !url.startsWith(site) && !url.startsWith(FAKE_URL)), "no address outside the site").toEqual([]);
    });
  });
}

test("on paper as the newsletter: A4, light, no button or menu, plain numbers, no address", async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false, deviceScaleFactor: 2 });
  const { id } = await store(asked("Meridia", 20, { topic: "resolution" }), { body: BODY });
  await logIn(page);
  await page.goto(`${LIST}/${id}`);
  await expect(page.getByRole("button", { name: "Save as PDF", exact: true })).toBeVisible();
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; }); // the paper is light whatever the screen shows
  const pdf = await page.pdf({ path: "test-results/screens/research-report.pdf", format: "A4" });
  const sheets = pdf.toString("latin1").match(/\/Type\s*\/Page(?![a-zA-Z])/g)?.length ?? 0;
  console.log(`research on paper: ${sheets} A4 pages`);
  expect(sheets).toBeGreaterThanOrEqual(2);
  expect(sheets, "a report of 1,000 words").toBeLessThanOrEqual(5);
  await page.emulateMedia({ media: "print" });
  for (const gone of [page.locator("body > header"), page.locator("nav"), page.getByRole("button", { name: /save|delete|sections/i }), page.getByRole("link", { name: "All reports" })]) await expect(gone.locator("visible=true")).toHaveCount(0);
  const look = await page.getByTestId("research-report").evaluate((el) => ({
    paper: getComputedStyle(document.body).backgroundColor,
    ink: getComputedStyle(el.querySelector("section p")!).color,
    addresses: [...new Set([...el.querySelectorAll('a[href^="https:"]')].map((x) => getComputedStyle(x, "::after").content))],
    numbers: [...new Set([...el.querySelectorAll('[data-testid="research-section"] p button')].map((x) => [getComputedStyle(x).color, getComputedStyle(x).backgroundColor, getComputedStyle(x).borderTopWidth].join(" ")))],
    rows: [...new Set([...el.querySelectorAll("tr")].map((x) => getComputedStyle(x).breakInside))],
  }));
  expect(look).toEqual({ paper: "rgb(255, 255, 255)", ink: "rgb(21, 24, 30)", addresses: ["none"], numbers: ["rgb(21, 24, 30) rgba(0, 0, 0, 0) 0px"], rows: ["avoid"] });
  await page.setViewportSize({ width: 703, height: 1032 }); // the sheet without its margins, as for the newsletter
  expect(await page.evaluate(() => document.documentElement.scrollWidth), "nothing wider than the sheet").toBeLessThanOrEqual(703);
  await page.screenshot({ path: "test-results/screens/research-report-print.png", animations: "disabled" });
  await page.close();
});

test("a report of the first form: it has no page, stands in the closed line, and Delete works", async ({ page }) => {
  const { id } = await store(asked("Sampleland", 20), { body: FIRST_FORM });
  await logIn(page);
  await site(page);
  await page.goto(LIST);
  await expect(page.getByTestId("issue-card")).toHaveCount(0);
  await expect(page.getByTestId("research-form")).toBeVisible();
  const fold = page.getByTestId("research-fold");
  await fold.getByText("1 earlier report is no longer shown").click();
  await expect(fold).toContainText("Made with the first form of the report, which is no longer shown.");
  expect(await (await page.context().request.get(`${LIST}/${id}`)).text()).toContain("could not be found");
  await fold.getByRole("button", { name: "Delete" }).click();
  await fold.getByRole("button", { name: "Delete report" }).click();
  await expect(fold).toHaveCount(0);
});

for (const [width, height, mobile] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`from the form to the report, ${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile ? 2 : 1 });

    test(`one press at ${width} px: the form, the live card, the report`, async ({ page }) => {
      test.setTimeout(120_000);
      await logIn(page);
      const at = await site(page);
      await page.goto(LIST);
      const form = page.getByTestId("research-form");
      await expect(page.getByTestId("research-empty")).toHaveText("Your reports will appear here.");
      await expect(page.getByTestId("research-when")).toHaveText("Usually ready in about 45 minutes. You can leave the page.");
      await expect(form.getByRole("button", { name: /research|save|start/i }), "one button").toHaveText(["Start research"]);
      await expect(form, "a choice with one option is not shown").not.toContainText(/mode|language|(?<!Banking Sector )overview|english/i);
      await expect(form).toContainText("What you type is sent to a web search. Write nothing private.");
      const [country, topic, focus] = [form.getByLabel("Country"), form.getByRole("combobox", { name: "Topic" }), form.getByLabel("What interests me most")];
      const boxes = await Promise.all([country, topic].map(async (x) => (await x.boundingBox())!));
      expect(Math.abs(boxes[0].y - boxes[1].y) < 2, "side by side on a computer, one under the other on a phone").toBe(!mobile);
      if (!mobile) {
        const button = (await form.getByRole("button", { name: "Start research" }).boundingBox())!;
        expect(button.y + button.height, "compact: the button is in the first view").toBeLessThan(560);
      }
      await pictures(page, "form", width);

      // an empty country: nothing is sent
      await form.getByRole("button", { name: "Start research" }).click();
      await expect(form.getByRole("alert")).toHaveText("Name a country.");
      expect(at.sent).toEqual([]);
      await country.fill("Georgia");
      await expect(form.getByRole("alert"), "an answered complaint goes").toHaveCount(0);
      await page.keyboard.press("Enter"); // takes the country and closes its list (e2e/research-country.spec.ts)
      await expect(form.getByRole("option")).toHaveCount(0);

      // the topic: an example fills it and starts nothing; the list by keyboard and by touch; anything can be typed
      await form.getByRole("button", { name: "Open banking" }).click();
      await expect(topic).toHaveValue("Open banking");
      await topic.fill("");
      const names = form.getByRole("option");
      await expect(names).toHaveText(["Banking Sector Overview", "Resolution", "Supervision", "Deposit insurance", "Emergency liquidity", "Crypto", "Payments", "AML"]);
      await scan(page, `the open list of topics at ${width} px`);
      await pictures(page, "topics", width);
      await topic.pressSequentially("su");
      await expect(names).toHaveText(["Supervision", "Deposit insurance"]);
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("ArrowDown");
      await expect(topic).toHaveAttribute("aria-activedescendant", (await names.nth(1).getAttribute("id"))!);
      await page.keyboard.press("Enter");
      await expect(topic).toHaveValue("Deposit insurance");
      await expect(names).toHaveCount(0);
      expect(at.sent, "Enter in the list takes a name and sends nothing").toEqual([]);
      await topic.fill("Resol");
      await (mobile ? names.first().tap() : names.first().click());
      await expect(topic).toHaveValue("Resolution");
      await topic.fill("How banks are resolved");
      await expect(form.getByRole("listbox")).toBeHidden();
      const one = (await focus.boundingBox())!.height;
      await focus.fill("Who decides that a bank has failed, on what conditions, and which tools has the National Bank used so far? Who pays into the resolution fund, how much stands in it today, and what happens when it is empty and a bank fails?");
      expect((await focus.boundingBox())!.height, "one line that grows").toBeGreaterThan(one);
      await scan(page, `the form at ${width} px`);
      await pictures(page, "form-filled", width);

      // one press: the live card stands in the form's place
      await form.getByRole("button", { name: "Start research" }).click();
      const card = page.getByTestId("research-running");
      await expect(card.getByRole("heading")).toHaveText("Georgia — How banks are resolved");
      expect(at.sent).toEqual([{ country: "Georgia", topic: "How banks are resolved", focus: expect.stringContaining("Who decides") }]);
      await expect(form).toHaveCount(0);
      const steps = page.getByTestId("research-steps").getByRole("listitem");
      await expect(steps).toHaveText(["Planning", "Reading", "Second round", "Checking", "Writing", "Ready"]);
      await expect(card.locator('[aria-current="step"]')).toHaveText("Planning");

      // the state is the server's: the run reads, the owner leaves and comes back, GitHub does not answer once
      const since = new Date(Date.now() - 12 * 60_000 - 5_000).toISOString();
      const now = (stage: string | null) => ({ kind: "running", title: "Georgia — How banks are resolved", since, stage });
      at.state = { ...FREE, now: now("reading"), refusal: "Another report is being made." };
      await store(asked("Georgia", 29, { topic: null, own_topic: "How banks are resolved", created_at: since }));
      await page.reload();
      await expect(steps).toHaveText(["Planning (done)", "Reading", "Second round", "Checking", "Writing", "Ready"]);
      await expect(page.getByTestId("research-time")).toHaveText("12 min so far, usually about 45");
      await expect(page.locator("body")).not.toContainText("00000000-0000");
      await scan(page, `the live card at ${width} px`);
      await pictures(page, "running", width);
      at.state = { ...at.state, now: now(null), asked: false };
      await comeBack(page);
      await expect(page.getByTestId("research-note")).toContainText("could not be read just now");
      await expect(card.locator('[aria-current="step"]'), "the last known step stays").toHaveText("Reading");
      at.state = { ...at.state, now: now("checking"), asked: true };
      await comeBack(page);
      await expect(card.locator('[aria-current="step"]')).toHaveText("Checking");
      await expect(page.getByTestId("research-note")).toHaveCount(0);

      // ready: one tap opens it, and the form is open again
      const { id } = await store(asked("Georgia", 29, { topic: "resolution", created_at: new Date().toISOString() }), { body: BODY });
      await store(asked("Kazakhstan", 19, { topic: "payments" }), { body: BODY });
      await store(asked("Meridia", 18, { topic: null, own_topic: "Who pays when a bank fails" }), { body: BODY });
      at.state = { ...FREE, now: { kind: "ready", title: "Georgia — Resolution", href: `${LIST}/${id}` } };
      await comeBack(page);
      const ready = page.getByTestId("research-ready");
      await expect(ready).toContainText("Your report is ready.");
      await expect(form).toBeVisible();
      await expect(page.getByTestId("issue-card"), "the list is read again by itself").toHaveCount(3);
      await scan(page, `the ready card at ${width} px`);
      await pictures(page, "ready", width);
      at.state = FREE;
      await page.reload(); // the state of the server's own first answer: ready still, then the form alone
      await expect(ready).toHaveCount(0);
      await pictures(page, "list", width, true);
      at.state = { ...FREE, now: { kind: "ready", title: "Georgia — Resolution", href: `${LIST}/${id}` } };
      await comeBack(page);
      await ready.getByRole("link", { name: "Open the report" }).click();
      await page.waitForURL((u) => u.pathname === `${LIST}/${id}`);
    });

    test(`it failed at ${width} px: the reason, one button, and the same request goes again`, async ({ page }) => {
      await store(asked("Armenia", 18), { body: BODY });
      await store(asked("Uzbekistan", 19));
      await store(asked("Uzbekistan", 20), { status: "refused", reason: "plan_limit" });
      const { request } = await store(asked("Georgia", 21, { topic: "resolution" }), { status: "refused", reason: "no_answer" });
      await logIn(page);
      const failed = { now: { kind: "failed", request, title: "Georgia — Resolution", reason: "Most of the main questions stayed open, or a part of the work stopped early, so there is no report." } };
      const at = await site(page, failed);
      await page.goto(LIST);
      const card = page.getByTestId("research-failed");
      await expect(card).toHaveText(`Georgia — Resolution${failed.now.reason}Try againStarts the same report anew.Delete`);
      const [again, away] = await Promise.all(["Try again", "Delete"].map(async (name) => (await card.getByRole("button", { name }).boundingBox())!));
      expect(away.y, "Delete lies below Try again").toBeGreaterThanOrEqual(again.y + again.height);
      await expect(page.getByTestId("research-form"), "the form is open").toBeVisible();
      await expect(page.getByTestId("research-fold").locator("summary"), "the newest attempt is not in it").toHaveText("2 earlier attempts did not finish");
      await scan(page, `a failed attempt at ${width} px`);
      await pictures(page, "failed", width, true);

      // nothing can start: both buttons are off and say when
      at.state = { ...at.state, refusal: "Today's reports are used up. The next can start after midnight." };
      await comeBack(page);
      await expect(page.getByTestId("research-when")).toHaveText("Today's reports are used up. The next can start after midnight.");
      for (const name of ["Start research", "Try again"]) await expect(page.getByRole("button", { name })).toBeDisabled();
      await scan(page, `nothing can start at ${width} px`);
      await pictures(page, "held", width);
      at.state = { ...FREE, ...failed };
      await comeBack(page);

      // refused at the press, then accepted
      at.press = { status: 429, json: { error: "Two reports start at least 15 minutes apart. The next can start at 16:01." } };
      await card.getByRole("button", { name: "Try again" }).click();
      await expect(card.getByRole("alert")).toHaveText("Two reports start at least 15 minutes apart. The next can start at 16:01.");
      at.press = { status: 202, json: { started: true, unsure: "GitHub did not answer, so it is not yet known whether the work has started." } };
      await card.getByRole("button", { name: "Try again" }).click();
      await expect(page.getByTestId("research-running").getByRole("heading")).toHaveText("Georgia — Resolution");
      await expect(page.getByTestId("research-note")).toContainText("not yet known");
      expect(at.sent, "the same request, nothing filled in").toEqual([{ again: request }, { again: request }]);
    });
  });
}

test("a site that cannot start says so at the button, and its own routes agree", async ({ page }) => {
  await logIn(page);
  await page.goto(LIST);
  await expect(page.getByTestId("research-when"), "the route itself").toHaveText("Start is not set up on this site.");
  await expect(page.getByRole("button", { name: "Start research" })).toBeDisabled();
  const direct = async (data: object) => { const r = await page.context().request.post(START, { data }); return [r.status(), await r.json()]; };
  expect(await direct({ country: "", topic: "aml" })).toEqual([400, { error: "Name a country." }]);
  expect(await direct({ country: "Georgia", topic: "aml", mode: "probe" })).toEqual([400, { error: "The request could not be read." }]);
  expect(await direct({ country: "Sampleland", topic: "aml" }), "not in the list").toEqual([400, { error: "No country found. Check the spelling." }]);
  expect(await direct({ country: "Georgia", topic: "aml" })).toEqual([503, { error: "Start is not set up on this site." }]);
  await page.reload();
  await expect(page.getByTestId("research-empty"), "nothing was stored").toHaveText("Your reports will appear here.");
});

test("viewer not found: neither page nor route says a word of Research, and the tables are not even asked", async ({ page, context }) => {
  test.setTimeout(90_000);
  const { id } = await store(asked("Sampleland", 20), { body: BODY });
  await logIn(page);
  await page.goto("about:blank");
  for (const role of ["viewer", "none"] as const) {
    await be(role);
    for (const address of [LIST, `${LIST}/${id}`]) {
      await post("/__fake/counts");
      const body = await (await context.request.get(address)).text();
      expect(Object.keys((await counts()).detail).filter((shape) => shape.includes("research")), `${role} ${address}: no read`).toEqual([]);
      expect(body, `${role} ${address}`).toContain("could not be found");
      for (const word of ["Research", "New report", "Start research", "Sampleland", "Meridia"]) expect(body, `${role} ${address}: "${word}"`).not.toContain(word);
    }
    await post("/__fake/counts");
    const answer = await context.request.post(START, { data: { country: "Sampleland", topic: "aml" } });
    expect([answer.status(), Object.keys((await counts()).detail).filter((shape) => shape.includes("research"))], role).toEqual([404, []]);
  }
});

test("delete: a report goes with its request after a confirmation, from its own page", async ({ page }) => {
  test.setTimeout(90_000);
  const { id } = await store(asked("Firstland", 20), { body: BODY });
  await store(asked("Secondland", 21), { body: BODY });
  await logIn(page);
  await page.goto(`${LIST}/${id}`);
  const actions = page.getByTestId("research-delete");
  await actions.getByRole("button", { name: "Delete" }).click();
  await expect(actions).toContainText("Delete this report? This cannot be undone.");
  await scan(page, "the confirmation of a delete");
  await actions.getByRole("button", { name: "Keep" }).click();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 }), "kept").toHaveText("Firstland — Supervision");
  await actions.getByRole("button", { name: "Delete" }).click();
  await actions.getByRole("button", { name: "Delete report" }).click();
  await page.waitForURL((u) => u.pathname === LIST);
  await expect(page.getByTestId("issue-card")).toHaveCount(1);
  await expect(page.getByTestId("issue-card")).toContainText("Secondland");
  expect(await (await page.context().request.get(`${LIST}/${id}`)).text(), "its address").toContain("could not be found");
});

test("delete: the only attempt, which failed, goes from its own card and leaves the empty page", async ({ page }) => {
  await store(asked("Sampleland", 20), { status: "refused", reason: "no_answer" });
  await logIn(page);
  await page.goto(LIST);
  const card = page.getByTestId("research-failed");
  await expect(card).toContainText("Sampleland — Supervision");
  await card.getByRole("button", { name: "Delete" }).click();
  await expect(card).toContainText("Delete this attempt? This cannot be undone.");
  await scan(page, "the confirmation on a failed attempt");
  await card.getByRole("button", { name: "Delete attempt" }).click();
  await expect(card).toHaveCount(0);
  await expect(page.getByTestId("research-form")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("research-empty")).toHaveText("Your reports will appear here.");
  await expect(card).toHaveCount(0);
  await expect(page.getByTestId("research-fold")).toHaveCount(0);
});

test("a viewer's start and delete are not found, and nothing is read or deleted", async ({ page, context }) => {
  const { request } = await store(asked("Sampleland", 20));
  await logIn(page);
  await page.goto("about:blank");
  for (const role of ["viewer", "none"] as const) {
    await be(role);
    await post("/__fake/counts");
    const answers = [
      await context.request.get(STATE), await context.request.post(START, { data: { again: request } }),
      await context.request.post(DELETE, { data: { request } }), await context.request.get(DELETE),
    ];
    for (const answer of answers) expect([answer.status(), await answer.json()], role).toEqual([404, { error: "Not found." }]);
    expect(Object.keys((await counts()).detail).filter((shape) => shape.includes("research")), role).toEqual([]);
  }
  await be("owner");
  await page.goto(LIST);
  await expect(page.getByTestId("research-failed"), "still stored").toContainText("Sampleland");
});

// The files are what the real code stores for made-up runs that did not go to their end (tests/test_research_keep_everything.py)
for (const [way, says] of [["left-out", "7 of the 13 statements found"], ["not-reviewed", "had no second look by a reviewer"], ["no-text", "No text was written"], ["one-language", "There is no Georgian text"]]) {
  test(`a run that did not go to its end is shown as a partial report: ${way}`, async ({ page }) => {
    const body = JSON.parse(readFileSync(path.resolve(__dirname, `../tests/fixtures/research-kept-${way}.json`), "utf-8")) as object;
    const { id } = await store(asked("Sampleland", 30), { body });
    await logIn(page);
    await site(page);
    await page.goto(LIST);
    await expect(page.getByTestId("issue-card")).toContainText("Partial report");
    for (const width of [375, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${LIST}/${id}`);
      await expect(page.getByTestId("research-partial")).toContainText(says);
      if (way === "not-reviewed") await expect(page.getByTestId("research-not-reviewed").first()).toBeVisible();
      if (way === "no-text") {
        await expect(page.getByTestId("research-statement").first().getByRole("link")).toHaveAttribute("href", /^https:/);
        await page.getByTestId("research-statement").first().getByRole("button").click();
        await expect(page.getByTestId("research-source-panel")).toBeVisible();
        await page.keyboard.press("Escape");
      }
      await scan(page, `${way} at ${width}`);
      await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); window.scrollTo(0, 0); });
      await pictures(page, `kept-${way}`, width, true);
    }
  });
}

test("the run of 30 December by its numbers: press at its sentences, and what no sentence uses in a closed list", async ({ page }) => {
  test.setTimeout(120_000); // a long page: four scans and four pictures at each width
  const body = JSON.parse(readFileSync(path.resolve(__dirname, "../tests/fixtures/research-kept-press.json"), "utf-8")) as object;
  const { id } = await store(asked("Sampleland", 30), { body });
  await logIn(page);
  await site(page);
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${LIST}/${id}`);
    await expect(page.getByTestId("research-partial")).toHaveCount(0);
    await expect(page.getByTestId("research-press-only").first()).toBeVisible();
    const also = page.getByTestId("research-also-found");
    await expect(also.getByRole("heading", { level: 2 })).toHaveText("Also found (19)");
    await expect(also.getByTestId("research-statement").first()).toBeHidden();
    await scan(page, `press, closed, at ${width}`);
    await pictures(page, "kept-press", width, true);
    await also.locator("summary").click();
    await expect(also.getByTestId("research-statement").last()).toBeVisible();
    await scan(page, `press, open, at ${width}`);
    await page.evaluate(() => window.scrollTo(0, 0));
    await pictures(page, "kept-press-open", width, true);
    await also.locator("summary").click();
    await page.emulateMedia({ media: "print" });
    await expect(also.getByTestId("research-statement").last(), "the paper has the closed list too").toBeVisible();
    await page.emulateMedia({ media: "screen" });
  }
});

test("before the tables exist everything fails closed: an empty list, not found, and a form that starts nothing", async ({ page, context }) => {
  await store(asked("Sampleland", 20), { body: BODY });
  await post("/__fake/research?missing=1");
  await logIn(page);
  await page.goto(LIST);
  await expect(page.getByTestId("research-empty")).toHaveText("No report can be shown: the stored reports could not be read.");
  await expect(page.getByTestId("research-form")).toBeVisible();
  const state = await context.request.get(STATE);
  expect([state.status(), await state.json()]).toEqual([502, { error: "The stored requests could not be read." }]);
  for (const address of [`${LIST}/1`, `${LIST}/999`, `${LIST}/abc`, `${LIST}/1%20or%201=1`]) {
    const body = await (await context.request.get(address)).text();
    expect(body, address).toContain("could not be found");
    expect(body, address).not.toContain("PGRST205");
    expect(body, address).not.toContain("schema cache");
  }
});
