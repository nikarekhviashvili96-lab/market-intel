// SPEC-0018 step A, part A1 (PLAN-0005) — the menu and its addresses, against the production build and the fake Supabase.
//   AC-1820 "old addresses lead to the new pages in one step": signed in and signed out, the first answer is a permanent
//           redirect straight to the final address, with everything else after "?" kept; the bare address of a section
//           leads a reader, for now, to the first tab they see, and is "not found" for one who sees none.
import { request } from "node:http";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { SITE_URL } from "../playwright.config";
import { FAKE_URL, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

/** Who the database says the session is. */
const be = (role: "owner" | "viewer" | "none") => fetch(`${FAKE_URL}/__fake/today?role=${role}`, { method: "POST" });

test.afterEach(async () => {
  await be("owner");
});

async function fillLogin(page: Page) {
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

async function logIn(page: Page) {
  await page.goto("/login");
  await fillLogin(page);
}

const PERMANENT = [301, 308];
const TEMPORARY = [302, 307];

/** One answer of the site, its redirect not followed: the status, and where it leads as path and query. A redirect to
 *  another origin is shown whole, so it can never pass for one of the site's own. */
async function first(api: APIRequestContext, address: string, baseURL: string) {
  const r = await api.get(address, { maxRedirects: 0 });
  const location = r.headers().location;
  if (location === undefined) return { status: r.status(), to: null };
  const u = new URL(location, baseURL);
  return { status: r.status(), to: u.origin === new URL(baseURL).origin ? u.pathname + u.search : u.href };
}

/** [old address, where it leads for good] */
const MOVED: [string, string][] = [
  ["/markets/news", "/news/global"],
  ["/markets/news?c=x&page=2", "/news/global?c=x&page=2"],
  ["/markets/news?region=ai&c=x&page=2", "/news/ai?c=x&page=2"],
  ["/markets/news?region=georgia", "/news/georgia"],
  ["/markets/news?region=zz", "/news/global"],
  ["/markets/news?region=", "/news/global"],
  ["/markets/news?region=ai&region=georgia", "/news/global"],
  ["/markets/radar", "/regulatory/radar"],
  ["/markets/radar?x=1", "/regulatory/radar?x=1"],
  // SPEC-0017's three
  ["/markets/us-economy", "/economy/united-states"],
  ["/markets/georgia", "/economy/georgia"],
  ["/georgia?x=1", "/economy/georgia?x=1"],
];

test("old addresses lead to the new pages in one step, signed in and signed out", async ({ page, playwright, baseURL }) => {
  test.setTimeout(120_000);
  await logIn(page);
  const signedOut = await playwright.request.newContext({ baseURL });
  for (const [who, api] of [["signed in", page.context().request], ["signed out", signedOut]] as const) {
    for (const [old, now] of MOVED) {
      const one = await first(api, old, baseURL!);
      expect(PERMANENT, `${who} ${old}: a permanent redirect, got ${one.status}`).toContain(one.status);
      expect(one.to, `${who} ${old}`).toBe(now);
      // no second redirect: signed in, the page itself; signed out, only the login stands before it
      const two = await first(api, now, baseURL!);
      expect(two, `${who} ${now}`).toEqual(who === "signed in" ? { status: 200, to: null } : { status: 307, to: "/login" });
    }
  }
  await signedOut.dispose();

  // an old Radar bookmark in the browser opens the Radar with its filter
  await page.goto("/markets/radar?i=fdic");
  expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe("/regulatory/radar?i=fdic");
  await expect(page.getByTestId("radar-count")).toHaveText("2 publications", { timeout: 30_000 });
});

/** One raw request, its path and headers sent exactly as written (a browser or a client library would tidy them). */
const raw = (path: string, headers: Record<string, string> = {}) =>
  new Promise<{ status: number; location: string | undefined }>((resolve, reject) => {
    const { hostname, port } = new URL(SITE_URL);
    request({ hostname, port, path, headers }, (r) => {
      r.resume();
      resolve({ status: r.statusCode ?? 0, location: r.headers.location });
    })
      .on("error", reject)
      .end();
  });

test("old addresses are no way to another site: hostile paths, values and host headers", async () => {
  const PAGES = ["/news/global", "/news/ai", "/news/georgia"];
  const own = (location: string) => new URL(location, SITE_URL);
  for (const query of ["?region=https://evil.example", "?region=//evil.example", "?region=%2F%2Fevil.example", "?region=ai&next=//evil.example", "?//evil.example"]) {
    const r = await raw(`/markets/news${query}`);
    expect(r.status, query).toBe(308);
    expect(own(r.location!).origin, `${query}: ${r.location}`).toBe(SITE_URL);
    expect(PAGES, `${query}: ${r.location}`).toContain(own(r.location!).pathname);
  }
  // an address that only looks like the old one: no redirect at all, or one that stays on the site
  for (const path of ["//evil.example/markets/news", "//evil.example/markets/news?region=ai", "/\\evil.example/markets/news", "/markets/news/..//evil.example"]) {
    const r = await raw(path);
    if (r.location !== undefined) expect(own(r.location).origin, `${path}: ${r.status} ${r.location}`).toBe(SITE_URL);
  }
  // a foreign Host header
  for (const headers of [{ host: "evil.example" }, { "x-forwarded-host": "evil.example" }] as Record<string, string>[]) {
    const r = await raw("/markets/news?region=ai", headers);
    if (r.location !== undefined) expect(own(r.location).origin + own(r.location).pathname, `${JSON.stringify(headers)}: ${r.status} ${r.location}`).toBe(`${SITE_URL}/news/ai`);
  }
});

test("a signed-out visitor with an old Radar bookmark meets the login; signed in as a viewer, the Radar is what a viewer gets today", async ({ page }) => {
  await be("viewer");
  const steps: string[] = [];
  page.on("response", (r) => {
    if (r.request().isNavigationRequest()) steps.push(new URL(r.url()).pathname);
  });
  await page.goto("/markets/radar?i=fdic");
  expect(steps).toEqual(["/markets/radar", "/regulatory/radar", "/login"]);
  await fillLogin(page);
  await page.goto("/markets/radar?i=fdic");
  expect(new URL(page.url()).pathname).toBe("/regulatory/radar");
  // no Radar source is shareable: the page's frame, and not one publication
  await expect(page.getByRole("heading", { level: 1, name: "Radar", exact: true })).toBeVisible();
  await expect(page.getByText("No publications have been loaded yet.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("list", { name: "Regulator publications" })).toHaveCount(0);
});

test("a section's bare address leads to the first tab the reader sees, for now; not found for one who sees none", async ({ page, playwright, baseURL }) => {
  test.setTimeout(120_000);
  await logIn(page);
  const api = page.context().request;
  for (const [bare, tab] of [["/news", "/news/global"], ["/regulatory", "/regulatory/radar"], ["/economy", "/economy/georgia"]] as const) {
    const one = await first(api, bare, baseURL!);
    expect(TEMPORARY, `the owner, ${bare}: a temporary redirect, got ${one.status}`).toContain(one.status);
    expect(one.to, `the owner, ${bare}`).toBe(tab);
  }
  await page.goto("/news");
  expect(new URL(page.url()).pathname).toBe("/news/global");
  await expect(page.getByTestId("news-donut").first()).toBeVisible({ timeout: 30_000 });

  // a viewer sees no tab of News or Regulatory, an account without a role sees none at all
  for (const role of ["viewer", "none"] as const) {
    await be(role);
    for (const bare of ["/news", "/regulatory"]) expect(await first(api, bare, baseURL!), `${role}, ${bare}`).toEqual({ status: 404, to: null });
  }
  await be("owner");

  const signedOut = await playwright.request.newContext({ baseURL });
  for (const bare of ["/news", "/regulatory"]) expect(await first(signedOut, bare, baseURL!), `signed out, ${bare}`).toEqual({ status: 307, to: "/login" });
  await signedOut.dispose();
});

test("an address that names no region of the News is not found", async ({ page }) => {
  await logIn(page);
  await page.goto("/news/mars");
  await expect(page.getByText("could not be found")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("news-donut")).toHaveCount(0);
});
