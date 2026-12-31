// ADR-0104 / SPEC-0016 AC-1603, AC-1605 — the cross-request cache (lib/cached.ts), against the production build:
//   1. a viewer never gets an owner's cached data, in both orders (owner then viewer; viewer then owner), on every
//      Markets page and on Today: the viewer's page is word for word what a viewer reads straight from the database
//      (row-level security, here the fake's stand-in for it), holds none of the owner's headlines, Radar items or digest,
//      and no portfolio block; and the owner still gets the owner's rows after a viewer filled the viewer's entries;
//   2. the second request of the same role makes at most the role read to the data API (the fake's counter);
//   3. refresh: rows that changed in the database are not seen until POST /api/revalidate is called with the right
//      bearer value; a wrong value answers 401 and changes nothing.
// The "viewer account" is the fake's role switch (POST /__fake/today?role=viewer): the database then reports `viewer`
// for the session and answers reads as row-level security does — shareable sources only, no digest, no portfolio row.
// `quiet=1` keeps the fake from telling the site that its data changed (it does so for every other check).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { E2E_REVALIDATE_VALUE, FAKE_URL, ONE_LOT_PORTFOLIO_NAME, SELL_PORTFOLIO_NAME, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

// The off-switch (lib/cached.ts CACHE_ON), read from the file's own text: with the cache off the both-orders check
// still runs — the pages must be the same either way — and the two checks of the cache's own effect are skipped.
const CACHE_ON = /^export const CACHE_ON = true;$/m.test(readFileSync(path.resolve(__dirname, "../lib/cached.ts"), "utf-8"));

const DEMO = "00000000-0000-4000-8000-0000000000d1"; // the fake's demo portfolio

type Role = "owner" | "viewer";
const post = (path: string) => fetch(`${FAKE_URL}${path}`, { method: "POST" });
/** Who the database says the session is — without telling the site: no entry is thrown away by the switch. */
const be = (role: Role) => post(`/__fake/today?role=${role}&quiet=1`);
/** Every entry stale, as after an ingest run. */
const flush = () => post("/__fake/reset");

const PAGES = [
  { name: "Today", path: "/", ready: '[data-testid="today-footer"]' },
  { name: "Overview", path: "/markets", ready: 'section[aria-label="Latest headlines"]' },
  { name: "US Economy", path: "/economy/united-states", ready: 'section[aria-label="Payrolls and unemployment"]' },
  { name: "Georgia", path: "/economy/georgia", ready: '[data-testid="tile"]' },
  { name: "News", path: "/news/global", ready: '[data-testid="news-donut"], [data-testid="no-data"], main p' },
  { name: "Radar", path: "/regulatory/radar", ready: '[data-testid="radar-count"], main p' },
  { name: "Digest", path: "/markets/digest", ready: '[data-testid="digest-full"], main p' },
  { name: "Series", path: "/series/DGS10", ready: '[data-testid="series-chart"], main p' },
  // D-085 part two (2026-12-21): the Portfolio section and the company page — the owner's own records, kept under the
  // owner's user id (lib/cached.ts ownerOnly()); a viewer is told the section is the owner's
  { name: "Watchlist", path: "/portfolio", ready: "main p, main h1, main table" },
  { name: "Portfolios", path: `/portfolio/portfolios?p=${DEMO}`, ready: '[data-testid="summary"], main p' },
  { name: "Analytics", path: `/portfolio/analytics?p=${DEMO}`, ready: '[data-testid="as-of"], main p' },
  { name: "Company", path: "/company/BGEO.L", ready: "body", root: "body" },
] as const;
/** Texts of a country page's data and of its last line, for every reader: on Georgia the Pension Fund's tiles and the
 *  one Geostat tile the key line does not show (the fake's sample data). */
