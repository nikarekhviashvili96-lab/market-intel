// "Generate" and "Save my case" keep a valuation (SPEC-0028 REQ-2846, REQ-2856; PLAN-0019 T9b), in the browser, on the INVENTED company ZZFORG. The
// calculation is answered here with what the real engine said (tests/fixtures/valuation-lab-sample.json). The first check asks the site's own route of
// the keeping, whose tables are not there; the others answer it here. The route's own rules: tests/companies-kept-valuations.test.ts.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { forPage } from "../lib/companies/valuation-service";
import { FAKE_URL } from "./fake-supabase";
import { logIn } from "./session";

const WHOLE = (JSON.parse(readFileSync(path.resolve(__dirname, "../tests/fixtures/valuation-lab-sample.json"), "utf8")) as { whole: object }).whole;
const KEPT = { is: "kept", id: "00000000-0000-4000-8000-000000000001", on: "2026-03-02", again: false, named: { is: "none" } };
type Sent = { mine: object; methods: string[]; print: string; name?: string };

async function generate(page: Page) {
  await page.route("**/api/companies/valuation", (route) => route.fulfill({ json: forPage(WHOLE), headers: { "x-valuation-print": "a".repeat(64) } }));
  await page.goto("/companies/ZZFORG/valuation?growth_base=12");
  await page.getByTestId("lab-start").click();
  await expect(page.getByTestId("lab")).toHaveAttribute("data-phase", "ready");
}
async function keeping(page: Page): Promise<Sent[]> {
  const sent: Sent[] = [];
  await page.route("**/api/companies/valuation/kept", (route) => {
    const body = route.request().postDataJSON() as Sent;
    sent.push(body);
    return route.fulfill({ json: body.name ? { ...KEPT, again: true, named: { is: "added", name: body.name } } : KEPT });
  });
  return sent;
}

test.beforeEach(async ({ page }) => {
  await fetch(`${FAKE_URL}/__fake/today?role=owner&quiet=1`, { method: "POST" });
  await fetch(`${FAKE_URL}/__fake/compare`, { method: "POST" }); // it brings ZZFORG
  await page.route("**/_next/image?*", (route) => route.abort());
  await logIn(page);
});
test.afterAll(async () => {
  await fetch(`${FAKE_URL}/__fake/reset`, { method: "POST" });
});

test("without the tables the lab works as before: the site answers \"off\", and no word of keeping is on the page", async ({ page }) => {
  const answered = page.waitForResponse("**/api/companies/valuation/kept");
  await generate(page);
  const answer = await answered;
  expect([answer.status(), await answer.json()]).toEqual([200, { is: "off" }]);
  await expect(page.getByTestId("lab-strip")).toBeVisible();
  await expect(page.getByTestId("lab-kept")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Save my case" })).toHaveCount(0);
});

for (const width of [375, 1440]) {
  test(`"Save as Excel" saves the kept valuation, and says in words when there is no file, at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
    await keeping(page);
    const asked: object[] = [];
    let there = false;
    await page.route("**/api/companies/valuation/excel", (route) => {
      asked.push(route.request().postDataJSON());
      return there
        ? route.fulfill({ body: "PK", headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": 'attachment; filename="Forge-Works-invented-valuation-2026-03-02.xlsx"' } })
        : route.fulfill({ status: 502, json: { error: "the part of the site that makes the file did not answer" } });
    });
    await generate(page);
    await expect(page.getByTestId("lab-kept-line")).toHaveText("Kept on Mar 2, 2026.");
    const [pdf, excel] = [page.getByRole("button", { name: "Save as PDF" }), page.getByRole("button", { name: "Save as Excel" })];
    const [a, b] = [(await pdf.boundingBox())!, (await excel.boundingBox())!];
    await expect(excel).toHaveAttribute("data-kept", KEPT.id);
    expect([b.y, b.height]).toEqual([a.y, a.height]); // side by side, one height
    if (width === 375) expect(b.height).toBeGreaterThanOrEqual(43.5);
    await excel.click();
    await expect(page.getByTestId("save-excel-failed")).toHaveText("No Excel file was made: the part of the site that makes the file did not answer.");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    for (const theme of ["light", "dark"]) {
      await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
      await page.evaluate(() => Promise.allSettled(document.getAnimations().map((one) => one.finished)));
      const axe = await new AxeBuilder({ page }).include("main header").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      expect(axe.violations.map((one) => one.id), theme).toEqual([]);
    }
    await page.screenshot({ path: `test-results/save-excel-${width}.png` });
    there = true;
    const [file] = await Promise.all([page.waitForEvent("download"), excel.click()]);
    expect(file.suggestedFilename()).toBe("Forge-Works-invented-valuation-2026-03-02.xlsx");
    await expect(page.getByTestId("save-excel-failed")).toHaveCount(0);
    expect(asked).toEqual([1, 2].map(() => ({ company: expect.any(String), mine: {}, kept: KEPT.id })));
  });
}

for (const width of [375, 1440]) {
  test(`kept once, a slider keeps nothing, and a name keeps what is on the screen, at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
    const sent = await keeping(page);
    await generate(page);
    const line = page.getByTestId("lab-kept");
    await expect(page.getByTestId("lab-kept-line")).toHaveText("Kept on Mar 2, 2026.");
    if (width === 375) await page.getByTestId("lab-assumptions").click();
    const rail = page.getByTestId(width === 375 ? "lab-sheet" : "lab-rail");
    await rail.locator("[data-slider=growth_forever]").getByRole("slider").press("ArrowLeft");
    if (width === 375) await rail.getByRole("button", { name: "Close" }).click();
    await expect(page.getByTestId("lab-kept-line")).toHaveText("Not kept: you changed it. \u201cSave my case\u201d keeps it.");
    expect(sent).toHaveLength(1);
    await line.getByRole("button", { name: "Save my case" }).click();
    await page.getByTestId("lab-save").getByLabel("Name").fill("My <b>case</b>");
    for (const theme of ["light", "dark"]) {
      await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
      await page.evaluate(() => Promise.allSettled(document.getAnimations().map((one) => one.finished)));
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      const axe = await new AxeBuilder({ page }).include("[data-testid=lab-kept]").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      expect(axe.violations.map((one) => one.id), theme).toEqual([]);
    }
    if (width === 375) for (const one of await line.locator("button, input").all()) expect((await one.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
    await page.getByTestId("lab-save").getByRole("button", { name: "Save" }).click();
    await expect(page.getByTestId("lab-kept-line")).toHaveText("Kept on Mar 2, 2026 as \u201cMy <b>case</b>\u201d.");
    expect(sent).toHaveLength(2);
    expect(sent[1].mine).not.toEqual(sent[0].mine);
  });
}
