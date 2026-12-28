// PLAN-0006 T11 — the page that shows a stored issue (SPEC-0019 REQ-1901, REQ-1911; AC-1901, AC-1907, AC-1913, the
// page's part). The issues are made up and stored in the fake Supabase the way the newsletter job stores one
// (POST /__fake/issues); nothing here is a real issue and no real database is touched.
// PLAN-0006 T20 — the look (the owner's nine points, 2026-12-23): the two Regulatory tabs, the head, "In short", the
// topics' pills, the two columns, the disclosure, the list page, the links and the logos — at 375 and 1440 px, in
// light and dark, with the accessibility scan, no sideways scroll, and pictures under test-results/screens.
//   "who sees what"      the owner sees the Newsletter tab beside the Radar, the list and the issue; a viewer and an account without
//                        a role get "not found" at both addresses, with nothing of an issue in the answer and not one
//                        read of the issues; a signed-out visitor gets the login page.
//   "the issue page"     the two titles of AC-1907 letter by letter, the order of the parts, a read item, an unread
//                        item, "From the press release", at 375 and 1440 px with no sideways scroll.
//   "appears at once"    the list is opened, an issue is stored without telling the site, the list is opened again
//                        and the issue is there — the pages are not in the cross-request cache.
//   "the list page"      (the owner's words of 2026-12-25) every issue one small card of one size in a grid, the whole card one
//                        link, by mouse and by keyboard.
//   "the generate form"  (PLAN-0007 T3, SPEC-0022) the three choices, the tick, the period in words, the counts, "nothing
//                        new", a start and its steps; GitHub is never asked: this file answers for the run list itself.
//   "stored markup"      a stored body full of markup and script addresses is shown as text and runs nothing.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { DEMO_PORTFOLIO, E2E_SITE_URL, FAKE_URL, SELL_PORTFOLIO, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const LIST = "/regulatory/newsletter";
const NAME = "International Regulatory Review";
/** The section's row of tabs: a navigation landmark with the section's name. */
const tabs = (page: Page) => page.getByRole("navigation", { name: "Regulatory", exact: true });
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

/** Where an answer says "newsletter" (any letter case) outside the address the reader typed. The address is taken
 *  out first in the two ways the framework writes it back: whole ("/regulatory/newsletter") and cut into its parts,
 *  where the part stands alone between quotation marks, in small letters ("regulatory","newsletter"). Every place
 *  left — a label, a name, a link's text, a longer word — is returned with the letters around it. */
function elsewhere(body: string): string[] {
  const rest = body.replaceAll(LIST, "/regulatory/…").replace(/(\\?")newsletter\1/g, "$1…$1");
  return [...rest.matchAll(/[\s\S]{0,60}newsletter[\s\S]{0,60}/gi)].map((m) => m[0]);
}

/** Switch the theme the way the header's button does (the attribute on <html>), and check that the section's tabs
 *  take their new colours at once: a segment that fades is unreadable half-way — dark letters on a darkening fill —
 *  and the accessibility scan that follows would meet it there (CI run 51425153852; lib/nav.ts SEGMENT). */
async function setTheme(page: Page, scheme: "light" | "dark") {
  const fading = await page.evaluate((t) => {
    document.documentElement.dataset.theme = t;
    return [...document.querySelectorAll('nav[aria-label="Regulatory"] a')].map((a) => {
      void getComputedStyle(a).color; // the new colours are worked out now, so a fade would have begun
      return a.getAnimations().length;
    });
  }, scheme);
  expect(fading, `${scheme}: the three tabs, and no colour of theirs on its way`).toEqual([0, 0, 0]);
  await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
}

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

const GENERATE = "/api/newsletter/generate";
const RUNS = { remaining: 2, reason: "ok", nextAt: null, latest: null, phase: null };
/** The run list and a start are answered here — the test site has no GitHub token and asks GitHub nothing; what a
 *  choice holds is the site's own answer. Returns the presses, and lets the check change the run list's answer. */
async function answerRuns(page: Page) {
  const github = { state: RUNS as Record<string, unknown>, presses: [] as unknown[] };
  await page.route((url) => url.pathname === GENERATE && !url.searchParams.has("choice"), (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: github.state });
    github.presses.push(route.request().postDataJSON());
    return route.fulfill({ status: 202, json: { ...RUNS, remaining: 1 } });
  });
  return github;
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

test("who sees what: the owner — the tab, the list and the issue; a viewer and an account without a role — not found; signed out — the login", async ({ page, browser, context }) => {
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

  // the owner: the tabs on the Radar (point 1) — no text link any more —, the list, the issue. (Research is the third
  // tab since the owner's order of 2026-12-28; its own checks are in e2e/research.spec.ts.)
  await page.goto("/regulatory/radar");
  await expect(page.getByTestId("radar-count")).toBeVisible({ timeout: 20_000 });
  await expect(tabs(page).getByRole("link")).toHaveText(["Radar", "Newsletter", "Research"]);
  await expect(tabs(page).locator('[aria-current="page"]')).toHaveText(["Radar"]);
  await expect(page.getByTestId("newsletter-link")).toHaveCount(0);
  await expect(page.locator(`main a[href="${LIST}"]`), "the Radar page itself has no link to the newsletter").toHaveCount(0);
  const tab = tabs(page).getByRole("link", { name: "Newsletter" });
  await expect(tab).toHaveAttribute("href", LIST);
  await tab.click();
  await page.waitForURL((u) => u.pathname === LIST);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(NAME);
  await expect(tabs(page).locator('[aria-current="page"]')).toHaveText(["Newsletter"]);
  const card = page.getByTestId("issue-card");
  await expect(card).toHaveCount(1);
  await expect(card).toHaveAttribute("href", ISSUE);
  await expect(card.getByRole("heading", { level: 2 })).toHaveText("December 2026");
  await expect(card).toHaveText("MonthlyDraftDecember 2026Sample line one of In short.5 stories · 1 min read");
  await card.click();
  await page.waitForURL((u) => u.pathname === ISSUE);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(NAME);
  await expect(page.getByTestId("issue-period")).toHaveText("December 2026");
  await expect(tabs(page).locator('[aria-current="page"]'), "one issue stands under the Newsletter tab").toHaveText(["Newsletter"]);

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
      expect(body.match(/[">](?:Newsletter|Research|Regulatory|Radar)(?=[\\"<])/g) ?? [], `${role}, ${address}: no hidden name in the answer`).toEqual([]);
      // PLAN-0006 T20 (review S2): the word "newsletter", in any letter case, is nowhere in the answer but in the address
      // the reader typed themselves — not in a loading label streamed before the role is known, not in a name, not in
      // a link. Every place it stands is listed with the letters around it, so a failure shows where.
      expect(elsewhere(body), `${role}, ${address}: "newsletter" outside the typed address`).toEqual([]);
      await page.goto(address);
      await expect(page.getByText("could not be found")).toBeVisible();
      await expect(page.getByTestId("issue")).toHaveCount(0);
      await expect(page.getByTestId("issues-list")).toHaveCount(0);
      // PLAN-0006 T20: no row of tabs, and no word "Newsletter" anywhere on the page a viewer is shown
      await expect(tabs(page), `${role}, ${address}: no row of tabs`).toHaveCount(0);
      await expect(page.getByText("Newsletter", { exact: false }), `${role}, ${address}: the tab's name is nowhere`).toHaveCount(0);
    }
  }

  // a viewer's Radar has no way to the newsletter (an account without a role has no Radar at all)
  await be("viewer");
  await post("/__fake/reset"); // the Radar's kept answer is thrown away; the stored issue goes with it, no longer needed
  await page.goto("/regulatory/radar");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Radar");
  await expect(page.getByTestId("radar-count")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("newsletter-link")).toHaveCount(0);
  await expect(tabs(page), "a viewer has no row of Regulatory tabs").toHaveCount(0);
  expect(await page.content()).not.toContain(LIST);
  expect(await page.content()).not.toContain("Newsletter");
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
  await expect(page.getByTestId("issue-card")).toHaveCount(1);
  await expect(page.getByTestId("issues-list")).not.toContainText("Refused sample");
  await expect(page.getByTestId("issues-list")).not.toContainText("Weekly sample");
});

/** The look's own issue: the made-up one, with three institutions that show the three kinds of tile — a file saved with
 *  the site (EBA), an institution of the Radar's list without a file (ESRB: its own domain through the image route) and
 *  a name nobody knows (initials). */
const LOOK = {
  ...december,
  body: {
    ...BODY,
    topics: [
      { topic: 4, name: "Sample topic four", items: [item(4, { star: true, institution: "ESRB" })] },
      { topic: 1, name: "Sample topic one", items: [item(1, { star: true, institution: "European Banking Authority" }), item(2, { mark: MARK, link: "https://example.test/press/2", rests_on: "page" })] },
      { topic: 2, name: "Sample topic two", items: [item(3, { star: true, why_it_matters: null })] },
    ],
  },
};

/** The image route's requests are answered here, so the site's server never asks an outside logo source in a test; the
 *  addresses asked for are kept. */
async function noOutsideLogos(page: Page): Promise<string[]> {
  const asked: string[] = [];
  await page.route("**/_next/image**", (route) => {
    asked.push(decodeURIComponent(new URL(route.request().url()).searchParams.get("url") ?? ""));
    return route.fulfill({ status: 404, body: "" });
  });
  return asked;
}

async function scan(page: Page, what: string) {
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), what).toEqual([]);
}

