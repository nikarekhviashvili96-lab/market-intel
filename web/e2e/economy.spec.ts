// SPEC-0017 — the Economy section's country pages, /economy/<country>, drawn by one template from each country's
// entry (lib/economy/countries.ts).
//   AC-1703 "nothing lost": everything the record of the old page holds (tests/fixtures/economy-before.json, written
//            from the old pages before the move) is on the new page — in all four states of the record;
//   AC-1704 "nothing added": the new page holds no figure, chart, headline, credit line, link or text that is not in
//            the record, except the block headings and the two plain lines with their one link;
//   AC-1706 "an empty block says so";  AC-1702 (part): a country that is not in the list is "not found".
// The record holds each text's shape (e2e/economy-record.ts: the sample data moves with the calendar). While the old
// pages still exist, each check also reads the old page in the same run and compares every exact value with it.
import { readFileSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { ALLOWED_NEW, collect, enter, items, leave, missing, open, shape, STATE_NAMES, type OldPage, type PageRecord, type StateName } from "./economy-record";
import { FAKE_URL, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const BEFORE = (JSON.parse(readFileSync(path.resolve(__dirname, "../tests/fixtures/economy-before.json"), "utf-8")) as {
  states: Record<StateName, Record<OldPage, PageRecord>>;
}).states;

/** Each country page, the old page it replaces, and its blocks in order. */
const COUNTRIES: { name: string; path: string; old: OldPage; blocks: string[] }[] = [
  { name: "United States", path: "/economy/united-states", old: "/markets/us-economy", blocks: ["indicators", "calendar", "news"] },
  { name: "Georgia", path: "/economy/georgia", old: "/markets/georgia", blocks: ["indicators", "more", "calendar", "news"] },
];

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

test.afterEach(leave);

for (const country of COUNTRIES) {
  test.describe(country.name, () => {
    test(`nothing lost: ${country.name} shows everything the old page showed, in every state of the record`, async ({ page }) => {
      test.setTimeout(300_000);
      await logIn(page);
      for (const state of STATE_NAMES) {
        await enter(state);
        await open(page, country.old);
        const old = await collect(page);
        await open(page, country.path);
        expect(new URL(page.url()).pathname, "the new address is a page of its own, not a redirect").toBe(country.path);
        const now = await collect(page);
        expect(BEFORE[state][country.old].figures.length + BEFORE[state][country.old].charts.length, "the record is not empty").toBeGreaterThan(3);
        expect(missing(items(BEFORE[state][country.old]), items(shape(now))), `${state}: in the record, not on ${country.path}`).toEqual([]);
        expect(missing(items(old), items(now)), `${state}: on ${country.old} today, not on ${country.path} (exact values)`).toEqual([]);
      }
    });

    test(`nothing added: ${country.name} shows nothing the old page did not, but the headings and the two plain lines`, async ({ page }) => {
      test.setTimeout(300_000);
      await logIn(page);
      for (const state of STATE_NAMES) {
        await enter(state);
        await open(page, country.old);
        const old = await collect(page);
        await open(page, country.path);
        const now = await collect(page);
        const extra = (than: PageRecord, have: PageRecord) => missing(missing(items(have), items(than)), ALLOWED_NEW);
        expect(extra(BEFORE[state][country.old], shape(now)), `${state}: on ${country.path}, not in the record`).toEqual([]);
        expect(extra(old, now), `${state}: on ${country.path}, not on ${country.old} today (exact values)`).toEqual([]);
      }
    });
  });
}

test("an empty block says so: no calendar yet, no country news yet with its link, no More area, no intro", async ({ page }) => {
  test.setTimeout(120_000);
  await logIn(page);
  for (const country of COUNTRIES) {
    await open(page, country.path);
    const main = page.getByRole("main");
    // the blocks in the template's order; nothing stands between the page's header and Indicators (the intro's place)
    expect(await main.locator("[data-block]").evaluateAll((els) => els.map((e) => e.getAttribute("data-block"))), country.name).toEqual(country.blocks);
    expect(await main.locator(":scope > *").evaluateAll((els) => els.slice(0, 2).map((e) => e.tagName + (e.getAttribute("data-block") ?? ""))), `${country.name}: no intro`).toEqual(["HEADER", "H2indicators"]);
    await expect(main.getByText("No calendar yet", { exact: true })).toHaveCount(1);
    const more = main.getByRole("heading", { name: "More for this country" });
    const none = main.getByText("No country news yet");
    if (country.blocks.includes("more")) {
      await expect(more).toHaveCount(1);
      await expect(none, `${country.name} has a news list`).toHaveCount(0);
    } else {
      await expect(more, `${country.name} has nothing for "More for this country"`).toHaveCount(0);
      await expect(none).toHaveCount(1);
      await expect(none.getByRole("link")).toHaveCount(1);
      await expect(none.getByRole("link")).toHaveAttribute("href", "/markets/news");
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${country.name}: no sideways scroll`).toBeLessThanOrEqual(0);
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(axe.violations.map((v) => `${country.name}: ${v.id} — ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  }
});

test("a country that is not in the list is not found, and nothing is read for it", async ({ page, context }) => {
  await logIn(page);
  await page.goto("about:blank"); // no prefetch of a link blurs the count
  await page.waitForTimeout(1000);
  await fetch(`${FAKE_URL}/__fake/counts`, { method: "POST" });
  const response = await context.request.get("/economy/france");
  const body = await response.text();
  const counts = (await (await fetch(`${FAKE_URL}/__fake/counts`)).json()) as { detail: Record<string, number> };
  // the site's frame is on its way before the address is looked at (it streams, as on every page), so the answer's
  // status is 200 and the page itself says "not found" and asks not to be indexed — as an unknown /series/<id> does
  expect(body).toContain("could not be found");
  expect(body).toMatch(/<meta name="robots" content="noindex"/);
  for (const word of ["Indicators", "No calendar yet", "No country news yet"]) expect(body, `not an empty template: ${word}`).not.toContain(word);
  // the session is checked as on every page; no table and no data function is asked for anything
  expect(Object.keys(counts.detail).filter((shape) => /^(core|markets|portfolio)\./.test(shape))).toEqual([]);
});