const ON_COUNTRY_PAGES: Record<string, string[]> = {
  "US Economy": ["No calendar yet"],
  Georgia: ["No calendar yet", "Pension participants", "Georgia Unemployment"],
};
/** Counted, not read in the browser: the printable factsheet of the same portfolio. */
const FACTSHEET = { name: "Factsheet", path: `/portfolio/analytics/factsheet?p=${DEMO}`, ready: "main" } as const;
/** The pages part two put behind the cache: for the owner a warm request makes fewer data calls than a cold one. */
const OWNER_CACHED = new Set(["Watchlist", "Portfolios", "Analytics", "Factsheet", "Company"]);
/** What only the owner may read of the Portfolio section: the portfolios' names (the fake's sample data). */
const PORTFOLIO_NAMES = ["Demo portfolio (sample data)", SELL_PORTFOLIO_NAME, ONE_LOT_PORTFOLIO_NAME];
/** The pages whose every read goes through the cache: warm, they ask the data API for the role and nothing else. */
const FULLY_CACHED = new Set(["Overview", "US Economy", "Georgia", "Radar", "Digest", "Series"]);

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

const squeeze = (s: string) => s.replace(/\s+/g, " ").trim();

/** The text of every page's <main>, once its data is in and no skeleton is left. */
async function readAll(page: Page, only?: ReadonlySet<string>): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const p of PAGES) {
    if (only && !only.has(p.name)) continue;
    await page.goto(p.path);
    await expect(page.locator(p.ready).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("skeleton")).toHaveCount(0, { timeout: 30_000 });
    // a chart draws its axis a moment after its card shows: the text is read once it has stopped changing
    await page.waitForLoadState("networkidle");
    const read = async () => {
      const drawn = squeeze(await page.locator("root" in p ? p.root : "main").first().innerText());
      // Today's three city times are the moment's own (SPEC-0023 REQ-2302): two reads minutes apart differ in nothing else
      // but for the word beside a city whose exchange opened or closed between them (London closed at 12:30 UTC on 2026-12-31, in the middle of a run)
      return p.name === "Today" ? drawn.replace(/(Tbilisi|London|New York) \d{2}:\d{2}( (open|closed)\b)?/g, "$1 --:--") : drawn;
    };
    let text = await read();
    for (let same = 0, tries = 0; same < 3 && tries < 40; tries++) {
      await page.waitForTimeout(300);
      const next = await read();
      same = next === text ? same + 1 : 0;
      text = next;
    }
    // the check itself: a country page was read down to its end, its data included
    for (const held of ON_COUNTRY_PAGES[p.name] ?? []) expect(text, `${p.name}: the text read holds "${held}"`).toContain(held);
    out[p.name] = text;
  }
  return out;
}

/** What only the owner may read, taken from the owner's own pages: headlines, Radar items, the digest's headline. */
async function ownerOnlyTexts(page: Page): Promise<string[]> {
  await page.goto("/markets");
  await expect(page.locator('section[aria-label="Latest headlines"] li a').first()).toBeVisible({ timeout: 30_000 });
  const headlines = await page.locator('section[aria-label="Latest headlines"] li a').allInnerTexts();
  await page.goto("/regulatory/radar");
  await expect(page.getByTestId("radar-count")).toBeVisible({ timeout: 30_000 });
  const radar = await page.locator('main a[href^="https://example.test/radar/"]').allInnerTexts();
  await page.goto("/");
  await expect(page.getByTestId("today-story-headline")).toBeVisible({ timeout: 30_000 });
  const digest = await page.getByTestId("today-story-headline").innerText();
  const texts = [...headlines, ...radar, digest, ...PORTFOLIO_NAMES].map(squeeze).filter((t) => t.length > 12);
  expect(headlines.length, "the owner sees headlines on the Overview").toBeGreaterThan(0);
  expect(radar.length, "the owner sees Radar items").toBeGreaterThan(0);
  return [...new Set(texts)];
}

function expectNothingOfTheOwner(viewer: Record<string, string>, ownerOnly: string[]) {
  for (const [name, text] of Object.entries(viewer)) {
    for (const secret of ownerOnly) expect(text, `${name}: a viewer's page holds the owner's "${secret}"`).not.toContain(secret);
  }
}

test.afterEach(async () => {
  await post("/__fake/today?role=owner&digest=sample&radar=0");
  await post("/__fake/radar-extra?on=0");
});

