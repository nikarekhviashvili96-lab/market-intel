// PLAN-0006 T11 — the page that shows a stored issue (SPEC-0019 REQ-1901, REQ-1911; AC-1901, AC-1907, AC-1913, the
// page's part). The issues are made up and stored in the fake Supabase the way the newsletter job stores one
// (POST /__fake/issues); nothing here is a real issue and no real database is touched.
//   "who sees what"      the owner sees the link on the Radar, the list and the issue; a viewer and an account without
//                        a role get "not found" at both addresses, with nothing of an issue in the answer and not one
//                        read of the issues; a signed-out visitor gets the login page.
//   "the issue page"     the two titles of AC-1907 letter by letter, the order of the parts, a read item, an unread
//                        item, "From the press release", at 375 and 1440 px with no sideways scroll.
//   "appears at once"    the list is opened, an issue is stored without telling the site, the list is opened again
//                        and the issue is there — the pages are not in the cross-request cache.
//   "stored markup"      a stored body full of markup and script addresses is shown as text and runs nothing.
import { expect, test, type Page } from "@playwright/test";
import { FAKE_URL, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const LIST = "/regulatory/newsletter";
const DECEMBER = "International Regulatory Review — December 2026";
const RANGE = "International Regulatory Review — November 22 to December 21, 2026";
const MARK = "From the press release";
const NOT_READ = "The source could not be read, so it is not summarised here.";

const post = (path: string, body?: unknown) =>
  fetch(`${FAKE_URL}${path}`, { method: "POST", ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) });
/** Who the database says the session is — without telling the site (as e2e/cache.spec.ts does). */
const be = (role: "owner" | "viewer" | "none") => post(`/__fake/today?role=${role}&quiet=1`);
/** Store one issue as the job does; the site is not told. */
async function store(row: Record<string, unknown>): Promise<number> {
  const answer = (await (await post("/__fake/issues", row)).json()) as { id: number };
  return answer.id;
}

const item = (n: number, extra: Record<string, unknown> = {}) => ({
  id: `c${n}`, institution: `Sample Authority ${n}`, date: `2026-12-${String(n).padStart(2, "0")}`, title: `Sample publication ${n}`,
  link: `https://example.test/doc/${n}.pdf`, mark: null, star: false,
  summary: `Sample summary ${n}, first sentence. Sample summary ${n}, second sentence.`, why_it_matters: `Sample reason ${n}.`, rests_on: "document",
  ...extra,
});
/** Items in three of the four topics (the third is empty and so not stored), one "Also worth knowing", two "Could
 *  not be read", three stars; item 2 rests on its press release, and so links to the stored page and carries the mark. */
const BODY = {
  focus: ["Capital", "Crypto-assets"],
  in_short: [{ item: "c1", text: "Sample line one of In short." }, { item: "c4", text: "Sample line two of In short." }],
  topics: [
    // stored out of order on purpose: the page puts the topics in their fixed order itself
    { topic: 4, name: "Sample topic four", items: [item(4, { star: true })] },
    { topic: 1, name: "Sample topic one", items: [item(1, { star: true }), item(2, { mark: MARK, link: "https://example.test/press/2", rests_on: "page" })] },
    { topic: 2, name: "Sample topic two", items: [item(3, { star: true, why_it_matters: null })] },
  ],
  also_worth_knowing: [item(5)],
  could_not_be_read: [
    { institution: "Sample Board 6", date: "2026-12-06", title: "Sample unread 6", link: "https://example.test/unread/6", words: NOT_READ },
    { institution: "Sample Board 7", date: "2026-12-07", title: "Sample unread 7", link: "https://example.test/unread/7", words: NOT_READ },
  ],
  counts: { read: 5, not_read: 2, withheld: 0 },
  always_stay: ["c1"],
  warnings: [],
};
const december = { title: DECEMBER, period_start: "2026-12-01", period_end: "2026-12-31", origin: "scheduled", created_at: "2027-01-03T04:50:00Z", model: "sample", body: BODY };
const range = { title: RANGE, period_start: "2026-11-22", period_end: "2026-12-21", origin: "generated", created_at: "2026-12-22T09:00:00Z", model: "sample", body: { ...BODY, focus: [] } };

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

async function noSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test.beforeEach(async () => {
  await be("owner");
  await post("/__fake/reset"); // no issue stored
});
test.afterEach(async () => {
  await be("owner");
  await post("/__fake/reset");
});

