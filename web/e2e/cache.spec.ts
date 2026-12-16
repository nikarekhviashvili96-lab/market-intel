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
import { E2E_REVALIDATE_VALUE, FAKE_URL, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

// The off-switch (lib/cached.ts CACHE_ON), read from the file's own text: with the cache off the both-orders check
// still runs — the pages must be the same either way — and the two checks of the cache's own effect are skipped.
const CACHE_ON = /^export const CACHE_ON = true;$/m.test(readFileSync(path.resolve(__dirname, "../lib/cached.ts"), "utf-8"));

type Role = "owner" | "viewer";
const post = (path: string) => fetch(`${FAKE_URL}${path}`, { method: "POST" });
/** Who the database says the session is — without telling the site: no entry is thrown away by the switch. */
const be = (role: Role) => post(`/__fake/today?role=${role}&quiet=1`);
/** Every entry stale, as after an ingest run. */
const flush = () => post("/__fake/reset");

const PAGES = [
  { name: "Today", path: "/", ready: '[data-testid="today-links"]' },
  { name: "Overview", path: "/markets", ready: 'section[aria-label="Latest headlines"]' },
  { name: "US Economy", path: "/markets/us-economy", ready: 'section[aria-label="Payrolls and unemployment"]' },
  { name: "Georgia", path: "/markets/georgia", ready: '[data-testid="tile"]' },
  { name: "News", path: "/markets/news", ready: '[data-testid="news-donut"], [data-testid="no-data"], main p' },
  { name: "Radar", path: "/markets/radar", ready: '[data-testid="radar-count"], main p' },
  { name: "Digest", path: "/markets/digest", ready: '[data-testid="digest-full"], main p' },
  { name: "Series", path: "/series/DGS10", ready: '[data-testid="series-chart"], main p' },
] as const;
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
async function readAll(page: Page): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const p of PAGES) {
    await page.goto(p.path);
    await expect(page.locator(p.ready).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("skeleton")).toHaveCount(0, { timeout: 30_000 });
    // a chart draws its axis a moment after its card shows: the text is read once it has stopped changing
    await page.waitForLoadState("networkidle");
    let text = squeeze(await page.locator("main").innerText());
    for (let same = 0, tries = 0; same < 3 && tries < 40; tries++) {
      await page.waitForTimeout(300);
      const next = squeeze(await page.locator("main").innerText());
      same = next === text ? same + 1 : 0;
      text = next;
    }
    out[p.name] = text;
  }
  return out;
}

/** What only the owner may read, taken from the owner's own pages: headlines, Radar items, the digest's headline. */
async function ownerOnlyTexts(page: Page): Promise<string[]> {
  await page.goto("/markets");
  await expect(page.locator('section[aria-label="Latest headlines"] li a').first()).toBeVisible({ timeout: 30_000 });
  const headlines = await page.locator('section[aria-label="Latest headlines"] li a').allInnerTexts();
  await page.goto("/markets/radar");
  await expect(page.getByTestId("radar-count")).toBeVisible({ timeout: 30_000 });
  const radar = await page.locator('main a[href^="https://example.test/radar/"]').allInnerTexts();
  await page.goto("/");
  await expect(page.getByTestId("today-digest-headline")).toBeVisible({ timeout: 30_000 });
  const digest = await page.getByTestId("today-digest-headline").innerText();
  const texts = [...headlines, ...radar, digest].map(squeeze).filter((t) => t.length > 12);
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
  test.setTimeout(600_000);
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
  await be("viewer");
  const viewerAfterOwner = await readAll(page);
  expectNothingOfTheOwner(viewerAfterOwner, ownerOnly);
  for (const p of PAGES) expect(viewerAfterOwner[p.name], `${p.name}: viewer after owner`).toBe(viewerTruth[p.name]);
  await page.goto("/");
  await expect(page.getByTestId("today-links")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("today-portfolio")).toHaveCount(0);
  await expect(page.getByTestId("today-digest")).toHaveCount(0);

  // ---- order 2: viewer first, then owner ----
  await flush();
  await be("viewer");
  const viewerFirst = await readAll(page); // fills the viewer's entries
  for (const p of PAGES) expect(viewerFirst[p.name], `${p.name}: viewer first`).toBe(viewerTruth[p.name]);
  await be("owner");
  const ownerAfterViewer = await readAll(page);
  // the owner gets the owner's rows, not the viewer's emptier entries
  for (const name of ["Overview", "Radar", "Digest", "News", "Georgia"]) {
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
    for (const p of PAGES) {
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
        expect(warm.rest, `${role} ${p.name}: warm — ${JSON.stringify(warm.detail)}`).toBeLessThanOrEqual(1);
      } else {
        expect(warm.rest, `${role} ${p.name}: warm is not more than cold`).toBeLessThanOrEqual(cold.rest);
      }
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
    await page.goto("/markets/radar");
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