test("a viewer never gets an owner's cached data — owner first, then viewer; and viewer first, then owner", async ({ page }) => {
  test.setTimeout(1_200_000);
  await logIn(page);

  // what a viewer reads straight from the database: nothing is cached yet
  await flush();
  await be("viewer");
  const viewerTruth = await readAll(page);
  await expect(page.getByTestId("today-portfolio")).toHaveCount(0);

  // ---- order 1: owner first, then viewer ----
  await flush();
  await be("owner");
  const ownerFirst = await readAll(page); // fills the owner's entries
  const ownerOnly = await ownerOnlyTexts(page);
  expectNothingOfTheOwner(viewerTruth, ownerOnly); // the check itself: the truth holds none of them
  // the owner's own pages hold the owner's records — the portfolios' names, the holding on the company page
  expect(ownerFirst.Portfolios).toContain(PORTFOLIO_NAMES[0]);
  expect(ownerFirst.Analytics).toContain(PORTFOLIO_NAMES[0]);
  expect(ownerFirst.Company, "the owner's company page names the portfolio that holds the ticker").toContain("In portfolio");
  await be("viewer");
  const viewerAfterOwner = await readAll(page);
  expectNothingOfTheOwner(viewerAfterOwner, ownerOnly);
  for (const p of PAGES) expect(viewerAfterOwner[p.name], `${p.name}: viewer after owner`).toBe(viewerTruth[p.name]);
  await page.goto("/");
  await expect(page.getByTestId("today-footer")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("today-portfolio")).toHaveCount(0);
  await expect(page.getByTestId("today-story")).toHaveCount(0);

  // ---- order 2: viewer first, then owner ----
  await flush();
  await be("viewer");
  const viewerFirst = await readAll(page); // fills the viewer's entries
  for (const p of PAGES) expect(viewerFirst[p.name], `${p.name}: viewer first`).toBe(viewerTruth[p.name]);
  await be("owner");
  const ownerAfterViewer = await readAll(page);
  // the owner gets the owner's rows, not the viewer's emptier entries
  for (const name of ["Overview", "Radar", "Digest", "News", "Georgia", "Watchlist", "Portfolios", "Analytics", "Company"]) {
    expect(ownerAfterViewer[name], `${name}: owner after viewer`).toBe(ownerFirst[name]);
    expect(ownerAfterViewer[name], `${name}: the owner's page differs from a viewer's`).not.toBe(viewerTruth[name]);
  }
  expect(ownerOnly.some((t) => ownerAfterViewer.Overview.includes(t)), "the owner's Overview holds the owner's headlines").toBe(true);
  // and the viewer again, now that both roles' entries exist
  await be("viewer");
  const viewerLast = await readAll(page);
  expectNothingOfTheOwner(viewerLast, ownerOnly);
  for (const p of PAGES) expect(viewerLast[p.name], `${p.name}: viewer last`).toBe(viewerTruth[p.name]);
});