test("who sees what: the owner — the link, the list and the issue; a viewer and an account without a role — not found; signed out — the login", async ({ page, browser, context }) => {
  test.setTimeout(180_000);
  const id = await store(december);
  const ISSUE = `${LIST}/${id}`;

  // signed out: the login page at both addresses, nothing of an issue
  const visitor = await browser.newContext();
  const outside = await visitor.newPage();
  for (const address of [LIST, ISSUE]) {
    await outside.goto(address);
    expect(new URL(outside.url()).pathname, `signed out, ${address}`).toBe("/login");
    await expect(outside.getByLabel("Password")).toBeVisible();
    expect(await outside.content(), `signed out, ${address}`).not.toContain("International Regulatory Review");
  }
  await visitor.close();

  await logIn(page);

  // the owner: the link on the Radar, the list, the issue
  await page.goto("/regulatory/radar");
  await expect(page.getByTestId("radar-count")).toBeVisible({ timeout: 20_000 });
  const link = page.getByTestId("newsletter-link");
  await expect(link).toHaveText("Newsletter");
  await expect(link).toHaveAttribute("href", LIST);
  await link.click();
  await page.waitForURL((u) => u.pathname === LIST);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Newsletter");
  const row = page.getByTestId("issues-list").getByRole("listitem");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(DECEMBER);
  await expect(row).toContainText("Draft");
  await expect(row).toContainText("Monthly");
  await expect(row).toContainText("December 1, 2026 to December 31, 2026");
  await expect(row).toContainText("Focus: Capital, Crypto-assets");
  await expect(row.getByRole("link")).toHaveAttribute("href", ISSUE);
  await row.getByRole("link").click();
  await page.waitForURL((u) => u.pathname === ISSUE);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(DECEMBER);

  // a viewer, then an account without a role: the same session, the database now answers another role
  for (const role of ["viewer", "none"] as const) {
    await be(role);
    await page.goto("about:blank"); // nothing prefetches while the reads below are counted
    for (const address of [LIST, ISSUE]) {
      await post("/__fake/counts");
      const body = await (await context.request.get(address)).text(); // the answer as it left the server
      const counts = (await (await fetch(`${FAKE_URL}/__fake/counts`)).json()) as { detail: Record<string, number> };
      expect(body, `${role}, ${address}`).toContain("could not be found");
      expect(body, `${role}, ${address}`).toMatch(/<meta name="robots" content="noindex"/);
      for (const word of ["International Regulatory Review", "Sample publication", "Sample summary", "Sample unread", "No newsletter yet", "example.test/doc"]) {
        expect(body, `${role}, ${address}: nothing of an issue, not even "${word}"`).not.toContain(word);
      }
      expect(Object.keys(counts.detail).filter((shape) => shape.includes("issues")), `${role}, ${address}: the issues are not even asked for`).toEqual([]);
      // PLAN-0005 T6: the section's menu around the page gives a viewer nothing of the newsletter or of Regulatory either
      expect(body.match(/[">](?:Newsletter|Regulatory|Radar)(?=[\\"<])/g) ?? [], `${role}, ${address}: no hidden name in the answer`).toEqual([]);
      await page.goto(address);
      await expect(page.getByText("could not be found")).toBeVisible();
      await expect(page.getByTestId("issue")).toHaveCount(0);
      await expect(page.getByTestId("issues-list")).toHaveCount(0);
    }
  }

  // a viewer's Radar has no way to the newsletter (an account without a role has no Radar at all)
  await be("viewer");
  await post("/__fake/reset"); // the Radar's kept answer is thrown away; the stored issue goes with it, no longer needed
  await page.goto("/regulatory/radar");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Radar");
  await expect(page.getByTestId("radar-count")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("newsletter-link")).toHaveCount(0);
  expect(await page.content()).not.toContain(LIST);
});

