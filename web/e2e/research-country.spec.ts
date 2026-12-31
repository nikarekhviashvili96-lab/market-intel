// The country field of Research and the flags (the owner's order of 2026-12-30, part 1, points 7 and 8), on a small phone and
// on a computer, light and dark. No run is started: the start is answered in the browser. What a name finds is in
// tests/research-countries.test.tsx.
import { readFileSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { FAKE_URL } from "./fake-supabase";
import { logIn } from "./session";

const LIST = "/regulatory/research";
const BODY = JSON.parse(readFileSync(path.resolve(__dirname, "../tests/fixtures/research-report.json"), "utf-8")) as object;
const post = (address: string, body?: unknown) =>
  fetch(`${FAKE_URL}${address}`, { method: "POST", ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) });
const store = async (country: string, day: number) =>
  (await (await post("/__fake/research", { request: { mode: "overview", country, topic: "supervision", created_at: `2026-12-${day}T10:00:00Z` }, report: { body: BODY } })).json()) as { id: number };

async function site(page: Page) {
  const sent: unknown[] = [];
  await page.route("**/api/research/state", (route) => route.fulfill({ json: { now: { kind: "form" }, refusal: null, nextAt: null, usual: 45, asked: true } }));
  await page.route("**/api/research/start", (route) => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({ status: 202, json: { started: true } });
  });
  return sent;
}
/** Both themes: the accessibility scan, nothing sideways, and a picture. */
async function look(page: Page, name: string, width: number) {
  for (const scheme of ["light", "dark"]) {
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, scheme);
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), `${name}, ${scheme}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${name}, ${scheme}: sideways`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/screens/research-country-${name}-${scheme}-${width}.png`, animations: "disabled" });
  }
  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
}

test.beforeEach(async () => {
  await post("/__fake/today?role=owner&quiet=1");
  await post("/__fake/reset");
});
test.afterEach(async () => {
  await post("/__fake/reset");
});

for (const [width, height, mobile] of [[375, 667, true], [1440, 900, false]] as const) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile ? 2 : 1 });

    test(`the country field at ${width} px: suggestions with flags, chosen by tap, click or Enter, and only the list's name goes out`, async ({ page }) => {
      test.setTimeout(120_000);
      await logIn(page);
      const sent = await site(page);
      await page.goto(LIST);
      const form = page.getByTestId("research-form");
      const country = form.getByRole("combobox", { name: "Country" });
      const options = form.getByRole("option");
      const tall = () => page.evaluate(() => document.documentElement.scrollHeight);
      await country.click(); // the field is there, so the page has its whole height
      await expect(options, "nothing before the first letter").toHaveCount(0);
      const before = await tall();

      await country.pressSequentially("s");
      await expect(options).toHaveCount(8);
      const list = form.getByRole("listbox", { name: "Countries" });
      const seen = await list.evaluate((el) => {
        const b = el.getBoundingClientRect();
        const bar = [...document.querySelectorAll('nav[aria-label="Sections"]')].find((nav) => getComputedStyle(nav).position === "fixed" && nav.getClientRects().length);
        return { bottom: b.bottom, end: bar ? bar.getBoundingClientRect().top : innerHeight, onTop: el.contains(document.elementFromPoint(b.left + 30, b.bottom - 12)) };
      });
      expect(seen.bottom, "whole on the screen, above the menu bar").toBeLessThanOrEqual(seen.end);
      expect(seen.onTop, "nothing lies over it").toBe(true);
      expect(await tall(), "it pushes nothing").toBe(before);
      const row = await options.first().evaluate((el) => ({ height: el.getBoundingClientRect().height, type: getComputedStyle(document.querySelector('[role="combobox"]')!).fontSize }));
      expect(row.height).toBeGreaterThanOrEqual(mobile ? 44 : 36);
      if (mobile) expect(row.type, "smaller type makes the phone zoom").toBe("16px");
      await expect.poll(() => options.locator("img").evaluateAll((all) => (all as HTMLImageElement[]).filter((i) => i.getBoundingClientRect().height > 0 && i.complete && i.naturalWidth > 0).length), { message: "the flags are drawn" }).toBeGreaterThan(2);
      await look(page, "open", width);

      await country.fill("ყაზახ");
      await expect(options).toHaveText(["Kazakhstan"]);
      await look(page, "georgian", width);
      await (mobile ? options.first().tap() : options.first().click());
      await expect(country).toHaveValue("Kazakhstan");
      await expect(options).toHaveCount(0);

      await country.fill("Atlantis");
      await expect(form.getByRole("status")).toHaveText("No country found. Check the spelling.");
      await look(page, "none", width);
      await country.press("Escape");
      await form.getByRole("combobox", { name: "Topic" }).fill("AML");
      await page.keyboard.press("Escape");
      await form.getByRole("button", { name: "Start research" }).click();
      await expect(form.getByRole("alert")).toHaveText("No country found. Check the spelling.");

      await country.fill("Kazakhtstan");
      await expect(options).toHaveText(["Kazakhstan"]);
      await page.keyboard.press("Enter");
      await expect(country).toHaveValue("Kazakhstan");
      await country.fill("Korea");
      await page.keyboard.press("Enter");
      await expect(options, "Enter does not choose between two").toHaveCount(2);
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      await expect(country).toHaveValue("North Korea");
      await country.fill("Turkey");
      await page.keyboard.press("Enter");
      await expect(country).toHaveValue("Türkiye");
      expect(sent, "no Enter in the list started anything").toEqual([]);
      await look(page, "chosen", width);
      await form.getByRole("button", { name: "Start research" }).click();
      await expect(page.getByTestId("research-running").getByRole("heading")).toHaveText("Türkiye — AML");
      expect(sent).toEqual([{ country: "Türkiye", topic: "AML", focus: "" }]);
    });

    test(`the name and the flag on stored reports at ${width} px`, async ({ page }) => {
      test.setTimeout(90_000);
      const { id } = await store("Kazakhtstan", 20);
      for (const [name, day] of [["Meridia", 19], ["Serbia", 18], ["St. Vincent & Grenadines", 17]] as const) await store(name, day);
      await logIn(page);
      await site(page);
      const flags = new Set<string>();
      page.on("request", (r) => { if (r.url().includes("/flags/")) flags.add(new URL(r.url()).pathname); });
      await page.goto(LIST);
      const cards = page.getByTestId("issue-card");
      await expect(cards).toHaveText([/^Kazakhstan/, /^Meridia/, /^Serbia/, /^St\. Vincent & Grenadines/]);
      expect(await cards.evaluateAll((all) => all.map((card) => card.querySelector("img")?.getAttribute("src") ?? null))).toEqual(["/flags/kz.svg", null, "/flags/rs.svg", "/flags/vc.svg"]);
      await cards.last().scrollIntoViewIfNeeded();
      await expect.poll(() => cards.locator("img").evaluateAll((all) => (all as HTMLImageElement[]).every((i) => i.naturalWidth > 0))).toBe(true);
      await look(page, "cards", width);
      await page.goto(`${LIST}/${id}`);
      const title = page.getByRole("heading", { level: 1 });
      await expect(title).toHaveText("Kazakhstan — Supervision");
      const flag = page.getByTestId("research-report").locator("header").getByTestId("flag");
      await expect(flag).toHaveAttribute("src", "/flags/kz.svg");
      const [f, t] = [(await flag.boundingBox())!, (await title.boundingBox())!];
      expect(f.x + f.width, "before the name").toBeLessThan(t.x);
      expect(f.y >= t.y && f.y + f.height <= t.y + 40, "at the title's first line").toBe(true);
      await look(page, "report", width);
      console.log(`research: flags asked for at ${width} px: ${[...flags].sort().join(" ")}`);
    });
  });
}