test("the second request of the same role asks the data API for the role only — both roles", async ({ page, context }) => {
  test.skip(!CACHE_ON, "the cache is switched off (lib/cached.ts CACHE_ON)");
  test.setTimeout(300_000);
  await logIn(page);
  const table: Record<string, Record<string, { cold: number; warm: number; detail: Record<string, number> }>> = {};
  for (const role of ["owner", "viewer"] as const) {
    await flush();
    await be(role);
    table[role] = {};
    for (const p of [...PAGES, FACTSHEET]) {
      const one = async () => {
        await post("/__fake/counts");
        await (await context.request.get(p.path)).body();
        return (await (await fetch(`${FAKE_URL}/__fake/counts`)).json()) as { rest: number; detail: Record<string, number> };
      };
      const cold = await one();
      const warm = await one();
      table[role][p.name] = { cold: cold.rest, warm: warm.rest, detail: warm.detail };
      if (FULLY_CACHED.has(p.name)) {
        expect(cold.rest, `${role} ${p.name}: the first request reads from the database`).toBeGreaterThan(1);
        // PLAN-0014 T7: the owner's country page also reads the newest text of "What is happening", which is never
        // kept between requests (PLAN-0014 §4) — that one read and no other; a viewer's page does not ask for it
        const analysis = Object.entries(warm.detail).filter(([shape]) => shape.startsWith("markets.country_analyses")).reduce((n, [, calls]) => n + calls, 0);
        expect(analysis, `${role} ${p.name}: reads of the analysis — ${JSON.stringify(warm.detail)}`).toBe(role === "owner" && p.path.startsWith("/economy/") ? 1 : 0);
        expect(warm.rest - analysis, `${role} ${p.name}: warm — ${JSON.stringify(warm.detail)}`).toBeLessThanOrEqual(1);
      } else {
        expect(warm.rest, `${role} ${p.name}: warm is not more than cold`).toBeLessThanOrEqual(cold.rest);
      }
      if (role === "owner" && OWNER_CACHED.has(p.name)) {
        expect(warm.rest, `owner ${p.name}: warm (${warm.rest}) makes fewer data calls than cold (${cold.rest}) — ${JSON.stringify(warm.detail)}`).toBeLessThan(cold.rest);
      }
      // a viewer's request never reaches a table of the portfolio schema through the cache or past it
      if (role === "viewer" && OWNER_CACHED.has(p.name)) expect(warm.rest, `viewer ${p.name}: ${JSON.stringify(warm.detail)}`).toBeLessThanOrEqual(cold.rest);
    }
  }
  mkdirSync("test-results", { recursive: true });
  writeFileSync("test-results/cache-calls.json", JSON.stringify(table, null, 1));
});

test("new rows show after POST /api/revalidate with the right bearer value; a wrong one answers 401 and changes nothing", async ({ page, request }) => {
  test.skip(!CACHE_ON, "the cache is switched off (lib/cached.ts CACHE_ON)");
  test.setTimeout(300_000);
  await logIn(page);
  await flush();
  const count = async () => {
    await page.goto("/regulatory/radar");
    await expect(page.getByTestId("radar-count")).toBeVisible({ timeout: 30_000 });
    return squeeze(await page.getByTestId("radar-count").innerText());
  };
  const before = await count();
  // 30 more publications are stored — and the site is not told
  await post("/__fake/radar-extra?on=1&quiet=1");
  expect(await count(), "kept between requests: the new rows are not read").toBe(before);

  const call = (bearer: string | null, tags: string[]) =>
    request.post("/api/revalidate", { headers: bearer === null ? {} : { authorization: `Bearer ${bearer}` }, data: { tags }, maxRedirects: 0 });
  expect((await call("a-wrong-value", ["kind:radar"])).status()).toBe(401);
  expect((await call(null, ["kind:radar"])).status()).toBe(401);
  expect(await count(), "after a refused call nothing changed").toBe(before);
  expect((await call(E2E_REVALIDATE_VALUE, ["not-a-tag"])).status()).toBe(400);
  // another source's tag does not touch the Radar's entry
  expect((await call(E2E_REVALIDATE_VALUE, ["digest"])).status()).toBe(200);
  expect(await count(), "another tag leaves the Radar's rows").toBe(before);

  const answer = await call(E2E_REVALIDATE_VALUE, ["kind:radar"]);
  expect(answer.status()).toBe(200);
  expect(await answer.json()).toEqual({ revalidated: ["kind:radar"] });
  const after = await count();
  expect(after, "the new rows show on the next request").not.toBe(before);
});

test("the owner's Watchlist, Portfolios, Analytics and company page read the same from the cache as from the database", async ({ page }) => {
  test.skip(!CACHE_ON, "the cache is switched off (lib/cached.ts CACHE_ON)");
  test.setTimeout(300_000);
  await logIn(page);
  const pages = new Set(["Watchlist", "Portfolios", "Analytics", "Company"]);
  await flush(); // every entry stale: the first read below is computed from the database, as with the cache off
  await be("owner");
  const fromDatabase = await readAll(page, pages);
  const fromCache = await readAll(page, pages); // the entries the first read stored
  for (const name of pages) {
    expect(fromDatabase[name].length, `${name}: the page has its figures`).toBeGreaterThan(200);
    expect(fromCache[name], `${name}: every word and figure from the cache is the database's`).toBe(fromDatabase[name]);
  }
});