test("an address that is no issue is not found for the owner too, and never reaches the database", async ({ page, context }) => {
  const id = await store(december);
  const refused = await store({ ...december, title: "Refused sample", status: "rejected", reason: "sample", body: null });
  const weekly = await store({ ...december, title: "Weekly sample", kind: "weekly" });
  await logIn(page);
  await page.goto("about:blank");

  for (const bad of ["abc", "0", "-1", "1.5", "1e3", "007", `${id}%20or%201=1`, `eq.${id}`, "99999999999999999999"]) {
    await post("/__fake/counts");
    const body = await (await context.request.get(`${LIST}/${bad}`)).text();
    const counts = (await (await fetch(`${FAKE_URL}/__fake/counts`)).json()) as { detail: Record<string, number> };
    expect(body, bad).toContain("could not be found");
    expect(body, bad).not.toContain("International Regulatory Review");
    expect(Object.keys(counts.detail).filter((shape) => shape.includes("issues")), `${bad}: no read of the issues`).toEqual([]);
  }
  // a refused run, an issue of another kind and an id nobody has: asked for, and not found
  for (const other of [refused, weekly, 987654]) {
    const body = await (await context.request.get(`${LIST}/${other}`)).text();
    expect(body, String(other)).toContain("could not be found");
    for (const word of ["Refused sample", "Weekly sample", "Sample publication"]) expect(body, String(other)).not.toContain(word);
  }
  // … and neither is listed: the list holds the one good regulatory issue
  await page.goto(LIST);
  await expect(page.getByTestId("issues-list").getByRole("listitem")).toHaveCount(1);
  await expect(page.getByTestId("issues-list")).not.toContainText("Refused sample");
  await expect(page.getByTestId("issues-list")).not.toContainText("Weekly sample");
});

