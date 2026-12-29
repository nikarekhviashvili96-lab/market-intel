// SPEC-0024 / PLAN-0015 T2, T3 — the pages of the Euro area, the United Kingdom and Japan, on the country template of
// the owner's order of 2026-12-26, with made-up numbers switched on for this file's checks (/__fake/economy?three=1).
//   "the four key figures, with periods and labels" (AC-2401);  the exchange rate in its card, the rest of the data,
//   the chart and the credit lines with FRED's notice (AC-2402, in the new page's places);
//   "the visitor gets the login page, the viewer gets 'not found' and no tab" (AC-2405).
// The layout — the rows, each figure once, 44 px targets, no sideways scroll — is measured by country-template.spec.ts.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { leave, open } from "./economy-record";
import { FAKE_URL, TEST_EMAIL, TEST_PASSWORD, THREE_OWNER_ONLY, THREE_SHOWN } from "./fake-supabase";

const post = (p: string) => fetch(`${FAKE_URL}${p}`, { method: "POST" });
async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}
const NOT_FOUND = "could not be found";
const ROW = ["Georgia", "United States", "Euro area", "United Kingdom", "Japan", "Emerging Markets"];
const PERIOD = /^([A-Z][a-z]{2} \d{4}|Q[1-4] \d{4}|[A-Z][a-z]{2} \d{1,2}, \d{4})$/;

type Slug = keyof typeof THREE_SHOWN;
/** `rate`: the interest rate's label, which says what it is (REQ-2402). */
const PAGES: { slug: Slug; name: string; key: string[]; currency: string; other: string; lines: number }[] = [
  { slug: "euro-area", name: "Euro area", key: ["Euro Area HICP, changing composition, YoY", "ECB deposit facility rate", "Euro Area Unemployment Rate", "Euro Area Real GDP, YoY"], currency: "USD per EUR", other: "Euro Area core HICP, YoY", lines: 3 },
  { slug: "united-kingdom", name: "United Kingdom", key: ["UK CPI, YoY", "SONIA, sterling overnight rate", "UK Unemployment Rate", "UK Real GDP, YoY"], currency: "USD per GBP", other: "UK 10-Year Yield", lines: 2 },
  { slug: "japan", name: "Japan", key: ["Japan CPI, YoY", "Japan call money rate", "Japan Unemployment Rate", "Japan Real GDP, YoY"], currency: "JPY per USD", other: "Japan 10-Year Yield", lines: 2 },
];
const tiles = (page: Page, where: string) =>
  page.locator(`${where} [data-testid="tile"]`).evaluateAll((els) =>
    els.map((e) => ({ title: e.getAttribute("title") ?? "", value: e.querySelector('[data-testid="tile-value"]')?.textContent ?? "", date: e.querySelector('[data-testid="tile-date"]')?.textContent ?? "", text: e.textContent ?? "" })),
  );

test.beforeEach(async () => {
  await post("/__fake/today?role=owner&quiet=1");
  await post("/__fake/economy?three=1");
});
test.afterEach(leave);