test.describe("a phone with its keyboard up", () => {
  test.use({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true });
  // Chromium draws no keyboard here: the part of the page that stays visible is made smaller, as a phone reports it
  test("the list ends above the keyboard and three rows can be read", async ({ page }) => {
    await page.addInitScript(() => {
      const seen = window.visualViewport!;
      Object.defineProperty(seen, "height", { get: () => (document.activeElement?.tagName === "INPUT" ? 667 - 291 : 667) });
    });
    await logIn(page);
    await site(page);
    await page.goto(LIST);
    const country = page.getByRole("combobox", { name: "Country" });
    await country.tap();
    await country.pressSequentially("s");
    const list = page.getByRole("listbox", { name: "Countries" });
    await expect(list).toBeVisible();
    const box = (await list.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(3 * 44);
    expect(((box.height - 5) / 44) % 1, "half of the next row shows that the list goes on").toBeCloseTo(0.5, 1);
    expect(box.y + box.height, "above the keyboard").toBeLessThanOrEqual(667 - 291);
    expect((await country.boundingBox())!.y, "the field is still seen").toBeGreaterThanOrEqual(0);
    await page.screenshot({ path: "test-results/screens/research-country-keyboard-light-375.png" });
    await page.getByRole("option").last().tap(); // the last of the eight, by scrolling inside the list
    await expect(country).not.toHaveValue("s");
  });
});