for (const [width, height, mobile] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });

    test(`the issue page at ${width} px: the two titles, the order of the parts, a read item, an unread item`, async ({ page }) => {
      const second = await store(range);
      const first = await store(december);
      await logIn(page);

      // the list: newest first by the time written (the December issue was written later, and stored last)
      await page.goto(LIST);
      const rows = page.getByTestId("issues-list").getByRole("listitem");
      await expect(rows).toHaveCount(2);
      await expect(rows.nth(0)).toContainText(DECEMBER);
      await expect(rows.nth(0)).toContainText("Monthly");
      await expect(rows.nth(1)).toContainText(RANGE);
      await expect(rows.nth(1)).toContainText("Generated");
      await noSidewaysScroll(page);

      await page.goto(`${LIST}/${second}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(RANGE);
      await expect(page.getByTestId("issue-period")).toHaveText("November 22, 2026 to December 21, 2026");
      await expect(page.getByTestId("issue-focus")).toHaveCount(0);

      await page.goto(`${LIST}/${first}`);
      const issue = page.getByTestId("issue");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(DECEMBER);
      await expect(page.getByTestId("issue-period")).toHaveText("December 1, 2026 to December 31, 2026");
      await expect(page.getByTestId("issue-draft")).toHaveText("Draft");
      await expect(page.getByTestId("issue-focus")).toHaveText("Focus: Capital, Crypto-assets");
      // the order: In short, the topics in their fixed order with the empty one left out, Also worth knowing, Could
      // not be read, the count line last
      await expect(issue.getByRole("heading", { level: 2 })).toHaveText(["In short", "Sample topic one", "Sample topic two", "Sample topic four", "Also worth knowing", "Could not be read"]);
      await expect(page.getByTestId("issue-topic-3")).toHaveCount(0);
      const last = await issue.evaluate((el) => (el.lastElementChild as HTMLElement).dataset.testid);
      expect(last).toBe("issue-counts");
      await expect(page.getByTestId("issue-counts")).toHaveText("Sources read: 5 · not read: 2");
      await expect(page.getByTestId("issue-in-short").getByRole("listitem")).toHaveText(["Sample line one of In short.", "Sample line two of In short."]);
      await expect(page.getByTestId("issue-star")).toHaveCount(3);

      // a read item: institution, date (en-US), the title as a link to its document, the sentences, "Why it matters"
      const read = page.getByTestId("issue-topic-1").getByTestId("issue-item").nth(0);
      await expect(read).toContainText("Sample Authority 1 · December 1, 2026");
      const title = read.getByRole("link", { name: "Sample publication 1" });
      await expect(title).toHaveAttribute("href", "https://example.test/doc/1.pdf");
      await expect(title).toHaveAttribute("rel", "noopener noreferrer");
      await expect(read).toContainText("Sample summary 1, first sentence. Sample summary 1, second sentence.");
      await expect(read).toContainText("Why it matters: Sample reason 1.");
      await expect(read.getByTestId("issue-star")).toHaveCount(1);
      await expect(read.getByTestId("issue-mark")).toHaveCount(0);
      // AC-1913: the item that rests on its press release says so next to its date and links to the stored page
      const press = page.getByTestId("issue-topic-1").getByTestId("issue-item").nth(1);
      await expect(press).toContainText(`Sample Authority 2 · December 2, 2026 · ${MARK}`);
      await expect(press.getByRole("link", { name: "Sample publication 2" })).toHaveAttribute("href", "https://example.test/press/2");
      await expect(page.getByTestId("issue-mark")).toHaveCount(1);
      // an item the writer gave no "Why it matters" shows none
      await expect(page.getByTestId("issue-topic-2").getByTestId("issue-item")).not.toContainText("Why it matters");
      await expect(page.getByTestId("issue-also").getByTestId("issue-item")).toHaveCount(1);

      // an unread item: only institution, date, title, link and the fixed sentence
      const unread = page.getByTestId("issue-unread");
      await expect(unread).toHaveCount(2);
      await expect(unread.nth(0)).toHaveText(`Sample Board 6 · December 6, 2026Sample unread 6${NOT_READ}`);
      await expect(unread.nth(0).getByRole("link", { name: "Sample unread 6" })).toHaveAttribute("href", "https://example.test/unread/6");
      await expect(unread.nth(0).getByTestId("issue-star")).toHaveCount(0);
      await noSidewaysScroll(page);

      // the way back to the list
      await issue.getByRole("link", { name: "All issues" }).click();
      await page.waitForURL((u) => u.pathname === LIST);
    });
  });
}

// PLAN-0005 T6: the two pages stand in the Regulatory section (lib/menu.json "owns": /regulatory) — the header marks
// Regulatory as the current section, on a phone the bar at the bottom shows, and no menu names the newsletter (the
// section ships with the Radar alone; the way in is the link on the Radar page).
for (const [width, height, mobile] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`the menu on the newsletter pages, ${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });

    test(`Regulatory is the current section at ${width} px, and no menu names the newsletter`, async ({ page }) => {
      const id = await store(december);
      await logIn(page);
      for (const address of [LIST, `${LIST}/${id}`]) {
        await page.goto(address);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        const shown = page.locator('nav[aria-label="Sections"]:visible');
        await expect(shown, `${address}: one menu of sections on screen`).toHaveCount(1);
        await expect(shown.getByRole("link"), `${address}: the five sections`).toHaveText(["Markets", "Economy", "News", "Regulatory", "Portfolio"]);
        await expect(shown.locator('[aria-current="page"]'), `${address}: the current section`).toHaveText(["Regulatory"]);
        // one tab only (the Radar), so no row of tabs; and nothing in any menu reads "Newsletter"
        await expect(page.getByRole("navigation", { name: "Regulatory", exact: true }), `${address}: no row of tabs`).toHaveCount(0);
        const menus = (await page.locator("nav").allInnerTexts()).join(" ");
        expect(menus, `${address}: no "Newsletter" in a menu`).not.toContain("Newsletter");
        const bar = await shown.evaluate((n) => ({ fixed: getComputedStyle(n).position === "fixed", inHeader: document.querySelector("body > header")!.contains(n), gap: Math.abs(n.getBoundingClientRect().bottom - window.innerHeight) }));
        if (mobile) {
          expect([bar.fixed, bar.inHeader], `${address}: on a phone the menu is the bar at the bottom`).toEqual([true, false]);
          expect(bar.gap, `${address}: the bar ends where the screen ends`).toBeLessThanOrEqual(1);
        } else {
          expect(bar.inHeader, `${address}: on a wide screen the menu is in the header`).toBe(true);
        }
        await noSidewaysScroll(page);
      }
    });
  });
}