test("the owner: four key figures with their periods and labels, the exchange rate in its card, the rest of the data, the chart, the sources", async ({ page }) => {
  test.setTimeout(240_000);
  await logIn(page);
  for (const p of PAGES) {
    await open(page, `/economy/${p.slug}`);
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { level: 1, name: p.name, exact: true })).toBeVisible();
    expect(await main.getByRole("navigation", { name: "Economy", exact: true }).getByRole("link").allTextContents(), `${p.slug}: the country row`).toEqual(ROW);

    const key = await tiles(page, 'main [data-block="key"]');
    expect(key.map((t) => t.title), p.slug).toEqual(p.key);
    for (const t of key) {
      expect(t.value, `${p.slug}, ${t.title}`).toMatch(/^[\u2212-]?\d+\.\d{1,2}%$/);
      expect(t.date, `${p.slug}, ${t.title}: its period`).toMatch(PERIOD);
    }
    // inflation and growth to one decimal; unemployment to one decimal, changing in percentage points
    for (const i of [0, 2, 3]) expect(key[i].value, `${p.slug}, ${key[i].title}: one decimal`).toMatch(/^[\u2212-]?\d+\.\d%$/);
    expect(key[2].value, `${p.slug}: unemployment`).toBe(THREE_SHOWN[p.slug].jobs);
    expect(key[2].text, `${p.slug}: unemployment changes in percentage points`).not.toContain("bp");
    expect(key[1].value, `${p.slug}: an interest rate keeps two decimals`).toMatch(/^[\u2212-]?\d+\.\d{2}%$/);
    expect(key[3].date, `${p.slug}: GDP is a quarter's`).toMatch(/^Q[1-4] \d{4}$/);

    // the exchange-rate card: four decimals by standing there, the yen's own two
    const rates = await tiles(page, 'main section[aria-label="Exchange rates"]');
    expect(rates.map((t) => [t.title, t.value]), p.slug).toEqual([[p.currency, THREE_SHOWN[p.slug].rate]]);
    // what is left of the data, under it; six figures in all, each once
    const beside = await page.locator('main [data-testid="beside-main"] section[aria-label]').evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
    expect(beside, p.slug).toEqual(["Exchange rates", "Inflation and interest rates"]);
    expect((await tiles(page, 'main section[aria-label="Inflation and interest rates"]')).map((t) => t.title), p.slug).toEqual([p.other]);
    const all = await tiles(page, "main");
    expect(all.map((t) => t.title), `${p.slug}: every figure once`).toEqual([...p.key, p.currency, p.other]);

    // the chart: inflation against the interest rate, each line drawn
    const chart = page.getByTestId("inflation-rate-chart");
    await expect(chart.locator(".recharts-line path").first(), p.slug).toBeAttached();
    await expect(chart.locator(".recharts-line"), `${p.slug}: the chart's lines`).toHaveCount(p.lines);
    await expect(main.getByRole("region", { name: "Inflation and the interest rate" }).locator('[data-slot="card-description"]'), p.slug).toContainText("10 years. Latest: inflation ");

    // no news for these three: the template's one line; nothing folded, nothing empty
    await expect(main.getByText("No country news in the last 30 days"), p.slug).toBeVisible();
    for (const words of ["More data", "Not in the registry", "No data", "not available to viewers"]) await expect(main.getByText(words), `${p.slug}: ${words}`).toHaveCount(0);
    expect(await main.locator("[data-block], footer").evaluateAll((els) => els.map((e) => e.getAttribute("data-block") ?? e.tagName)), p.slug).toEqual(["analysis", "key", "data", "news", "calendar", "FOOTER"]);

    // the sources in one small line: each source's credit line once, then FRED's notice and its terms
    const sources = main.getByTestId("sources");
    const lines = await sources.locator("p").allTextContents();
    const credits = p.slug === "euro-area" ? ["Sample: European Central Bank - Data Portal statistics.", "Sample: FRED (third-party series)."] : ["Sample: FRED (third-party series).", "Sample: International Monetary Fund."];
    expect(lines.slice(0, 2), `${p.slug}: the credit lines`).toEqual(credits);
    // (and one for the photo at the top where its licence asks for it: D-742)
    expect(lines.filter((l) => l.startsWith("Photo at the top of the page, cropped: ")).length, `${p.slug}: the photo's credit`).toBe(p.slug === "euro-area" ? 1 : 0);
    expect(lines.length, `${p.slug}: two credit lines, FRED's notice, the terms, the photo's`).toBe(p.slug === "euro-area" ? 5 : 4);
    await expect(sources.getByRole("link", { name: "FRED Terms of Use" }), p.slug).toBeVisible();

    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(axe.violations.map((v) => `${p.slug}: ${v.id} — ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  }
});

test("who sees what: a viewer and an account without a role get 'not found' and no tab, with nothing of the pages in the answer; signed out, the login", async ({ page, context, browser }) => {
  test.setTimeout(240_000);
  await logIn(page);
  const answer = async (slug: string) => (await (await context.request.get(`/economy/${slug}`)).text()).replace(/\\/g, "");
  // the owner first: what there is to leak, and what the next reader's request meets kept from the owner's
  const secrets = [...THREE_OWNER_ONLY.ids, ...THREE_OWNER_ONLY.credits, ...THREE_OWNER_ONLY.credits.map((c) => c.replace("Sample: ", ""))];
  const words = ["key figures", "Important news", "Exchange rates", "Inflation vs the interest rate", "FRED"];
  for (const p of PAGES) {
    await open(page, `/economy/${p.slug}`);
    const body = await answer(p.slug);
    for (const s of [THREE_SHOWN[p.slug].rate, p.currency, ...p.key, ...words]) expect(body, `the check itself: the owner's ${p.slug} holds ${s}`).toContain(s);
  }
  const owners = (await Promise.all(PAGES.map((p) => answer(p.slug)))).join("\n");
  for (const s of secrets) expect(owners, `the check itself: the owner's answers hold ${s}`).toContain(s);

  for (const role of ["viewer", "none"] as const) {
    await post(`/__fake/today?role=${role}&quiet=1`);
    for (const p of PAGES) {
      const where = `${role}, ${p.slug}`;
      const response = await context.request.get(`/economy/${p.slug}`);
      const body = (await response.text()).replace(/\\/g, "");
      expect(/<meta name="robots" content="noindex"/.test(body), `${where}: the answer is "not found"`).toBe(true);
      for (const s of [...secrets, ...words, ...p.key, p.currency, p.other, THREE_SHOWN[p.slug].rate, `${p.name} key figures`]) expect(body, `${where} holds ${s}`).not.toContain(s);
      await page.goto(`/economy/${p.slug}`);
      await expect(page.locator("main, body").getByText(NOT_FOUND).first(), where).toBeVisible({ timeout: 30_000 });
      await expect(page.getByRole("heading", { level: 1, name: p.name, exact: true }), `${where}: no country heading`).toHaveCount(0);
      await expect(page.locator('[data-testid="tile"]'), `${where}: no figure`).toHaveCount(0);
      await expect(page.getByTestId("sources"), `${where}: no credit line`).toHaveCount(0);
    }
  }
  // a viewer's country row has no tab of the three
  await post("/__fake/today?role=viewer&quiet=1");
  await open(page, "/economy/united-states");
  const row = await page.getByRole("main").getByRole("navigation", { name: "Economy", exact: true }).getByRole("link").allTextContents();
  for (const p of PAGES) expect(row, `a viewer's row: ${p.name}`).not.toContain(p.name);

  // signed out: the login page
  const out = await browser.newContext();
  const visitor = await out.newPage();
  for (const p of PAGES) {
    await visitor.goto(`/economy/${p.slug}`);
    await visitor.waitForURL((u) => u.pathname.startsWith("/login"));
    await expect(visitor.getByRole("heading", { level: 1, name: p.name, exact: true }), `signed out, ${p.slug}`).toHaveCount(0);
  }
  await out.close();
});