for (const [width, height, mobile] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });

    test(`the issue page at ${width} px: the head, In short, the pills, the two columns, the disclosure, the links, the logos — light and dark`, async ({ page }) => {
      test.setTimeout(180_000);
      const second = await store(range);
      const first = await store(LOOK);
      const asked = await noOutsideLogos(page);
      await logIn(page);

      // an issue made for a range of dates: the same name, the range under it, no focus line
      await page.goto(`${LIST}/${second}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(NAME);
      await expect(page.getByTestId("issue-period")).toHaveText("November 22 to December 21, 2026");
      await expect(page.getByTestId("issue-facts")).toHaveText("Draft· Generated· 5 stories· 1 min read");
      await expect(page.getByTestId("issue-focus")).toHaveCount(0);

      await page.goto(`${LIST}/${first}`);
      const issue = page.getByTestId("issue");
      // point 2 — AC-1907's title, letter by letter, in the head's two lines; then the quiet line
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(NAME);
      await expect(page.getByTestId("issue-period")).toHaveText("December 2026");
      expect(`${await page.getByRole("heading", { level: 1 }).innerText()} — ${await page.getByTestId("issue-period").innerText()}`).toBe(DECEMBER);
      await expect(page.getByTestId("issue-draft")).toHaveText("Draft");
      await expect(page.getByTestId("issue-facts")).toHaveText("Draft· Monthly· 5 stories· 1 min read");
      await expect(page.getByTestId("issue-focus")).toHaveText("Focus: Capital, Crypto-assets");
      const head = await page.evaluate(() => {
        const top = (id: string) => document.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect().top;
        const size = (el: Element) => parseFloat(getComputedStyle(el).fontSize);
        return { h1: document.querySelector("h1")!.getBoundingClientRect().top, period: top("issue-period"), facts: top("issue-facts"), sizes: [size(document.querySelector("h1")!), size(document.querySelector('[data-testid="issue-period"]')!), size(document.querySelector('[data-testid="issue-facts"]')!)] };
      });
      expect(head.h1, "the title, then the period under it").toBeLessThan(head.period);
      expect(head.period, "then the quiet line").toBeLessThan(head.facts);
      expect(head.sizes[0], "the title is the largest").toBeGreaterThan(head.sizes[1]);
      expect(head.sizes[1], "the quiet line is the smallest").toBeGreaterThan(head.sizes[2]);

      // the order: In short, the topics in their fixed order with the empty one left out, Also worth knowing; then the
      // disclosure, the count line and the logos' credit
      await expect(issue.getByRole("heading", { level: 2 })).toHaveText(["In short", "Sample topic one", "Sample topic two", "Sample topic four", "Also worth knowing"]);
      await expect(page.getByTestId("issue-topic-3")).toHaveCount(0);
      const parts = await issue.evaluate((el) => [...el.children].slice(-3).map((c) => (c as HTMLElement).dataset.testid));
      expect(parts).toEqual(["issue-unread-list", "issue-counts", "issue-logo-credit"]);
      await expect(page.getByTestId("issue-counts")).toHaveText("Sources read: 5 · not read: 2");

      // point 3 — In short: a flat panel (a border, no shadow), its points one under another with a thin rule between
      const short = page.getByTestId("issue-in-short");
      await expect(short.getByRole("listitem")).toHaveText(["Sample line one of In short.", "Sample line two of In short."]);
      const panel = await short.evaluate((el) => {
        const s = getComputedStyle(el);
        const lines = [...el.querySelectorAll("li")].map((li) => getComputedStyle(li));
        return { border: s.borderTopWidth, shadow: s.boxShadow, rules: lines.map((l) => `${l.borderTopWidth}/${l.borderBottomWidth}`) };
      });
      expect(panel.border).toBe("1px");
      expect(panel.shadow).toBe("none");
      expect(panel.rules.filter((r) => r !== "0px/0px"), "one thin rule between the two points").toHaveLength(1);

      // point 4 — one pill per topic with its count; a click jumps to that topic
      const pills = page.getByTestId("issue-topics").getByRole("link");
      await expect(pills).toHaveText(["Sample topic one2", "Sample topic two1", "Sample topic four1"]);
      await expect(page.getByTestId("issue-topic-count")).toHaveText(["2", "1", "1"]);
      const below = await page.evaluate(() => document.querySelector('[data-testid="issue-in-short"]')!.getBoundingClientRect().bottom <= document.querySelector('[data-testid="issue-topics"]')!.getBoundingClientRect().top);
      expect(below, "the pills stand under In short").toBe(true);
      if (mobile) expect((await pills.first().boundingBox())!.height, "a target of 44 px on a phone").toBeGreaterThanOrEqual(44);
      await pills.nth(2).click();
      await expect(page).toHaveURL(/#topic-4$/);
      await expect(page.getByTestId("issue-topic-4").getByRole("heading", { level: 2 })).toBeInViewport();
      await expect(page.getByTestId("issue-star")).toHaveCount(3);

      // point 5 — a story: left the logo, the name, the date and "Top story"; right the headline, the summary and
      // "Why it matters" on the accent tint. Two columns on a wide screen, one on a phone.
      const read = page.getByTestId("issue-topic-1").getByTestId("issue-item").nth(0);
      const source = read.getByTestId("issue-item-source");
      await expect(source).toHaveText("EBEuropean Banking AuthorityDecember 1, 2026Top story");
      await expect(read.getByTestId("issue-star")).toHaveText("Top story");
      const title = read.getByRole("link", { name: "Sample publication 1" });
      await expect(title).toHaveAttribute("href", "https://example.test/doc/1.pdf");
      await expect(read.getByRole("heading", { level: 3 })).toHaveText("Sample publication 1");
      await expect(read).toContainText("Sample summary 1, first sentence. Sample summary 1, second sentence.");
      await expect(read.getByTestId("issue-why")).toHaveText("Why it matters: Sample reason 1.");
      await expect(read.getByTestId("issue-mark")).toHaveCount(0);
      const boxes = { left: (await source.boundingBox())!, right: (await read.getByRole("heading", { level: 3 }).boundingBox())! };
      if (mobile) {
        expect(boxes.right.y, "one column on a phone: the headline under the source").toBeGreaterThanOrEqual(boxes.left.y + boxes.left.height);
      } else {
        expect(boxes.left.x + boxes.left.width, "two columns: the source left of the headline").toBeLessThanOrEqual(boxes.right.x);
        expect(Math.abs(boxes.left.y - boxes.right.y), "… and beside it").toBeLessThan(12);
      }
      // AC-1913: the item that rests on its press release says so under its date and links to the stored page
      const press = page.getByTestId("issue-topic-1").getByTestId("issue-item").nth(1);
      await expect(press.getByTestId("issue-item-source")).toHaveText(`SASample Authority 2December 2, 2026${MARK}`);
      await expect(press.getByRole("link", { name: "Sample publication 2" })).toHaveAttribute("href", "https://example.test/press/2");
      await expect(page.getByTestId("issue-mark")).toHaveCount(1);
      await expect(press.getByTestId("issue-star")).toHaveCount(0);
      // an item the writer gave no "Why it matters" shows none
      await expect(page.getByTestId("issue-topic-2").getByTestId("issue-item")).not.toContainText("Why it matters");
      await expect(page.getByTestId("issue-also").getByTestId("issue-item")).toHaveCount(1);

      // point 9 — the logos: the site's own file where it exists; the institution's own domain through the image
      // route otherwise (answered here, so no outside call); initials in the same tile for the rest
      const tile = (topic: number, n: number) => page.getByTestId(`issue-topic-${topic}`).getByTestId("issue-item").nth(n).locator("[data-logo]");
      await expect(tile(1, 0), "a saved file").toHaveAttribute("data-logo", "picture");
      await expect(tile(1, 0).locator("img"), "the site's own file, not the image route").toHaveAttribute("src", new RegExp(`^(${E2E_SITE_URL.replaceAll(".", "\\.")})?/logos/eba\\.png$`));
      await expect(tile(1, 1), "a name nobody knows").toHaveAttribute("data-logo", "initials");
      await expect(tile(1, 1)).toHaveText("SA");
      await expect(tile(1, 1).locator("img")).toHaveCount(0);
      await expect(tile(4, 0), "no saved file and no picture from the route: the initials stay").toHaveAttribute("data-logo", "initials");
      await expect(tile(4, 0)).toHaveText("ES");
      await expect.poll(() => asked, "the route was asked for the institution's own domain, and for nothing else").toEqual(expect.arrayContaining(["https://logos.hunter.io/esrb.europa.eu"]));
      expect([...new Set(asked)]).toEqual(["https://logos.hunter.io/esrb.europa.eu"]);
      const sizes = await page.locator("[data-logo]").evaluateAll((els) => els.map((e) => { const s = getComputedStyle(e); return `${s.width} ${s.height} ${s.borderTopLeftRadius} ${s.borderTopWidth}`; }));
      expect(new Set(sizes), "one tile for all: 30 px, radius 6, a 1 px border").toEqual(new Set(["30px 30px 6px 1px"]));
      await expect(page.getByTestId("issue-logo-credit")).toContainText("Hunter (logos.hunter.io)");

      // point 6 — what could not be read or may not be summarised: one disclosure at the end, closed, with the count
      const box = page.getByTestId("issue-unread-list");
      await expect(issue.locator("details")).toHaveCount(1);
      await expect(box.locator("summary")).toHaveText("Could not be read or not summarised (2)");
      expect(await box.evaluate((d) => (d as HTMLDetailsElement).open), "closed until asked for").toBe(false);
      const unread = page.getByTestId("issue-unread");
      await expect(unread).toHaveCount(2);
      await expect(unread.nth(0)).toBeHidden();
      await box.locator("summary").click();
      await expect(unread.nth(0)).toBeVisible();
      await expect(unread.nth(0)).toHaveText(`Sample Board 6 · December 6, 2026Sample unread 6${NOT_READ}`);
      await expect(unread.nth(0).getByRole("link", { name: "Sample unread 6" })).toHaveAttribute("href", "https://example.test/unread/6");
      await expect(unread.nth(0).getByTestId("issue-star")).toHaveCount(0);

      // point 8 — every link to a source opens in a new tab, with rel="noopener noreferrer"; the site's own do not
      const links = await issue.locator("a").evaluateAll((as) => as.map((a) => [a.getAttribute("href"), a.getAttribute("target"), a.getAttribute("rel")]));
      const outside = links.filter(([href]) => href!.startsWith("https://"));
      expect(outside.map(([href]) => href)).toEqual([1, 2, 3, 4, 5].map((n) => (n === 2 ? "https://example.test/press/2" : `https://example.test/doc/${n}.pdf`)).concat(["https://example.test/unread/6", "https://example.test/unread/7"]));
      for (const [href, target, rel] of outside) expect([target, rel], href!).toEqual(["_blank", "noopener noreferrer"]);
      for (const [href, target] of links.filter((l) => !outside.includes(l))) expect(target, `${href}: a link of the site opens in the same tab`).toBeNull();

      // both themes: the accessibility scan with the disclosure open, no sideways scroll, a picture
      for (const scheme of ["light", "dark"] as const) {
        await setTheme(page, scheme);
        await page.evaluate(() => window.scrollTo(0, 0));
        await scan(page, `the issue, ${scheme}, ${width} px`);
        await noSidewaysScroll(page);
        const tint = await read.getByTestId("issue-why").evaluate((el) => getComputedStyle(el).backgroundColor);
        expect(tint.replace(/\s/g, ""), `${scheme}: "Why it matters" stands on the accent tint`).toBe(scheme === "light" ? "rgba(43,90,158,0.1)" : "rgba(224,172,121,0.14)"); // light: the tint of the accent of the owner's order of 2026-12-26 (#2B5A9E)
        await page.screenshot({ path: `test-results/screens/newsletter-issue-${scheme}-${width}.png`, fullPage: true });
      }
      await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });

      // the way back to the list
      await issue.getByRole("link", { name: "All issues" }).click();
      await page.waitForURL((u) => u.pathname === LIST);
    });

    // the owner's words of 2026-12-25, in place of point 7 (the newest large, the older ones as rows)
    test(`the list page at ${width} px: every issue one small card of one size in a grid, the whole card one link, by mouse and by keyboard — light and dark`, async ({ page }) => {
      test.setTimeout(120_000);
      const LONG = "Sample first point that is much longer than two lines of a small card can hold, so that the card has to cut it: the authority published its final guidelines, the consultation closed, and the new rules apply to every bank from July 2027 onwards without a transition period.";
      const fourth = await store({ ...range, title: `${NAME} — September 2026`, period_start: "2026-09-01", period_end: "2026-09-30", origin: "scheduled", created_at: "2026-10-03T04:50:00Z", body: { ...BODY, in_short: [] } });
      const third = await store({ ...range, title: `${NAME} — October 2026`, period_start: "2026-10-01", period_end: "2026-10-31", origin: "scheduled", created_at: "2026-11-03T04:50:00Z", body: { ...BODY, in_short: [{ item: "c1", text: LONG }] } });
      const second = await store(range);
      const newest = await store(december);
      await answerRuns(page);
      await logIn(page);
      await page.goto(LIST);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText([NAME]);
      await expect(page.locator("main").getByText(NAME), "the name once, on no card").toHaveCount(1);
      for (const gone of ["each issue as it was written", "Read the issue", "Earlier issues", "written", "Sample line two of In short."]) await expect(page.locator("main"), gone).not.toContainText(gone);
      await expect(tabs(page).locator('[aria-current="page"]')).toHaveText(["Newsletter"]);

      // newest first; what each card says
      const cards = page.getByTestId("issue-card");
      await expect(cards).toHaveText([
        "MonthlyDraftDecember 2026Sample line one of In short.5 stories · 1 min read",
        "GeneratedDraftNovember 22 to December 21, 2026Sample line one of In short.5 stories · 1 min read",
        `MonthlyDraftOctober 2026${LONG}5 stories · 1 min read`,
        "MonthlyDraftSeptember 20265 stories · 1 min read",
      ]);
      expect(await cards.evaluateAll((as) => as.map((a) => [a.tagName, a.getAttribute("href"), a.getAttribute("target"), a.querySelectorAll("a, button").length]))).toEqual([newest, second, third, fourth].map((id) => ["A", `${LIST}/${id}`, null, 0]));
      await expect(page.getByRole("link", { name: "Monthly Draft December 2026 Sample line one of In short. 5 stories · 1 min read", exact: true }), "the card's text is the link's name, once").toHaveCount(1);

      // one size, one column on a phone and three on a wide screen; the long point is cut at two lines
      const look = await page.evaluate(() => {
        const round = (n: number) => Math.round(n);
        const boxes = [...document.querySelectorAll('[data-testid="issue-card"]')].map((el) => el.getBoundingClientRect());
        const points = [...document.querySelectorAll('[data-testid="issue-card-point"]')].map((el) => ({ lines: el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight), cut: el.scrollHeight > el.clientHeight }));
        return { sizes: boxes.map((b) => `${round(b.width)}x${round(b.height)}`), lefts: new Set(boxes.map((b) => round(b.left))).size, tallest: Math.max(...boxes.map((b) => b.height)), points };
      });
      expect(new Set(look.sizes).size, `all cards one size: ${look.sizes.join(", ")}`).toBe(1);
      expect(look.lefts, "cards beside each other").toBe(mobile ? 1 : 3);
      expect(look.tallest, "a card is small").toBeLessThan(240);
      for (const p of look.points) expect(p.lines, "at most two lines").toBeLessThanOrEqual(2.05);
      expect(look.points[2].cut, "the long point is cut").toBe(true);

      for (const scheme of ["light", "dark"] as const) {
        await setTheme(page, scheme);
        await scan(page, `the list, ${scheme}, ${width} px`);
        await noSidewaysScroll(page);
        await page.screenshot({ path: `test-results/screens/newsletter-list-${scheme}-${width}.png`, fullPage: true });
      }
      await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });

      // by keyboard: after the section's tabs (the last of them is Research) comes "Generate newsletter", then the
      // first card, with the site's focus ring; Enter opens it
      await tabs(page).getByRole("link").last().focus();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Generate newsletter" })).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(cards.nth(0)).toBeFocused();
      const ring = await cards.nth(0).evaluate((el) => {
        const s = getComputedStyle(el);
        const probe = document.createElement("span");
        probe.style.color = "var(--ring)";
        document.body.append(probe);
        const token = getComputedStyle(probe).color;
        probe.remove();
        return { visible: el.matches(":focus-visible"), outline: `${s.outlineStyle} ${s.outlineWidth}`, token: s.outlineColor === token };
      });
      expect(ring, "the site's focus ring").toEqual({ visible: true, outline: "solid 2px", token: true });
      await page.keyboard.press("Tab");
      await expect(cards.nth(1), "one stop a card").toBeFocused();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Enter");
      await page.waitForURL((u) => u.pathname === `${LIST}/${newest}`);
      await expect(page.getByTestId("issue-period")).toHaveText("December 2026");

      // by mouse, on the card's quiet last line: the whole card is the link
      await page.goto(LIST);
      await cards.nth(1).getByTestId("issue-card-facts").click();
      await page.waitForURL((u) => u.pathname === `${LIST}/${second}`);
      await expect(page.getByTestId("issue-period")).toHaveText("November 22 to December 21, 2026");
      expect(page.context().pages(), "the same tab").toHaveLength(1);
    });
  });
}

