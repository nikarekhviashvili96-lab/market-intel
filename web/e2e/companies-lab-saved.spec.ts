// "Save my case" and "My valuations" in the browser (SPEC-0027 REQ-2729; D-772 point 2), on the INVENTED company ZZFORG with the fake database.
// The calculation is answered here with what the real engine said (tests/fixtures/valuation-lab-sample.json). No real database, no outside address.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { forPage } from "../lib/companies/valuation-service";
import { FAKE_URL } from "./fake-supabase";
import { logIn } from "./session";

const SAMPLE = JSON.parse(readFileSync(path.resolve(__dirname, "../tests/fixtures/valuation-lab-sample.json"), "utf8")) as { whole: object };
const LAB = "/companies/ZZFORG/valuation";
const tell = (what: string) => fetch(`${FAKE_URL}/__fake/${what}`, { method: "POST" });

/** What was asked of the calculation, in order. */
async function service(page: Page): Promise<{ mine: object }[]> {
  const asked: { mine: object }[] = [];
  await page.route("**/api/companies/valuation", (route) => {
    asked.push(route.request().postDataJSON() as { mine: object });
    return route.fulfill({ json: forPage(structuredClone(SAMPLE.whole)) });
  });
  return asked;
}
const ready = (page: Page) => expect(page.getByTestId("lab")).toHaveAttribute("data-phase", "ready");
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
async function generate(page: Page, search: string) {
  await page.goto(LAB + search);
  await page.getByTestId("lab-start").click();
  await ready(page);
}
async function save(page: Page, name: string) {
  await button(page, "Save my case").click();
  await page.getByLabel("Name").fill(name);
  await button(page, "Save").click();
  await expect(page.getByTestId("lab-save")).toHaveCount(0);
}
async function look(page: Page, name: string) {
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    await page.evaluate(() => Promise.allSettled(document.getAnimations().map((one) => one.finished)));
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${name}, ${theme}: sideways`).toBeLessThanOrEqual(0);
    const small = await page.evaluate(() => [...document.querySelectorAll("[data-testid=lab-mine] :is(button, summary), [data-testid=lab-save] :is(button, input), header button")].flatMap((el) => {
      const box = el.getBoundingClientRect();
      return el.checkVisibility() && (box.height < 43.5 || box.width < 43.5) ? [`${el.textContent} ${Math.round(box.width)}x${Math.round(box.height)}`] : [];
    }));
    if (page.viewportSize()!.width < 640) expect(small, `${name}, ${theme}: small`).toEqual([]);
    const axe = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), `${name}, ${theme}`).toEqual([]);
  }
  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
}

test.beforeEach(async ({ page }) => {
  await tell("reset?quiet=1");
  await tell("today?role=owner&quiet=1");
  await tell("compare");
  await page.route("**/_next/image?*", (route) => route.abort());
  await logIn(page);
});
test.afterAll(() => tell("reset").then(() => undefined));

for (const width of [375, 1440]) {
  test(`save, save again, come back another day, open, put away and bring back, at ${width} px`, async ({ page }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
    await tell("saved");
    const asked = await service(page);
    await page.goto(LAB);
    await expect(page.getByTestId("lab-mine")).toContainText("Nothing saved yet.");
    await generate(page, "?growth_base=12");
    await button(page, "Save my case").click();
    await look(page, "the form");
    await button(page, "Cancel").click();
    await save(page, "Steady growth");
    await expect(page.getByTestId("lab-opened")).toContainText(/Steady growth\s*Nothing has changed since/);
    // the address holds the case's id and no name
    await expect(page).toHaveURL(/growth_base=12&saved=[0-9a-f-]{36}$|\?saved=[0-9a-f-]{36}&growth_base=12$/);
    const first = page.url();
    await save(page, "Steady growth"); // the name of the open case stands in the form; saved again it is a second version
    await expect.poll(() => page.url()).not.toBe(first);

    // another day: another close, and a newer report with other cash
    await tell("saved?price=210.55&cash=1500");
    asked.length = 0;
    await page.goto(LAB);
    let loads = 0;
    page.on("request", (request) => { if (request.isNavigationRequest()) loads += 1; });
    const mine = page.getByTestId("lab-mine");
    await expect(mine.locator("[data-saved]")).toHaveCount(1);
    await expect(mine).toContainText(/Valued on \w{3} \d{1,2}, \d{4} at a price of \$195\.20\. Price now \$210\.55, the close of Dec 31, 2026\./);
    await mine.getByText("Earlier versions (1)").click();
    await look(page, "the list");
    expect(asked, "looking at the list calculates nothing").toEqual([]);
    await button(page, "Open Steady growth").click();
    await ready(page);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({ mine: { base: { growth: "12" } } });
    const opened = page.getByTestId("lab-opened");
    await expect(opened).toContainText("the price $195.20 \u2192 $210.55; a newer report: 10-K filed Feb 10, 2026 \u2192 10-K filed Feb 9, 2027; cash and short-term investments $640 million \u2192 $1,500 million.");
    await look(page, "an opened case");
    // a change while the site still answers: the page is not loaded anew, and the valuation stays
    if (width === 375) await button(page, "Assumptions").click();
    const rail = page.getByTestId(width === 375 ? "lab-sheet" : "lab-rail");
    await rail.getByRole("radio", { name: "Bull" }).check();
    if (width === 375) await rail.getByRole("button", { name: "Close" }).click();
    await expect(page).toHaveURL(/case=bull/);
    await page.waitForTimeout(500);
    expect(loads, "opening a case never loads the page again").toBe(0);
    await ready(page);
    // a reload and "Generate" stand on the same case
    await page.reload();
    await page.getByTestId("lab-start").click();
    await ready(page);
    await expect(opened).toContainText("Steady growth");

    await button(page, "My valuations").click();
    await button(page, "Put away Steady growth").click();
    await expect(mine.getByText("Put away (1)")).toBeVisible();
    await expect(mine).toContainText("Nothing saved yet.");
    await mine.getByText("Put away (1)").click();
    await button(page, "Bring back Steady growth").click();
    await expect(page.getByTestId("lab-away")).toHaveCount(0);
    await expect(button(page, "Open Steady growth")).toBeVisible();
  });
}

test("without the table the lab is whole and says that saving comes later", async ({ page }) => {
  await service(page);
  await page.goto(LAB);
  await expect(page.getByTestId("lab-saved-none")).toHaveText("\u201cSave my case\u201d and \u201cMy valuations\u201d come with the next change of the database.");
  await page.getByTestId("lab-start").click();
  await ready(page);
  await expect(page.getByTestId("lab-strip")).toBeVisible();
  await expect(button(page, "Save my case")).toHaveCount(0);
  await expect(button(page, "My valuations")).toHaveCount(0);
});
