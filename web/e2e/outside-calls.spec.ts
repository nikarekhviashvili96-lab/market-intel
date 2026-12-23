// SPEC-0016 REQ-1605 / AC-1604 — outside services on page open, counted on the fake (e2e/fake-supabase.ts counts every
// call to its Yahoo/Finnhub, NBG and French stand-ins). One plain request for a page's HTML, read to its end:
//   - the company page asks Yahoo on its first open and not again on the next one inside the cache window
//     (lib/company/cache.ts, 15 minutes per server instance);
//   - every other main page opens with no outside call at all — the Watchlist and Portfolios included, which used to
//     start a Yahoo session on open (D-084).
// ASML.AS is opened by no other check, so its first open here is the server's first.
import { expect, test, type Page } from "@playwright/test";
import { FAKE_URL, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const DEMO_PORTFOLIO = "00000000-0000-4000-8000-0000000000d1";
const NO_OUTSIDE_CALLS = [
  "/", // the home page, Today (REQ-1605: "no other page — Home included")
  "/markets", "/economy/united-states", "/economy/georgia", "/markets/news", "/markets/radar", "/markets/digest",
  "/series/DGS10", "/portfolio", "/portfolio/portfolios",
  `/portfolio/analytics?p=${DEMO_PORTFOLIO}`, `/portfolio/analytics/factsheet?p=${DEMO_PORTFOLIO}`,
];

type Counts = { rest: number; yahoo: number; nbg: number; french: number };

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

/** The fake's counts while one request for `path` is answered to its last byte. */
async function countsFor(page: Page, path: string): Promise<Counts> {
  await fetch(`${FAKE_URL}/__fake/counts`, { method: "POST" });
  const response = await page.context().request.get(path);
  expect(response.status(), path).toBe(200);
  await response.body();
  return (await fetch(`${FAKE_URL}/__fake/counts`)).json() as Promise<Counts>;
}

const outside = (c: Counts) => c.yahoo + c.nbg + c.french;

test("the company page reads Yahoo once per cache window; every other page opens with no outside call", async ({ page }) => {
  test.setTimeout(120_000);
  await logIn(page);
  await page.goto("about:blank"); // nothing prefetches while the requests below are counted

  const first = await countsFor(page, "/company/ASML.AS");
  const second = await countsFor(page, "/company/ASML.AS");
  expect(first.yahoo, "the first open asks Yahoo").toBeGreaterThan(0);
  expect(outside(second), "the second open inside the cache window asks nothing outside").toBe(0);
  expect(second.rest, "the second open still reads the database").toBeGreaterThan(0);

  // PLAN-0006 T11: the newsletter's list and one issue (SPEC-0019 REQ-1901: "opening either page calls no outside
  // service"). The issue is made up and stored in the fake, as the job stores one; taken away again at the end.
  const stored = await fetch(`${FAKE_URL}/__fake/issues`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      title: "Sample issue", period_start: "2026-12-01", period_end: "2026-12-31",
      body: { also_worth_knowing: [{ title: "Sample publication", link: "https://example.test/doc/1.pdf", summary: "Sample summary." }], counts: { read: 1, not_read: 0 } },
    }),
  });
  const { id } = (await stored.json()) as { id: number };
  const NEWSLETTER = ["/regulatory/newsletter", `/regulatory/newsletter/${id}`];

  for (const path of [...NO_OUTSIDE_CALLS, ...NEWSLETTER]) {
    const c = await countsFor(page, path);
    expect(c.rest, `${path} read its data`).toBeGreaterThan(0);
    expect(outside(c), `${path}: outside calls on open`).toBe(0);
  }
  await fetch(`${FAKE_URL}/__fake/reset`, { method: "POST" });
});