for (const [width, height, mobile] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`the generate form, ${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });

    test(`the generate form at ${width} px: three choices, the tick, the counts, nothing new, a start — light and dark`, async ({ page }) => {
      test.setTimeout(120_000);
      // the sample Radar: 21 items from 24 to 28 November, 10 of them from sources that may not be summarised; this issue
      // had the 8 of the last two days. And 11 fresh ones of the last 80 hours, which no issue had.
      await store({ ...december, title: "Sample issue", period_start: "2026-11-27", period_end: "2026-11-28", asked_at: "2026-11-28T23:00:00Z" });
      await post("/__fake/today?role=owner&radar=1&quiet=1");
      try {
        const github = await answerRuns(page);
        const asked: string[] = [];
        page.on("request", (r) => asked.push(r.url()));
        await logIn(page);
        await page.goto(LIST);
        await expect(page.getByTestId("generate-left")).toHaveText("2 runs left today, both kinds");
        await expect(page.getByTestId("generate-form")).toHaveCount(0);
        await page.getByRole("button", { name: "Generate newsletter" }).click();
        const form = page.getByTestId("generate-form");
        const press = form.getByRole("button", { name: "Generate" });

        // AC-2201: the three choices in their order, the first chosen, the box ticked, no "Last 30 days"
        await expect(form.getByRole("radio")).toHaveCount(3);
        expect(await form.getByRole("radio").evaluateAll((els) => els.map((e) => [e.closest("label")!.textContent, (e as HTMLInputElement).checked]))).toEqual([["Since my last issue", true], ["From - to", false], ["One past month", false]]);
        const tick = form.getByRole("checkbox", { name: "Skip what I already have" });
        await expect(tick).toBeChecked();
        await expect(form).not.toContainText("Last 30 days");
        const choice = page.getByTestId("generate-choice");
        await expect(page.getByTestId("generate-count")).toHaveText("11 new items");
        const day = (at: number) => new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", timeZone: "UTC" }).format(at);
        await expect(page.getByTestId("generate-period")).toContainText(`From ${day(Date.now() - 80 * 3_600_000)}`);
        await expect(press).toBeEnabled();

        // "From - to", the tick on and off
        await form.getByRole("radio", { name: "From - to" }).check();
        await form.getByLabel("First day").fill("2026-11-24");
        await form.getByLabel("Last day").fill("2026-11-28");
        await expect(page.getByTestId("generate-period")).toHaveText("From November 24 to November 28, 2026");
        await expect(page.getByTestId("generate-count")).toHaveText("4 new items · 8 left out (an earlier issue already had them) · 9 more are title and link only (their source's terms do not allow a summary)");
        await expect(choice).toContainText("Only 4 new items in this period. The issue will be short.");
        if (mobile) for (const target of [form.getByLabel("First day"), form.getByLabel("Last day"), form.locator("label", { hasText: "Skip what" }), form.locator("label", { hasText: "Since my last" }), press]) {
          expect((await target.boundingBox())!.height, "a target of 44 px on a phone").toBeGreaterThanOrEqual(44);
        }
        for (const scheme of ["light", "dark"] as const) {
          await setTheme(page, scheme);
          await scan(page, `the form, ${scheme}, ${width} px`);
          await noSidewaysScroll(page);
          await page.screenshot({ path: `test-results/screens/newsletter-generate-${scheme}-${width}.png`, fullPage: true });
        }
        await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
        await tick.uncheck();
        await expect(page.getByTestId("generate-count")).toHaveText("11 items in this period · 10 more are title and link only (their source's terms do not allow a summary)");
        await tick.check();

        // nothing new: the sentence, and no way to press
        await form.getByLabel("First day").fill("2026-11-27");
        await expect(choice).toContainText("Nothing new: an earlier issue already had every Radar item of this period. No issue was started, and no run was used.");
        await expect(press).toBeDisabled();
        // a fault in the dates is said in plain words
        await form.getByLabel("First day").fill("2026-11-29");
        await expect(choice).toHaveText("The first date cannot be later than the second.");
        await expect(press).toBeDisabled();

        // one past month, marked partial
        await form.getByRole("radio", { name: "One past month" }).check();
        await form.getByRole("combobox", { name: "Month" }).selectOption({ label: "November 2026 (partial)" });
        await expect(page.getByTestId("generate-period")).toHaveText("From November 1 to November 30, 2026");
        await expect(page.getByTestId("generate-count")).toContainText("4 new items");
        expect(github.presses, "looking starts nothing").toEqual([]);
        const site = new URL(page.url()).origin;
        expect(asked.filter((url) => /^https?:/.test(url) && !url.startsWith(site) && !url.startsWith(FAKE_URL)), "no address outside the site").toEqual([]);

        // a start: the choice is sent, the form gives way to the steps
        github.state = { ...RUNS, remaining: 1, reason: "running", latest: { id: 1, status: "in_progress", conclusion: null, url: "https://github.com/x/actions/runs/1", createdAt: new Date().toISOString() }, phase: "writing" };
        await press.click();
        await expect(form).toHaveCount(0);
        expect(github.presses).toEqual([{ choice: "month", month: "2026-11", skip: true }]);
        const steps = page.getByTestId("generate-steps");
        await expect(steps).toContainText("Reading sources");
        await expect(steps.locator('[aria-current="step"]')).toHaveText("Writing", { timeout: 15_000 });
        github.state = { ...RUNS, remaining: 1, reason: "cooldown", nextAt: "2026-12-25T12:30:00Z", latest: { ...(github.state.latest as object), status: "completed", conclusion: "success" } };
        await expect(page.getByTestId("generate")).toContainText("Done — the new issue is in the list", { timeout: 15_000 });
        await expect(page.getByTestId("generate-left")).toHaveText("1 run left today, both kinds · next at 16:30");
        await page.getByRole("button", { name: "Generate newsletter" }).click();
        await expect(page.getByTestId("generate-count")).toBeVisible();
        await expect(page.getByTestId("generate-form").getByRole("button", { name: "Generate" }), "inside the pause nothing can be pressed").toBeDisabled();
      } finally {
        await post("/__fake/today?role=owner&radar=0&quiet=1");
      }
    });
  });
}

test("the issue page says what a generated issue was chosen from, and an old or scheduled one says nothing of it", async ({ page }) => {
  const chosen = (skip: boolean, can_be_summarised: number, left_out: number) => ({ ...BODY, chosen_from: { skip, can_be_summarised, left_out } });
  const cases: [Record<string, unknown>, string[]][] = [
    [{ ...range, body: chosen(true, 3, 14) }, ["Left out, because an earlier issue already had them: 14 items.", "Short issue: only 3 new items in this period."]],
    [{ ...range, body: chosen(true, 1, 1) }, ["Left out, because an earlier issue already had it: 1 item.", "Short issue: only 1 new item in this period."]],
    [{ ...range, body: chosen(false, 3, 0) }, ["Short issue: only 3 items in this period."]],
    [{ ...range, body: chosen(true, 20, 0) }, []],
    [range, []],
    [december, []],
  ];
  await logIn(page);
  for (const [issue, said] of cases) {
    await page.goto(`${LIST}/${await store(issue)}`);
    await expect(page.getByTestId("issue-counts")).toBeVisible();
    await expect(page.getByTestId("issue-chosen-from").locator("p")).toHaveText(said);
  }
});

test("the generate route answers the owner alone, and a choice with nothing new is refused at the press too", async ({ page, playwright, baseURL }) => {
  await store({ ...december, period_start: "2026-11-27", period_end: "2026-11-28", asked_at: "2026-11-28T23:00:00Z" });
  await logIn(page);
  const ask = page.context().request;
  const body = { choice: "range", from: "2026-11-27", to: "2026-11-28", skip: true };
  for (const role of ["viewer", "none"] as const) {
    await be(role);
    await post("/__fake/counts");
    const status = role === "viewer" ? 403 : 401;
    expect((await ask.get(`${GENERATE}?choice=since&skip=1`)).status(), role).toBe(status);
    expect((await ask.post(GENERATE, { data: body })).status(), role).toBe(status);
    const counts = (await (await fetch(`${FAKE_URL}/__fake/counts`)).json()) as { detail: Record<string, number> };
    expect(Object.keys(counts.detail).filter((shape) => shape.includes("markets.")), `${role}: nothing was read or stored`).toEqual([]);
  }
  await be("owner");
  const refused = await ask.post(GENERATE, { data: body });
  expect([refused.status(), (await refused.json()).error]).toEqual([409, "Nothing new: an earlier issue already had every Radar item of this period. No issue was started, and no run was used."]);
  const signedOut = await playwright.request.newContext({ baseURL });
  const answer = await signedOut.post(GENERATE, { data: body, maxRedirects: 0 });
  expect([307, 401], "signed out").toContain(answer.status());
  await signedOut.dispose();
});

// PLAN-0005 T6, PLAN-0006 T20: the two pages stand in the Regulatory section (lib/menu.json "owns": /regulatory) — the
// header marks Regulatory as the current section, on a phone the bar at the bottom shows, and the section's row of tabs
// is the site's joined segmented control with "Newsletter" open on both pages.
for (const [width, height, mobile] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`the menu on the newsletter pages, ${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });

    test(`Regulatory is the current section at ${width} px, and its row of tabs is Radar, Newsletter and Research`, async ({ page }) => {
      const id = await store(december);
      await logIn(page);
      for (const address of [LIST, `${LIST}/${id}`]) {
        await page.goto(address);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        const shown = page.locator('nav[aria-label="Sections"]:visible');
        await expect(shown, `${address}: one menu of sections on screen`).toHaveCount(1);
        await expect(shown.getByRole("link"), `${address}: the five sections`).toHaveText(["News", "Markets", "Economy", "Regulatory", "Portfolio"]); // the owner's order of 2026-12-26
        await expect(shown.locator('[aria-current="page"]'), `${address}: the current section`).toHaveText(["Regulatory"]);
        // the row of tabs: one joined segmented control (a track with its segments inside), "Newsletter" raised
        await expect(tabs(page), `${address}: one row of tabs`).toHaveCount(1);
        await expect(tabs(page).getByRole("link"), `${address}: the three tabs`).toHaveText(["Radar", "Newsletter", "Research"]);
        await expect(tabs(page).locator('[aria-current="page"]'), `${address}: the open tab`).toHaveText(["Newsletter"]);
        const control = await tabs(page).evaluate((nav) => {
          const track = nav.querySelector("[data-pill-row]")!;
          const t = getComputedStyle(track);
          const [radar, letter] = [...nav.querySelectorAll("a")].map((a) => ({ s: getComputedStyle(a), box: a.getBoundingClientRect() }));
          const inside = (b: DOMRect) => b.left >= track.getBoundingClientRect().left && b.right <= track.getBoundingClientRect().right + 1;
          return { trackFill: t.backgroundColor, trackRadius: t.borderTopLeftRadius, radius: letter.s.borderTopLeftRadius, weights: [radar.s.fontWeight, letter.s.fontWeight], fills: [radar.s.backgroundColor, letter.s.backgroundColor], inside: inside(radar.box) && inside(letter.box), height: letter.box.height };
        });
        expect([control.trackRadius, control.radius], `${address}: the track 10 px, a segment 7 px`).toEqual(["10px", "7px"]);
        expect(control.trackFill, `${address}: the track has a fill`).not.toBe("rgba(0, 0, 0, 0)");
        expect(control.inside, `${address}: both segments stand inside the one track`).toBe(true);
        expect(control.weights, `${address}: the open segment is weight 600`).toEqual(["500", "600"]);
        expect(control.fills[1], `${address}: the open segment is raised`).not.toBe(control.fills[0]);
        expect(control.height, `${address}: a segment's height`).toBe(mobile ? 44 : 36);
        const bar = await shown.evaluate((n) => ({ fixed: getComputedStyle(n).position === "fixed", inHeader: document.querySelector("body > header")!.contains(n), gap: Math.abs(n.getBoundingClientRect().bottom - window.innerHeight) }));
        if (mobile) {
          expect([bar.fixed, bar.inHeader], `${address}: on a phone the menu is the bar at the bottom`).toEqual([true, false]);
          expect(bar.gap, `${address}: the bar ends where the screen ends`).toBeLessThanOrEqual(1);
        } else {
          expect(bar.inHeader, `${address}: on a wide screen the menu is in the header`).toBe(true);
        }
        await noSidewaysScroll(page);
      }
      // the tab leads back to the Radar, whose own tab is then the open one
      await tabs(page).getByRole("link", { name: "Radar" }).click();
      await page.waitForURL((u) => u.pathname === "/regulatory/radar");
      await expect(tabs(page).locator('[aria-current="page"]')).toHaveText(["Radar"]);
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
  await expect(page.getByTestId("issue-card")).toHaveCount(1);
  await expect(page.getByTestId("issue-card")).toContainText("December 2026");
  await page.goto(`${LIST}/${id}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(NAME);
  await expect(page.getByTestId("issue-period")).toHaveText("December 2026");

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
  await expect(page.getByTestId("issue-card").getByRole("heading", { level: 2 })).toHaveText(["November 22 to December 21, 2026", "December 2026"]);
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

  // the list shows the hostile point as text; a body that is no object leaves a card without a point
  await page.goto(LIST);
  await expect(page.getByTestId("issue-card")).toHaveCount(2);
  await expect(page.getByTestId("issue-card").nth(0)).toContainText(`short ${X}`);
  await expect(page.getByTestId("issue-card").nth(1).getByTestId("issue-card-point")).toHaveCount(0);
  await expect(page.getByTestId("issues-list").locator("img, script, svg, iframe")).toHaveCount(0);

  await page.goto(`${LIST}/${id}`);
  const issue = page.getByTestId("issue");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Hostile ${X}`);
  for (const part of ["focus", "short", "topic", "inst", "first", "summary", "why", "unread", "words"]) await expect(issue).toContainText(`${part} ${X}`);
  await expect(issue.locator("img, script, svg, iframe")).toHaveCount(0);
  // the only stored address that became a link is the https one; the rest are plain titles
  const hrefs = await issue.locator("a").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  expect(hrefs).toEqual([LIST, "#topic-1", "https://example.test/doc/5.pdf"]);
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

// ---- PLAN-0011 T6 (SPEC-0020 AC-2001, AC-2007, AC-2009, AC-2018): the Weekly letter at Markets → Weekly. Made-up texts
// in the shape ingest/weekly_render.py stores. ----

const WEEKLY = "/markets/weekly";
// the Weekly list's lines while no letter is stored (the owner's order of 2026-12-28)
const WEEKLY_EMPTY = "No letter yet. Generate the first one. The automatic Saturday letter comes later.";
// PLAN-0011 T8 (SPEC-0020 REQ-2004): the page's fixed line when no portfolio is flagged "Show on Today"
const NO_FLAGGED_LINE = "No figures for this week: no portfolio is flagged “Show on Today”.";
const marketTabs = (page: Page) => page.getByRole("navigation", { name: "Markets", exact: true });
const line = (text: string, n: number) => ({ text, link: `https://example.test/source/${n}` });
const aiItem = (n: number) => ({
  opening: `Sample lab ${n} released a sample model.`, text: `Sample sentence ${n} says what changed. A second one says for whom.`,
  what_is_practical: `Try sample ${n} on a small task first.`, source: line(`Source: Sample Lab ${n}, December 1${n}`, n), added_by_you: false,
});
const WEEK = {
  week: "December 12 – 18, 2026",
  market: [
    { text: "Sample shares rose in the week, after a low on Tuesday.", source: line("Source: Sample Board, December 16", 11) },
    { text: "The sample rate stood at 4.50% in November.", source: line("Source: Sample Bureau, December 16", 12) },
    { text: "Sample makers fell late in the week, according to Sample Press.", source: line("Source: Sample Press, December 17 — secondary source", 13) },
    { text: "Sample gold hardly moved.", source: null },
  ],
  ai: [aiItem(3), aiItem(4), aiItem(5)],
  not_in_this_issue: ["Sample index: no value for the last trading day."],
  could_not_be_read: [{ title: "Sample unread post", publisher: "Sample Lab 9", date: "December 14", link: "https://example.test/unread/9", words: NOT_READ }],
  warnings: [],
};
const letterOf = (saturday: string, extra: Record<string, unknown> = {}) => ({
  kind: "weekly", title: `Weekly letter — Saturday, ${saturday}`, period_start: "2026-12-12", period_end: "2026-12-18", origin: "scheduled", created_at: "2026-12-19T05:40:00Z", model: "sample", body: WEEK, ...extra,
});

// "Generate weekly letter" above the list. The route is answered here, in the route's own shapes, so these cases prove the
// form in a browser; the route's own answers are proved by web/tests/weekly-generate.test.ts.
const LETTERS = { ...RUNS, closed: null };
/** As setTheme, for the row of tabs of Markets. */
async function marketsTheme(page: Page, scheme: "light" | "dark") {
  const fading = await page.evaluate((t) => {
    document.documentElement.dataset.theme = t;
    return [...document.querySelectorAll('nav[aria-label="Markets"] a')].map((a) => {
      void getComputedStyle(a).color;
      return a.getAnimations().length;
    });
  }, scheme);
  expect(fading.length).toBeGreaterThanOrEqual(2);
  expect(fading, `${scheme}: no colour of a tab on its way`).toEqual(fading.map(() => 0));
}
const WEEKLY_GENERATE = "/api/weekly/generate";
const LAST_WEEK = {
  friday: "2026-12-18", start: "2026-12-12", end: "2026-12-18", words: "December 12 – 18, 2026", partial: false, refusal: null, notes: [], lastClose: "2026-12-24",
  count: "6 of 6 funds with a close at both ends of the week · 5 posts by AI companies",
  weeks: [{ friday: "2026-12-11", label: "December 5 – 11, 2026", partial: true }, { friday: "2026-12-04", label: "November 28 – December 4, 2026", partial: false }],
};
const THIN_WEEK = {
  ...LAST_WEEK, friday: "2026-12-11", start: "2026-12-05", end: "2026-12-11", words: "December 5 – 11, 2026", partial: true,
  count: "4 of 6 funds with a close at both ends of the week · 1 post by AI companies",
  notes: ["Partial: only 4 of the 6 funds have a stored close at both ends of the week. The others are named under “Not in this issue”."],
};
const UNFINISHED = "The closes of this week's last trading day are not stored yet. No letter was started, and no run was used.";

for (const [width, height, mobile] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`the weekly generate form, ${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });

    test(`the letter — Generate at Markets → Weekly at ${width} px: the week, partial, a refusal, a start — light and dark`, async ({ page }) => {
      test.setTimeout(120_000);
      const github = { state: LETTERS as Record<string, unknown>, presses: [] as unknown[], weeks: { last: LAST_WEEK, "2026-12-11": THIN_WEEK } as Record<string, unknown> };
      await page.route((url) => url.pathname === WEEKLY_GENERATE, (route) => {
        const week = new URL(route.request().url()).searchParams.get("week");
        if (week !== null) return route.fulfill({ json: github.weeks[week] ?? { ...LAST_WEEK, friday: week, words: "November 28 – December 4, 2026", refusal: UNFINISHED } });
        if (route.request().method() === "GET") return route.fulfill({ json: github.state });
        github.presses.push(route.request().postDataJSON());
        return route.fulfill({ status: 202, json: { ...LETTERS, remaining: 1 } });
      });
      await logIn(page);
      await page.goto(WEEKLY);
      // with no letter yet the page says so and shows the button (REQ-2001)
      await expect(page.getByTestId("issues-empty")).toHaveText(WEEKLY_EMPTY);
      await expect(page.getByTestId("generate-left")).toHaveText("2 letters left today");
      await expect(page.getByTestId("generate-form")).toHaveCount(0);
      await page.getByRole("button", { name: "Generate weekly letter" }).click();
      const form = page.getByTestId("generate-form");
      const press = form.getByRole("button", { name: "Generate" });
      const week = form.getByRole("combobox", { name: "Week" });
      const choose = (name: string) => form.getByRole("radio", { name }).check();

      // the last finished week is chosen; the form asks for the week only: no kind, no focus, no links, no tick
      await expect(page.getByTestId("generate-period")).toHaveText("December 12 – 18, 2026");
      await expect(page.getByTestId("generate-count")).toHaveText(LAST_WEEK.count);
      await expect(form.getByRole("radio")).toHaveCount(3);
      await expect(form.getByRole("radio", { name: "The last finished week" })).toBeChecked();
      await expect(form.locator('select, textarea, input:not([type="radio"])'), "the list and the dates come with their own choice").toHaveCount(0);
      await expect(press).toBeEnabled();

      // a past week marked partial from the data
      await choose("A past week");
      await expect(week.locator("option")).toHaveText(["December 5 – 11, 2026 (partial)", "November 28 – December 4, 2026"]);
      await expect(page.getByTestId("generate-period")).toHaveText("December 5 – 11, 2026");
      await expect(page.getByTestId("generate-choice")).toContainText("Partial: only 4 of the 6 funds");
      if (mobile) for (const target of [week, press]) expect((await target.boundingBox())!.height, "a target of 44 px on a phone").toBeGreaterThanOrEqual(44);
      for (const scheme of ["light", "dark"] as const) {
        await marketsTheme(page, scheme);
        await scan(page, `the weekly form, ${scheme}, ${width} px`);
        await noSidewaysScroll(page);
        await page.screenshot({ path: `test-results/screens/weekly-generate-${scheme}-${width}.png`, fullPage: true });
      }
      await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });

      // a week a run could not write from: the sentence, and no way to press
      await week.selectOption("2026-12-04");
      await expect(page.getByTestId("generate-choice")).toContainText(UNFINISHED);
      await expect(press).toBeDisabled();
      expect(github.presses, "looking starts nothing").toEqual([]);

      // a start: the week alone is sent, the form gives way to the steps
      await week.selectOption("2026-12-11");
      await expect(press).toBeEnabled();
      github.state = { ...LETTERS, remaining: 1, reason: "running", latest: { id: 1, status: "in_progress", conclusion: null, url: "https://github.com/x/actions/runs/1", createdAt: new Date().toISOString() }, phase: "writing" };
      await press.click();
      await expect(form).toHaveCount(0);
      expect(github.presses, "the Friday the form showed goes with it, for the server to compare").toEqual([{ week: "2026-12-11", friday: "2026-12-11" }]);
      const steps = page.getByTestId("generate-steps");
      await expect(steps.locator('[aria-current="step"]')).toHaveText("Writing", { timeout: 15_000 });
      await expect(steps, "the four steps in their order").toHaveText(/Reading sources→Writing→Checking→Done/);
      await page.screenshot({ path: `test-results/screens/weekly-running-light-${width}.png`, fullPage: true });
      await marketsTheme(page, "dark");
      await page.screenshot({ path: `test-results/screens/weekly-running-dark-${width}.png`, fullPage: true });
      await marketsTheme(page, "light");
      await store(letterOf("December 12, 2026", { title: "Weekly letter — Saturday, December 12, 2026", period_start: "2026-12-05", period_end: "2026-12-11", origin: "generated" }));
      github.state = { ...LETTERS, remaining: 1, reason: "cooldown", nextAt: "2026-12-25T12:30:00Z", latest: { ...(github.state.latest as object), status: "completed", conclusion: "success" } };
      await expect(page.getByTestId("generate")).toContainText("Done — the new letter is in the list", { timeout: 15_000 });
      await expect(page.getByTestId("issue-card"), "and it is there, without a reload").toHaveCount(1, { timeout: 15_000 });
      await expect(page.getByTestId("generate-left")).toHaveText("1 letter left today · next at 16:30");
      await page.getByRole("button", { name: "Generate weekly letter" }).click();
      await expect(page.getByTestId("generate-count")).toBeVisible();
      await expect(page.getByTestId("generate-form").getByRole("button", { name: "Generate" }), "inside the pause nothing can be pressed").toBeDisabled();
    });
  });
}

// PLAN-0011, deviation of 2026-12-28: the third choice. The route is answered here, as above.
for (const [width, height, mobile] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`my own dates, ${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });

    test(`the letter — my own dates at ${width} px: wrong dates are said before the server is asked, partial, a start`, async ({ page }) => {
      test.setTimeout(120_000);
      const asked: string[] = [];
      const presses: unknown[] = [];
      const count = "4 of 6 funds with a close at both ends of the period · 2 posts by AI companies";
      await page.route((url) => url.pathname === WEEKLY_GENERATE, (route) => {
        const query = new URL(route.request().url()).searchParams;
        if (query.get("week") === "own") {
          asked.push(`${query.get("from")} ${query.get("to")}`);
          return route.fulfill({ json: { ...LAST_WEEK, friday: null, start: query.get("from"), end: query.get("to"), words: "December 9 – 22, 2026", count, partial: true, notes: ["Partial: only 4 of the 6 funds have a stored close at both ends of the period. The others are named under “Not in this issue”."], weeks: [] } });
        }
        if (query.has("week")) return route.fulfill({ json: LAST_WEEK });
        if (route.request().method() === "GET") return route.fulfill({ json: LETTERS });
        presses.push(route.request().postDataJSON());
        return route.fulfill({ status: 202, json: { ...LETTERS, remaining: 1 } });
      });
      await logIn(page);
      await page.goto(WEEKLY);
      await page.getByRole("button", { name: "Generate weekly letter" }).click();
      const form = page.getByTestId("generate-form");
      const press = form.getByRole("button", { name: "Generate" });
      await expect(page.getByTestId("generate-count")).toBeVisible();
      await form.getByRole("radio", { name: "My own dates" }).check();
      const [from, to] = [form.getByLabel("From", { exact: true }), form.getByLabel("To", { exact: true })];
      const said = page.getByTestId("generate-choice");
      await expect(page.getByTestId("generate-rule")).toHaveText("3 to 31 days, both days counted. “To” can be December 24, 2026 at the latest: closes are stored up to that day.");
      await expect(said).toHaveText("Choose both dates to see what is stored for them.");
      await expect(press).toBeDisabled();
      for (const [first, last, words] of [
        ["2026-12-22", "2026-12-09", "“From” is after “To”."], ["2026-12-21", "2026-12-22", "The period is too short: 2 days. Choose 3 to 31 days."],
        ["2026-11-01", "2026-12-22", "The period is too long: 52 days. Choose 3 to 31 days."], ["2026-12-09", "2026-12-28", "“To” is too late: closes are stored up to December 24, 2026."],
      ]) {
        await from.fill(first);
        await to.fill(last);
        await expect(said).toHaveText(words);
        await expect(press).toBeDisabled();
      }
      await to.fill("2026-12-22");
      await expect(page.getByTestId("generate-period")).toHaveText("December 9 – 22, 2026");
      await expect(page.getByTestId("generate-count")).toHaveText(count);
      await expect(said).toContainText("Partial: only 4 of the 6 funds");
      expect(asked.at(-1)).toBe("2026-12-09 2026-12-22");
      if (mobile) for (const target of [from, to, press]) expect((await target.boundingBox())!.height, "a target of 44 px on a phone").toBeGreaterThanOrEqual(44);
      for (const scheme of ["light", "dark"] as const) {
        await marketsTheme(page, scheme);
        await scan(page, `my own dates, ${scheme}, ${width} px`);
        await noSidewaysScroll(page);
        await page.screenshot({ path: `test-results/screens/weekly-own-dates-${scheme}-${width}.png`, fullPage: true });
      }
      await press.click();
      await expect(form).toHaveCount(0);
      expect(presses, "the two dates and nothing else").toEqual([{ week: "own", from: "2026-12-09", to: "2026-12-22" }]);
    });
  });
}

