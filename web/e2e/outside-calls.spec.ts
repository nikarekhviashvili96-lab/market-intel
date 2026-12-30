// SPEC-0016 REQ-1605 / AC-1604 — outside services on page open, counted on the fake (e2e/fake-supabase.ts counts every
// call to its Yahoo/Finnhub, NBG and French stand-ins). One plain request for a page's HTML, read to its end:
//   - the company page asks Yahoo on its first open and not again on the next one inside the cache window
//     (lib/company/cache.ts, 15 minutes per server instance);
//   - every other main page opens with no outside call at all — the Watchlist and Portfolios included, which used to
//     start a Yahoo session on open (D-084).
// ASML.AS is opened by no other check, so its first open here is the server's first.
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { FAKE_URL, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const DEMO_PORTFOLIO = "00000000-0000-4000-8000-0000000000d1";
const NO_OUTSIDE_CALLS = [
  "/", // the home page, Today (REQ-1605: "no other page — Home included")
  "/markets", "/economy/united-states", "/economy/georgia", "/economy/euro-area", "/economy/united-kingdom", "/economy/japan", "/news/global", "/regulatory/radar", "/markets/digest",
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
  // PLAN-0017 T5 (SPEC-0026 M-2603): the list of companies, an ordinary company and a bank — the database only
  // PLAN-0017 T8: Compare, with its table and with the stored closes of "Price over time"
  const COMPANIES = ["/companies", "/companies/ZZTOOL", "/companies/ZZBANK", "/companies/compare?companies=ZZTOOL,ZZBANK", "/companies/compare?companies=ZZTOOL,ZZBANK&angle=price"];

  // PLAN-0007 T3 (SPEC-0022 REQ-2208): what the Generate form asks when it opens and at every choice — the database only
  const FORM = ["choice=since&skip=1", "choice=range&from=2026-11-24&to=2026-11-28&skip=0", "choice=month&month=2026-11&skip=1"].map((q) => `/api/newsletter/generate?${q}`);

  for (const path of [...NO_OUTSIDE_CALLS, ...NEWSLETTER, ...COMPANIES, ...FORM]) {
    const c = await countsFor(page, path);
    expect(c.rest, `${path} read its data`).toBeGreaterThan(0);
    expect(outside(c), `${path}: outside calls on open`).toBe(0);
  }
  await fetch(`${FAKE_URL}/__fake/reset`, { method: "POST" });
});

// PLAN-0005 T6 (SPEC-0018 REQ-1814, REQ-1818): every page the menu knows, read from the menu's own list, so a tab added
// later is opened here too. A viewer who types the address of a tab hidden from them is answered without an outside call.
test("every page of the menu opens with no outside call, for the owner and for a viewer; signed out it leads to the login", async ({ page, playwright, baseURL }) => {
  test.setTimeout(120_000);
  const menu = JSON.parse(readFileSync(path.resolve(__dirname, "../lib/menu.json"), "utf-8")) as { sections: { tabs: { href: string }[] }[] };
  // the group's five pages stand under one tab, so they are named here (PLAN-0010 T12); their figures are switched on
  const pages = [...menu.sections.flatMap((s) => s.tabs.map((t) => t.href)), ...["kazakhstan", "uzbekistan", "kyrgyzstan", "armenia", "azerbaijan"].map((c) => `/economy/${c}`)];
  expect(pages).toEqual(expect.arrayContaining(["/markets", "/economy/georgia", "/news/global", "/news/ai", "/news/georgia", "/regulatory/radar", "/portfolio", "/economy/emerging-markets"]));
  const emerging = (on: 0 | 1) => fetch(`${FAKE_URL}/__fake/economy?emerging=${on}`, { method: "POST" });
  await emerging(1);
  const be = (role: "owner" | "viewer") => fetch(`${FAKE_URL}/__fake/today?role=${role}`, { method: "POST" });
  await logIn(page);
  await page.goto("about:blank");
  try {
    for (const role of ["owner", "viewer"] as const) {
      await be(role);
      for (const address of pages) {
        const c = await countsFor(page, address);
        expect(c.rest, `${role} ${address} asked the database`).toBeGreaterThan(0);
        expect(outside(c), `${role} ${address}: outside calls on open`).toBe(0);
      }
    }
  } finally {
    await be("owner");
    await emerging(0);
  }
  // The newsletter's list is a tab of the Regulatory section since PLAN-0006 T20, so the list above opens it once
  // already; one issue stands under that tab and is in no list. Both again here with an issue stored: the owner gets
  // them, a viewer is told "not found" — for both with no outside call.
  const stored = await fetch(`${FAKE_URL}/__fake/issues`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    // the list's card shows the part of the title after the dash (the period), the issue page the whole title
    body: JSON.stringify({ title: "Sample issue — Sample period", period_start: "2026-12-01", period_end: "2026-12-31", body: { counts: { read: 0, not_read: 0 } } }),
  });
  const { id } = (await stored.json()) as { id: number };
  const newsletter = ["/regulatory/newsletter", `/regulatory/newsletter/${id}`];
  try {
    for (const role of ["owner", "viewer"] as const) {
      await be(role);
      for (const address of newsletter) {
        const c = await countsFor(page, address);
        expect(c.rest, `${role} ${address} asked the database`).toBeGreaterThan(0);
        expect(outside(c), `${role} ${address}: outside calls on open`).toBe(0);
        // the page is streamed, so a viewer's "not found" arrives inside an answer that began as 200; the issue is the owner's alone
        const body = await (await page.context().request.get(address)).text();
        expect(body.includes("Sample period"), `${role} ${address}: the issue is in the answer`).toBe(role === "owner");
      }
    }
  } finally {
    await be("owner");
    await fetch(`${FAKE_URL}/__fake/reset`, { method: "POST" });
  }
  const signedOut = await playwright.request.newContext({ baseURL });
  for (const address of [...pages, ...newsletter]) {
    const r = await signedOut.get(address, { maxRedirects: 0 });
    expect(r.status(), `signed out ${address}`).toBe(307);
    expect(new URL(r.headers().location, baseURL).pathname, `signed out ${address}`).toBe("/login");
  }
  await signedOut.dispose();
});