test("a new issue appears at once: the list is read on every request, nothing of it is kept", async ({ page, context }) => {
  await logIn(page);
  await page.goto(LIST);
  await expect(page.getByTestId("issues-empty")).toHaveText("No newsletter yet");
  await expect(page.getByTestId("issues-list")).toHaveCount(0);

  const id = await store(december); // the job's insert: the site is not told
  await page.goto(LIST);
  await expect(page.getByTestId("issues-list").getByRole("listitem")).toHaveCount(1);
  await expect(page.getByTestId("issues-list")).toContainText(DECEMBER);
  await page.goto(`${LIST}/${id}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(DECEMBER);

  // a second one, a moment later: listed first, and each plain request reads the database again
  await store({ ...range, created_at: "2027-01-04T10:00:00Z" });
  await page.goto("about:blank");
  for (const address of [LIST, `${LIST}/${id}`]) {
    await post("/__fake/counts");
    const answer = await context.request.get(address);
    const body = await answer.text();
    const counts = (await (await fetch(`${FAKE_URL}/__fake/counts`)).json()) as { detail: Record<string, number> };
    expect(Object.entries(counts.detail).filter(([shape]) => shape.startsWith("markets.issues")).reduce((n, [, c]) => n + c, 0), `${address}: one read of the issues per request`).toBe(1);
    expect(answer.headers()["cache-control"] ?? "", `${address}: the answer may not be kept`).toMatch(/no-store|private/);
    expect(body).toContain("International Regulatory Review");
  }
  await page.goto(LIST);
  const rows = page.getByTestId("issues-list").getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText(RANGE);
});

test("stored markup and script addresses are shown as text: nothing of them runs, no stored address but https becomes a link", async ({ page }) => {
  const X = '<img src=x onerror="window.__hit=1"><script>window.__hit=1</script><svg onload="window.__hit=1">';
  const hostile = {
    ...december,
    title: `Hostile ${X}`,
    body: {
      focus: [`focus ${X}`],
      in_short: [{ item: "c1", text: `short ${X}` }, "not an object", null, 5],
      topics: [
        { topic: 1, name: `topic ${X}`, items: [
          item(1, { title: `first ${X}`, institution: `inst ${X}`, summary: `summary ${X}`, why_it_matters: `why ${X}`, link: "javascript:window.__hit=1", mark: X }),
          item(2, { title: "second, a data address", link: "data:text/html,<script>window.__hit=1</script>" }),
          item(3, { title: "third, plain http", link: "http://example.test/plain" }),
          item(4, { title: "fourth, a relative address", link: "/markets" }),
          item(5, { title: "fifth, a real https address" }),
          "not an item", null, { no: "title" },
        ] },
        { topic: "2", items: "not a list" },
      ],
      also_worth_knowing: "not a list",
      could_not_be_read: [{ title: `unread ${X}`, link: " javascript:window.__hit=1", words: `words ${X}`, date: "not a date" }],
      counts: { read: "many", not_read: null },
    },
  };
  const id = await store(hostile);
  const broken = await store({ ...december, title: "Broken body", body: "<script>window.__hit=1</script>", created_at: "2026-12-01T00:00:00Z" });
  const dialogs: string[] = [];
  page.on("dialog", (d) => { dialogs.push(d.message()); void d.dismiss(); });
  await logIn(page);

  // the list shows the hostile title as text
  await page.goto(LIST);
  await expect(page.getByTestId("issues-list").getByRole("listitem").nth(0)).toContainText(`Hostile ${X}`);

  await page.goto(`${LIST}/${id}`);
  const issue = page.getByTestId("issue");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Hostile ${X}`);
  for (const part of ["focus", "short", "topic", "inst", "first", "summary", "why", "unread", "words"]) await expect(issue).toContainText(`${part} ${X}`);
  await expect(issue.locator("img, script, svg, iframe")).toHaveCount(0);
  // the only stored address that became a link is the https one; the rest are plain titles
  const hrefs = await issue.locator("a").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  expect(hrefs).toEqual([LIST, "https://example.test/doc/5.pdf"]);
  for (const title of ["second, a data address", "third, plain http", "fourth, a relative address"]) await expect(issue.getByText(title)).toBeVisible();
  // the mark is the job's fixed words or nothing; a count that is no number leaves the line out
  await expect(page.getByTestId("issue-mark")).toHaveCount(0);
  await expect(page.getByTestId("issue-counts")).toHaveCount(0);
  await expect(page.getByTestId("issue-item")).toHaveCount(5);
  expect(await page.evaluate(() => (window as unknown as { __hit?: number }).__hit), "nothing stored ran").toBeUndefined();
  expect(dialogs).toEqual([]);

  // a body that is no object at all: the title, "Draft", and no error text
  await page.goto(`${LIST}/${broken}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Broken body");
  await expect(page.getByTestId("issue-draft")).toBeVisible();
  await expect(page.getByTestId("issue").getByRole("heading", { level: 2 })).toHaveCount(0);
  await expect(page.getByText("Something went wrong")).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __hit?: number }).__hit)).toBeUndefined();
});