for (const [width, height, mobile] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`the closed button and a letter, ${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });

    test(`the letter — closed while the newsletter is being written, and a letter with Save as PDF, at ${width} px`, async ({ page }) => {
      test.setTimeout(120_000);
      const CLOSED = "Closed from January 2, 20:00 UTC to January 3, 12:00 UTC: the newsletter is being written then.";
      await page.route((url) => url.pathname === WEEKLY_GENERATE, (route) =>
        route.fulfill({ json: new URL(route.request().url()).searchParams.has("week") ? LAST_WEEK : { ...LETTERS, remaining: 3, nextAt: "2099-01-03T12:00:00.000Z", closed: CLOSED } }));
      await logIn(page);
      await page.goto(WEEKLY);
      await expect(page.getByTestId("generate-left"), "the button's side says why").toHaveText(CLOSED);
      for (const scheme of ["light", "dark"] as const) {
        await marketsTheme(page, scheme);
        await scan(page, `the closed button, ${scheme}, ${width} px`);
        await noSidewaysScroll(page);
        await page.screenshot({ path: `test-results/screens/weekly-closed-${scheme}-${width}.png`, fullPage: true });
      }
      await page.getByRole("button", { name: "Generate weekly letter" }).click();
      await expect(page.getByTestId("generate-count")).toBeVisible();
      await expect(page.getByTestId("generate-form").getByRole("button", { name: "Generate" })).toBeDisabled();

      const id = await store(letterOf("December 19, 2026", { origin: "generated" }));
      await page.addInitScript(() => { window.print = () => { document.documentElement.dataset.printed = "yes"; }; });
      await page.goto(`${WEEKLY}/${id}`);
      const pdf = page.getByRole("button", { name: "Save as PDF", exact: true });
      await expect(pdf).toBeVisible(); // the letter itself, not the grey rows before it
      if (mobile) expect((await pdf.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      for (const scheme of ["light", "dark"] as const) {
        await marketsTheme(page, scheme);
        await page.screenshot({ path: `test-results/screens/weekly-letter-${scheme}-${width}.png`, fullPage: true });
      }
      await pdf.click();
      await expect(page.locator("html")).toHaveAttribute("data-printed", "yes");
    });
  });
}

test("the letter — my own dates: named by its dates, no week's portfolio figure, and the newest week's letter keeps its place", async ({ page }) => {
  await flag(DEMO_PORTFOLIO);
  await store(letterOf("December 19, 2026"));
  const own = await store(letterOf("x", { title: "Letter — December 9 – 18, 2026", period_start: "2026-12-09", origin: "generated", created_at: "2026-12-22T09:00:00Z", body: { ...WEEK, week: "December 9 – 18, 2026" } }));
  await logIn(page);
  await page.goto(`${WEEKLY}/${own}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Letter — December 9 – 18, 2026");
  await expect(page.getByTestId("weekly-issue").getByRole("heading", { level: 3 })).toHaveText(["The markets in this period", "Your portfolio against its benchmark"]);
  await expect(page.getByTestId("weekly-portfolio")).toHaveText("No figures for these dates: the portfolio's return is worked out for whole weeks only.");
  expect(await savedReturns(), "its last day is a Friday, and still no week is saved for it").toEqual([]);
  await page.goto(WEEKLY);
  await expect(page.getByTestId("issue-card").first()).toContainText("GeneratedDraftDecember 9 – 18, 2026");
  await expect(page.getByTestId("issue-card")).toHaveCount(2);
  expect((await savedReturns()).map((r) => r.week), "the Saturday letter's week is saved, though a newer letter stands above it").toEqual(["2026-12-18"]);
});

test("the letter — two kinds, two places: each list holds its own kind, newest first, and each letter opens", async ({ page }) => {
  await logIn(page);
  await page.goto(WEEKLY);
  await expect(page.getByTestId("issues-empty")).toHaveText(WEEKLY_EMPTY);
  await store(december);
  const older = await store(letterOf("December 12, 2026", { created_at: "2026-12-12T05:40:00Z" }));
  const newer = await store(letterOf("December 19, 2026"));

  await page.goto("/markets");
  await marketTabs(page).getByRole("link", { name: "Weekly" }).click();
  await page.waitForURL((u) => u.pathname === WEEKLY);
  await expect(marketTabs(page).getByRole("link")).toHaveText(["Overview", "Digest", "Weekly"]);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Weekly letter");
  const cards = page.getByTestId("issue-card");
  expect(await cards.evaluateAll((as) => as.map((a) => a.getAttribute("href")))).toEqual([`${WEEKLY}/${newer}`, `${WEEKLY}/${older}`]);
  await expect(cards.first()).toHaveText("WeeklyDraftSaturday, December 19, 2026Sample shares rose in the week, after a low on Tuesday.3 AI items · 1 min read");
  await cards.first().click();
  await page.waitForURL((u) => u.pathname === `${WEEKLY}/${newer}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Weekly letter — Saturday, December 19, 2026");
  await expect(marketTabs(page).locator('[aria-current="page"]'), "one letter stands under the Weekly tab").toHaveText(["Weekly"]);

  await page.goto(LIST);
  await expect(page.getByTestId("issue-card")).toHaveCount(1);
  await expect(page.getByTestId("issues-list")).not.toContainText("December 19");
});

test("the letter — who sees what: a viewer and an account without a role get \"not found\" and no read of a letter; signed out — the login", async ({ page, browser, context }) => {
  test.setTimeout(120_000);
  const id = await store(letterOf("December 19, 2026"));
  const addresses = [WEEKLY, `${WEEKLY}/${id}`];
  const visitor = await browser.newContext();
  const outside = await visitor.newPage();
  for (const address of addresses) {
    await outside.goto(address);
    expect(new URL(outside.url()).pathname, `signed out, ${address}`).toBe("/login");
  }
  await visitor.close();

  await logIn(page);
  for (const role of ["viewer", "none"] as const) {
    await be(role);
    await page.goto("about:blank");
    for (const address of addresses) {
      await post("/__fake/counts");
      const body = await (await context.request.get(address)).text();
      const counts = (await (await fetch(`${FAKE_URL}/__fake/counts`)).json()) as { detail: Record<string, number> };
      expect(body, `${role}, ${address}`).toContain("could not be found");
      for (const word of ["Weekly", "Sample shares", "Sample lab", "No weekly letter yet", "The first letter comes", "Generate opens"]) expect(body, `${role}, ${address}: "${word}"`).not.toContain(word);
      expect(Object.keys(counts.detail).filter((shape) => shape.includes("issues")), `${role}, ${address}: the letters are not even asked for`).toEqual([]);
      await page.goto(address);
      await expect(page.getByText("could not be found")).toBeVisible();
      await expect(marketTabs(page), `${role}, ${address}: no row of tabs`).toHaveCount(0);
    }
  }
  // the owner's own wrong ids: a regulatory issue is no letter, and a word is no id
  await be("owner");
  const other = await store(december);
  for (const bad of [String(other), "abc", "987654"]) expect(await (await context.request.get(`${WEEKLY}/${bad}`)).text(), bad).toContain("could not be found");
});

for (const [width, height, mobile] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`the letter, ${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });

    // the owner's order of 2026-12-27: until the first letter, the empty page says when it comes and when Generate opens
    test(`the empty Weekly page at ${width} px: one line says when the first letter comes; with a letter stored the line is gone`, async ({ page }) => {
      await logIn(page);
      await page.goto(WEEKLY);
      const empty = page.getByTestId("issues-empty");
      await expect(empty).toBeVisible();
      await expect(empty).toHaveText(WEEKLY_EMPTY);
      await expect(page.getByTestId("issues-empty")).toHaveCount(1);
      await noSidewaysScroll(page);
      // the regulatory newsletter's empty state is as it was
      await page.goto(LIST);
      await expect(page.getByTestId("issues-empty")).toHaveText("No newsletter yet");
      await store(letterOf("December 19, 2026"));
      await page.goto(WEEKLY);
      await expect(page.getByTestId("issue-card")).toHaveCount(1);
      await expect(page.getByTestId("issues-empty")).toHaveCount(0);
      await expect(page.getByText("The first letter comes")).toHaveCount(0);
    });

    test(`the letter's page at ${width} px: the parts in order, the source lines, "What is practical" — light and dark`, async ({ page }) => {
      test.setTimeout(120_000);
      const id = await store(letterOf("December 19, 2026"));
      await logIn(page);
      for (const [address, name] of [[WEEKLY, "list"], [`${WEEKLY}/${id}`, "page"]]) {
        await page.goto(address);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        for (const scheme of ["light", "dark"] as const) {
          await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, scheme);
          await scan(page, `the letter's ${name}, ${scheme}, ${width} px`);
          await noSidewaysScroll(page);
          await page.screenshot({ path: `test-results/screens/letter-${name}-${scheme}-${width}.png`, fullPage: true });
        }
        await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
      }

      const letter = page.getByTestId("weekly-issue");
      await expect(page.getByTestId("weekly-week")).toHaveText("December 12 – 18, 2026");
      await expect(page.getByTestId("issue-facts")).toHaveText("Draft · Weekly · 1 min read");
      await expect(letter.getByRole("heading", { level: 2 })).toHaveText(["Part one — Investment", "Part two — AI", "Not in this issue", "Could not be read"]);
      // PLAN-0011 T8: the page's own section follows; no portfolio is flagged here, so it holds its fixed line
      await expect(letter.getByRole("heading", { level: 3 })).toHaveText(["The week in the markets", "Your portfolio against its benchmark"]);
      await expect(page.getByTestId("weekly-portfolio")).toHaveText(NO_FLAGGED_LINE);
      // AC-2018: which line stands under which paragraph; only the newspaper's headline is marked
      const paragraphs = page.getByTestId("weekly-paragraph");
      expect(await paragraphs.evaluateAll((ps) => ps.map((p) => p.querySelector("a")?.textContent ?? null))).toEqual(WEEK.market.map((p) => p.source?.text ?? null));
      await expect(letter.getByText("secondary source")).toHaveCount(1);
      // every item ends with "What is practical"
      const items = page.getByTestId("weekly-ai-item");
      await expect(items).toHaveCount(3);
      expect(await items.evaluateAll((els) => els.map((e) => e.lastElementChild!.textContent))).toEqual([3, 4, 5].map((n) => `What is practical: Try sample ${n} on a small task first.`));
      await expect(items.first().locator("strong")).toHaveText("Sample lab 3 released a sample model.");
      // every source is a link in a new tab
      const links = await letter.locator('a[href^="https://"]').evaluateAll((as) => as.map((a) => [a.getAttribute("target"), a.getAttribute("rel")].join(" ")));
      expect(links).toHaveLength(7);
      expect(new Set(links)).toEqual(new Set(["_blank noopener noreferrer"]));
      if (mobile) expect((await page.getByRole("button", { name: "Save as PDF" }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    });
  });
}

test("the letter — a short weekly issue: one absent part, one reason, no heading and nothing in its place", async ({ page }) => {
  const id = await store(letterOf("December 19, 2026", { body: { ...WEEK, ai: [], could_not_be_read: [], not_in_this_issue: ["Sample reason why there is no AI part."] } }));
  await logIn(page);
  await page.goto(`${WEEKLY}/${id}`);
  const letter = page.getByTestId("weekly-issue");
  await expect(letter.getByRole("heading", { level: 2 })).toHaveText(["Part one — Investment", "Not in this issue"]);
  await expect(page.getByTestId("weekly-not-in").getByRole("listitem")).toHaveText(["Sample reason why there is no AI part."]);
  await expect(letter).not.toContainText("week ahead");
});

test("the letter — print layout: A4, one or two pages for the longest letter, light on white, no header, tab or button", async ({ page }) => {
  const words = (n: number) => Array.from({ length: n }, (_, i) => (i % 9 === 8 ? "sample." : "sample")).join(" ");
  const body = {
    ...WEEK, // the guard's limit, 750 words, and as many source lines as it can carry
    market: Array.from({ length: 8 }, (_, i) => ({ text: words(60), source: line(`Source: Sample Press ${i}, December 17 — secondary source`, i) })),
    ai: [1, 2, 3, 4].map((n) => ({ ...aiItem(n), text: words(40), what_is_practical: words(15) })),
    could_not_be_read: Array.from({ length: 9 }, () => WEEK.could_not_be_read[0]),
  };
  const id = await store(letterOf("December 19, 2026", { body }));
  await logIn(page);
  await page.goto(`${WEEKLY}/${id}`);
  await expect(page.getByTestId("weekly-issue")).toBeVisible();
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  const pdf = await page.pdf({ path: "test-results/screens/letter.pdf", format: "A4", printBackground: true });
  const pages = pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g)?.length;
  expect([1, 2], `${pages} pages`).toContain(pages);
  await page.emulateMedia({ media: "print" });
  for (const gone of [page.locator("body > header"), page.locator("nav:visible"), page.getByRole("button", { name: "Save as PDF" }), page.getByRole("link", { name: "All letters" })]) {
    await expect(gone.locator("visible=true")).toHaveCount(0);
  }
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await page.evaluate(() => [getComputedStyle(document.body).backgroundColor, getComputedStyle(document.querySelector('[data-testid="weekly-paragraph"] p')!).color])).toEqual(["rgb(255, 255, 255)", "rgb(21, 24, 30)"]); // white paper, the light ink of the owner's order of 2026-12-26 (#15181E)
  await page.screenshot({ path: "test-results/screens/letter-print.png", fullPage: true });
});

// ---- PLAN-0011 T8 (SPEC-0020 REQ-2004, AC-2003, AC-2013 page; ADR-0107): "Your portfolio against its benchmark". The
// made-up demo portfolio of the fake Supabase is flagged "Show on Today"; nothing here is the owner's. ----

type SavedReturn = { user_id: string; week: string; portfolio_pct: number; benchmark_pct: number; computed_at: string };
const savedReturns = async () => (await (await fetch(`${FAKE_URL}/__fake/weekly-returns`)).json()) as SavedReturn[];
/** Which portfolio the database says is flagged — and the site is told, so that its kept answers are thrown away. */
const flag = (id: string) => post(`/__fake/today?flag=${id}`);
const signed = (v: number, unit: string) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(2)}${unit}`;
const PORTFOLIO_WORDS = ["Your portfolio", "against its benchmark", "blended benchmark", "percentage points", "Computed on", "No figures for this week", "Show on Today"];

test("the letter — the portfolio line: computed and saved once in the owner's session, the same from then on, on the page and on paper; a viewer and an account without a role get nothing of it", async ({ page, context }) => {
  test.setTimeout(180_000);
  const id = await store(letterOf("December 19, 2026"));
  const address = `${WEEKLY}/${id}`;
  await flag(DEMO_PORTFOLIO);
  await logIn(page);

  // before anything is saved: a viewer and an account without a role. Nothing is computed, nothing saved, and the raw
  // answer — the page as sent, with everything the browser is given to draw it — holds no word of the section
  const nothingOfIt = async (role: "viewer" | "none", numbers: string[]) => {
    await be(role);
    await page.goto("about:blank");
    for (const where of [WEEKLY, address]) {
      await post("/__fake/counts");
      const body = await (await context.request.get(where)).text();
      const counts = (await (await fetch(`${FAKE_URL}/__fake/counts`)).json()) as { detail: Record<string, number> };
      expect(body, `${role}, ${where}`).toContain("could not be found");
      for (const word of [...PORTFOLIO_WORDS, ...numbers]) expect(body, `${role}, ${where}: "${word}"`).not.toContain(word);
      const asked = Object.keys(counts.detail).filter((shape) => /weekly_returns|portfolio\.(portfolios|lots|sales|asset_classes)/.test(shape));
      expect(asked, `${role}, ${where}: no record of the portfolio is asked for, and nothing is written`).toEqual([]);
    }
    await page.goto(address);
    await expect(page.getByText("could not be found")).toBeVisible();
    await expect(page.getByTestId("weekly-portfolio")).toHaveCount(0);
    await be("owner");
  };
  for (const role of ["viewer", "none"] as const) await nothingOfIt(role, []);
  expect(await savedReturns(), "nobody but the owner saves a week").toEqual([]);

  // the owner opens the letter: one row, and the sentence made of exactly that row
  await page.goto(address);
  const line = page.getByTestId("weekly-portfolio");
  await expect(line).toHaveAttribute("data-kind", "figures");
  const rows = await savedReturns();
  expect(rows).toHaveLength(1);
  const [row] = rows;
  expect(Object.keys(row).sort(), "the five columns of ADR-0107 and nothing else").toEqual(["benchmark_pct", "computed_at", "portfolio_pct", "user_id", "week"]);
  expect(row.week).toBe("2026-12-18");
  for (const v of [row.portfolio_pct, row.benchmark_pct]) expect(Math.round(v * 100) / 100, "saved to two decimals").toBe(v);
  const day = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(row.computed_at));
  const difference = Math.round((row.portfolio_pct - row.benchmark_pct) * 100) / 100;
  const sentence = `Your portfolio returned ${signed(row.portfolio_pct, "%")} in this week and its blended benchmark ${signed(row.benchmark_pct, "%")}: a difference of ${signed(difference, "")} percentage points. Computed on ${day}.`;
  await expect(line).toHaveText(sentence);
  const letter = page.getByTestId("weekly-issue");
  await expect(letter.getByRole("heading", { level: 3 })).toHaveText(["The week in the markets", "Your portfolio against its benchmark"]);
  await expect(page.getByTestId("weekly-part-one").locator(":scope > :last-child"), "it closes Part one").toHaveText(sentence);
  await expect(line.locator("a")).toHaveCount(0);
  await noSidewaysScroll(page);
  await page.screenshot({ path: "test-results/screens/letter-portfolio-line.png", fullPage: true });

  // on paper too
  await page.emulateMedia({ media: "print" });
  await expect(line).toBeVisible();
  await expect(line).toHaveText(sentence);
  await page.emulateMedia({ media: null });

  // opened again: nothing is written a second time
  await post("/__fake/counts");
  await page.reload();
  await expect(line).toHaveText(sentence);
  let counts = (await (await fetch(`${FAKE_URL}/__fake/counts`)).json()) as { detail: Record<string, number> };
  expect(Object.keys(counts.detail).filter((shape) => shape.startsWith("POST portfolio.weekly_returns"))).toEqual([]);

  // the book changes — another portfolio is flagged, and the site's kept answers are thrown away: the week keeps the
  // figures it was first saved with, on the letter and from the list, and there is still one row
  await flag(SELL_PORTFOLIO);
  await post("/__fake/counts");
  await page.goto(WEEKLY);
  await expect(page.getByTestId("issue-card")).toHaveCount(1);
  await expect(page.getByTestId("issues-list"), "the list shows no figure").not.toContainText("Your portfolio");
  await page.goto(address);
  await expect(line).toHaveText(sentence);
  counts = (await (await fetch(`${FAKE_URL}/__fake/counts`)).json()) as { detail: Record<string, number> };
  expect(Object.keys(counts.detail).filter((shape) => shape.startsWith("POST portfolio.weekly_returns"))).toEqual([]);
  expect(await savedReturns()).toEqual(rows);

  // with the row saved: still nothing of it for a viewer or an account without a role — not its words, not its figures
  const figures = [signed(row.portfolio_pct, "%"), signed(row.benchmark_pct, "%"), `${signed(difference, "")} percentage`];
  for (const role of ["viewer", "none"] as const) await nothingOfIt(role, figures);
  expect(await savedReturns()).toEqual(rows);
});

test("the letter — the portfolio line: no flagged portfolio — the fixed line, and nothing is saved", async ({ page }) => {
  const id = await store(letterOf("December 19, 2026"));
  await logIn(page);
  await page.goto(WEEKLY); // the list saves nothing either
  await expect(page.getByTestId("issue-card")).toHaveCount(1);
  await page.goto(`${WEEKLY}/${id}`);
  const line = page.getByTestId("weekly-portfolio");
  await expect(line).toHaveAttribute("data-kind", "none");
  await expect(line).toHaveText(NO_FLAGGED_LINE);
  expect(await line.evaluate((el) => /\d/.test(el.textContent ?? "")), "the fixed line holds no number").toBe(false);
  expect(await savedReturns()).toEqual([]);
});

// ---- PLAN-0006 T19 (SPEC-0019 REQ-1912, AC-1908): the issue on paper. The PDF is the test browser's own, at A4; its
// pages are counted from the file itself (one "/Type /Page" object a page — "/Pages", the tree above them, is not one).

const pdfPages = (pdf: Buffer) => pdf.toString("latin1").match(/\/Type\s*\/Page(?![a-zA-Z])/g)?.length ?? 0;
/** Made-up text of exactly `n` words with the lengths of the subject's own (5.9 letters a word on average), so that a
 *  line on the paper holds what a real line would. */
const VOCABULARY = ["the", "regulator", "published", "final", "rules", "on", "capital", "requirements", "for", "large", "banks", "and", "their", "supervisors", "today"];
const sampleWords = (n: number, end = ".") => `Sample ${Array.from({ length: n - 1 }, (_, i) => VOCABULARY[i % VOCABULARY.length]).join(" ")}${end}`;
/** AC-1908's item: a title of 15 words, three sentences of 25 words, a "Why it matters" line of 25 words. */
const printItem = (n: number, extra: Record<string, unknown> = {}) =>
  item(n, { title: sampleWords(15, ""), summary: [1, 2, 3].map(() => sampleWords(25)).join(" "), why_it_matters: sampleWords(25), ...extra });
/** AC-1908's issue of 15 items in the four topics: five "In short" sentences of 25 words, five stars, two "Could not be read". */
const PRINT_15 = {
  ...BODY,
  in_short: [1, 2, 3, 4, 5].map((n) => ({ item: `c${n}`, text: sampleWords(25) })),
  topics: [1, 2, 3, 4].map((topic) => ({
    topic,
    name: `Sample topic ${topic}`,
    items: Array.from({ length: topic === 4 ? 3 : 4 }, (_, i) =>
      printItem((topic - 1) * 4 + i + 1, { star: i === 0 || (topic === 1 && i === 1), ...(topic === 2 && i === 1 ? { mark: MARK, link: "https://example.test/press/6", rests_on: "page" } : {}) }),
    ),
  })),
  also_worth_knowing: [],
  counts: { read: 15, not_read: 2, withheld: 0 },
};
/** A valid issue of 3 items (REQ-1909): nothing is added to fill the paper. */
const PRINT_3 = {
  ...BODY,
  in_short: [1, 2, 3].map((n) => ({ item: `c${n}`, text: sampleWords(25) })),
  topics: [
    { topic: 1, name: "Sample topic 1", items: [printItem(1, { star: true }), printItem(2)] },
    { topic: 3, name: "Sample topic 3", items: [printItem(3)] },
  ],
  also_worth_knowing: [],
  could_not_be_read: [],
  counts: { read: 3, not_read: 0, withheld: 0 },
};

test("print layout: A4 — 4 or 5 pages for 15 items, 1 or 2 for 3; light on white, no header, tab or button, no item split, every address readable", async ({ page }) => {
  test.setTimeout(180_000);
  await logIn(page);

  // the counting itself, on a page that is known to be one sheet and on one that is known to be three
  await page.goto("about:blank");
  await page.setContent("<p>One sheet.</p>");
  expect(pdfPages(await page.pdf({ format: "A4" })), "a page of one line is one sheet").toBe(1);
  await page.setContent('<p>One.</p><p style="break-before: page">Two.</p><p style="break-before: page">Three.</p>');
  expect(pdfPages(await page.pdf({ format: "A4" })), "two forced breaks are three sheets").toBe(3);

  const cases = [
    { name: "15", body: PRINT_15, items: 15, unread: 2, sheets: [4, 5] },
    { name: "3", body: PRINT_3, items: 3, unread: 0, sheets: [1, 2] },
  ];
  for (const { name, body, items, unread, sheets } of cases) {
    const id = await store({ ...december, body });
    await page.emulateMedia({ media: null });
    await page.goto(`${LIST}/${id}`);
    const issue = page.getByTestId("issue");
    await expect(issue).toBeVisible();
    await expect(page.getByTestId("issue-item")).toHaveCount(items);
    // on the screen: the button, by its name, reachable by keyboard
    const button = page.getByRole("button", { name: "Save as PDF", exact: true });
    await expect(button).toBeVisible();
    await button.focus();
    await expect(button).toBeFocused();

    await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; }); // the paper is light whatever the screen shows
    const pdf = await page.pdf({ path: `test-results/screens/issue-${name}.pdf`, format: "A4" });
    const pages = pdfPages(pdf);
    console.log(`print layout: ${name} items on ${pages} A4 pages`); // the count itself, in the run's log
    expect(sheets, `${name} items: ${pages} pages`).toContain(pages);

    await page.emulateMedia({ media: "print" });
    for (const gone of [page.locator("body > header"), page.locator("nav:visible"), page.locator("button:visible"), page.getByRole("link", { name: "All issues" })]) {
      await expect(gone.locator("visible=true")).toHaveCount(0);
    }
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(NAME);
    // the same issue: every part, every story, and what could not be read stands open on the paper
    await expect(page.getByTestId("issue-in-short").getByRole("listitem")).toHaveCount(body.in_short.length);
    await expect(page.getByTestId("issue-item").locator("visible=true")).toHaveCount(items);
    await expect(page.getByTestId("issue-unread").locator("visible=true")).toHaveCount(unread);
    await expect(page.getByTestId("issue-counts")).toBeVisible();
    // no story is cut by the edge of a sheet, and no heading is left alone at the foot of one
    expect(new Set(await page.getByTestId("issue-item").evaluateAll((els) => els.map((el) => getComputedStyle(el).breakInside)))).toEqual(new Set(["avoid"]));
    expect(new Set(await issue.locator("h2").evaluateAll((els) => els.map((el) => getComputedStyle(el).breakAfter)))).toEqual(new Set(["avoid"]));
    // every link's address can be read on the paper, after the link's own words
    const addresses = await issue.locator('a[href^="https://"]').evaluateAll((as) => as.map((a) => [a.getAttribute("href") ?? "", getComputedStyle(a, "::after").content]));
    expect(addresses).toHaveLength(items + unread);
    for (const [href, after] of addresses) expect(after, `the address of ${href}`).toContain(href);
    // white paper, the light ink (#15181E) — in the dark theme too
    expect(await page.evaluate(() => [getComputedStyle(document.body).backgroundColor, getComputedStyle(document.querySelector('[data-testid="issue-item"] h3 + p')!).color])).toEqual(["rgb(255, 255, 255)", "rgb(21, 24, 30)"]);
    await page.setViewportSize({ width: 703, height: 1032 }); // the sheet without its margins (A4 at 96 px an inch, 12 mm a side)
    await page.screenshot({ path: `test-results/screens/issue-print-${name}.png`, fullPage: true });
    await page.setViewportSize({ width: 375, height: 812 });
    await page.emulateMedia({ media: null });
    await post("/__fake/reset");
  }
});
