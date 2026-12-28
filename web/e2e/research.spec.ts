// PLAN-0016 T6 — Research's pages (SPEC-0025 REQ-2501, REQ-2502, REQ-2514, REQ-2516, REQ-2517; the pages' part of AC-2502 to
// AC-2505, AC-2519, AC-2521, AC-2522), and their tab in the menu (the owner's order of 2026-12-28). The reports are made up and stored in the fake Supabase as a run
// stores one (POST /__fake/research); the body is tests/fixtures/research-overview.json, which the real check makes. No run
// is started, no model and no outside address is asked, no real database is touched.
import { readFileSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { FAKE_URL, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const LIST = "/regulatory/research";
const ROUTE = "/api/research/request";
const tabs = (page: Page) => page.getByRole("navigation", { name: "Regulatory", exact: true });
const ROW = ["Radar", "Newsletter", "Research"];
const BODY = JSON.parse(readFileSync(path.resolve(__dirname, "../tests/fixtures/research-overview.json"), "utf-8")) as { parts: { heading: string }[] };
const LIMIT = "The plan's usage limit was reached. Start the report again yourself later.";

const post = (address: string, body?: unknown) =>
  fetch(`${FAKE_URL}${address}`, { method: "POST", ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) });
const be = (role: "owner" | "viewer" | "none") => post(`/__fake/today?role=${role}&quiet=1`);
const store = async (request: object, report?: object) => (await (await post("/__fake/research", { request, report })).json()) as { request: string; id?: number };
const asked = (country: string, day: number, more: object = {}) => ({ mode: "overview", country, topic: "supervision", created_at: `2026-12-${day}T10:00:00Z`, ...more });
type Counts = { yahoo: number; nbg: number; french: number; detail: Record<string, number> };
const counts = async () => (await (await fetch(`${FAKE_URL}/__fake/counts`)).json()) as Counts;

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

/** Both themes: the accessibility scan and no sideways scroll of the page. */
async function scan(page: Page, what: string) {
  for (const scheme of ["light", "dark"]) {
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, scheme);
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), `${what}, ${scheme}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${what}, ${scheme}: sideways`).toBeLessThanOrEqual(0);
  }
  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
}

test.beforeEach(async () => {
  await be("owner");
  await post("/__fake/reset");
});
test.afterEach(async () => {
  await be("owner");
  await post("/__fake/reset");
});

test("the list: New report on top, the cards newest first, a refused one and one not run yet labelled; under its tab", async ({ page }) => {
  const { id } = await store(asked("Firstland", 20), { body: BODY });
  await store(asked("Secondland", 21, { topic: null, own_topic: "Rules for <b>small</b> banks" }), { status: "refused", reason: "plan_limit" });
  const { request } = await store(asked("Thirdland", 22));
  await logIn(page);
  await page.goto("about:blank");
  await post("/__fake/counts");
  await (await page.context().request.get(LIST)).body();
  const c = await counts();
  expect([c.yahoo, c.nbg, c.french], "opening the list asks nothing outside").toEqual([0, 0, 0]);

  await page.goto(LIST);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Research");
  const cards = page.getByTestId("issue-card");
  await expect(cards).toHaveText([
    `OverviewNot run yetThirdland — SupervisionRequest ${request}Asked December 22, 2026`,
    `OverviewRefusedSecondland — Rules for <b>small</b> banks${LIMIT}Asked December 21, 2026`,
    "OverviewFirstland — SupervisionThe Bank supervises commercial banks and may withdraw a licence.4 pages read · 2 min read",
  ]);
  const top = await page.getByRole("button", { name: "New report" }).boundingBox();
  expect(top!.y, "New report stands above the cards").toBeLessThan((await cards.first().boundingBox())!.y);
  await expect(tabs(page).getByRole("link"), "the list stands under its tab").toHaveText(ROW);
  await expect(tabs(page).locator('[aria-current="page"]')).toHaveText(["Research"]);
  const actions = page.getByTestId("research-actions");
  await expect(actions, "Start stands only under a request that has no report").toHaveText(["StartDelete", "Delete", "Delete"]);
  await scan(page, "the list");
  await cards.nth(2).click();
  await page.waitForURL((u) => u.pathname === `${LIST}/${id}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Firstland — Supervision");
  await expect(tabs(page).getByRole("link"), "one report: the same row").toHaveText(ROW);
  await expect(tabs(page).locator('[aria-current="page"]'), "one report stands under the Research tab").toHaveText(["Research"]);
});

// The owner's order of 2026-12-28 (PLAN-0016, deviations): the tab now, before the first report — Regulatory → Radar,
// Newsletter, Research, the owner's alone.
for (const [width, height, mobile] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`the Research tab, ${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });

    test(`the owner's Regulatory row at ${width} px is Radar, Newsletter, Research, and the tab opens the list`, async ({ page }) => {
      await logIn(page);
      await page.goto("/regulatory/radar");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Radar");
      await expect(tabs(page), "one row of tabs").toHaveCount(1);
      await expect(tabs(page).getByRole("link")).toHaveText(ROW);
      await expect(tabs(page).locator('[aria-current="page"]')).toHaveText(["Radar"]);
      const tab = tabs(page).getByRole("link", { name: "Research" });
      await expect(tab).toHaveAttribute("href", LIST);
      await tab.click();
      await page.waitForURL((u) => u.pathname === LIST);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Research");
      await expect(tabs(page).getByRole("link")).toHaveText(ROW);
      await expect(tabs(page).locator('[aria-current="page"]')).toHaveText(["Research"]);
      await expect(page.locator('nav[aria-label="Sections"]:visible').locator('[aria-current="page"]'), "the current section").toHaveText(["Regulatory"]);
      // the three segments stand whole inside the one track, each a full tap target on a phone, and nothing scrolls sideways
      const row = await tabs(page).evaluate((nav) => {
        const track = nav.querySelector("[data-pill-row]")!.getBoundingClientRect();
        return [...nav.querySelectorAll("a")].map((a) => {
          const b = a.getBoundingClientRect();
          return { name: a.textContent, height: b.height, inside: b.left >= track.left && b.right <= track.right + 1 && b.left >= 0 && b.right <= document.documentElement.clientWidth, whole: a.scrollWidth <= a.clientWidth };
        });
      });
      expect(row).toEqual(ROW.map((name) => ({ name, height: mobile ? 44 : 36, inside: true, whole: true })));
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "sideways").toBeLessThanOrEqual(0);
      await expect(page.getByRole("button", { name: /start|delete/i }), "nothing stored: nothing to start or delete").toHaveCount(0);
    });

    test(`a viewer and an account without a role at ${width} px: no Research tab, no row, and its address is not found`, async ({ page }) => {
      test.setTimeout(90_000);
      await logIn(page);
      for (const role of ["viewer", "none"] as const) {
        await be(role);
        for (const address of [LIST, `${LIST}/1`]) {
          const answer = await page.goto(address);
          await expect(page.getByText("could not be found"), `${role} ${address}`).toBeVisible();
          expect(await answer!.text(), `${role} ${address}: not to be indexed`).toMatch(/<meta name="robots" content="noindex"/);
          await expect(tabs(page), `${role} ${address}: no row of tabs`).toHaveCount(0);
          await expect(page.getByText("Research", { exact: false }), `${role} ${address}: the tab's name is nowhere`).toHaveCount(0);
          await expect(page.locator(`a[href^="${LIST}"]`), `${role} ${address}: no link to it`).toHaveCount(0);
        }
        // a page the reader does see: the menu around it holds nothing of the tab, on screen or in the answer as it left the server
        await page.goto("/markets");
        await expect(page.getByTestId("skeleton")).toHaveCount(0, { timeout: 30_000 });
        await expect(page.locator(`a[href^="${LIST}"]`), `${role} /markets: no link to it`).toHaveCount(0);
        await expect(page.getByRole("link", { name: "Research", exact: true }), `${role} /markets: no tab`).toHaveCount(0);
        const body = await (await page.context().request.get("/markets")).text();
        expect(body.match(/[">](?:Research|Newsletter|Regulatory|Radar)(?=[\\"<])|\/regulatory\/research/g) ?? [], `${role} /markets: no hidden name or address in the answer`).toEqual([]);
      }
    });
  });
}

test("the report page: fourteen parts, tables, the translation pair, the warning, doubted and removed, method versions", async ({ page }) => {
  test.setTimeout(120_000);
  const { id } = await store(asked("Sampleland", 20), { body: BODY });
  await logIn(page);
  const outside: string[] = [];
  page.on("request", (r) => outside.push(r.url()));
  await page.goto(`${LIST}/${id}`);
  await expect(page.getByRole("heading", { level: 2 })).toHaveText([...BODY.parts.map((p) => p.heading), "What was removed by the review"]);
  expect(BODY.parts).toHaveLength(14);
  await expect(page.getByRole("table")).toHaveCount(5);
  await expect(page.locator("#s1 tr").first()).toHaveText("Withdraw a licenceArticle 15");
  await expect(page.locator("#s2 tr").first(), "could not be established").toHaveText("Supervise bankscould not be established");
  await expect(page.getByTestId("research-notes")).toContainText("This is an analysis, not a legal opinion.");
  await expect(page.getByTestId("research-part-p14"), "the read-instead note").toContainText("https://bank.example/2 refused; the text was read at https://lex.example/2.");
  const law = page.locator("#s5");
  await expect(law.getByTestId("research-original")).toContainText("Минимальный размер уставного капитала");
  await expect(law.getByTestId("research-translation")).toContainText("The least capital of a bank is 100 billion soums");
  await expect(law.getByTestId("research-warning")).toContainText("only a translation");
  await expect(page.locator("#s8").getByTestId("research-mark")).toHaveText("The reviewer doubts this: the quoted passage does not support it.");
  await expect(page.getByTestId("research-removed")).toContainText("The Bank supervises every company.");
  // what the check left out: counted on top, and shown only when it is asked for
  await expect(page.getByTestId("research-check-notice")).toHaveText("The check by code: 17 statements given, 1 left out.");
  const leftOut = page.getByTestId("research-left-out");
  await expect(leftOut.getByText("The Bank supervises 4321 banks.")).toBeHidden();
  await leftOut.locator("summary").click();
  await expect(leftOut.getByText("The Bank supervises 4321 banks.")).toBeVisible();
  await expect(leftOut).toContainText("Not reliable, and no part of the report.");
  await expect(page.getByTestId("research-methods")).toContainText("Method: legal analyst, version 1");

  const links = await page.getByTestId("research-report").locator('a[href^="http"]').evaluateAll((as) => as.map((a) => [a.getAttribute("href")!.slice(0, 8), a.getAttribute("target"), a.getAttribute("rel")].join(" ")));
  expect(new Set(links)).toEqual(new Set(["https:// _blank noopener noreferrer"]));
  await scan(page, "the report at 375 px");

  await page.setViewportSize({ width: 1440, height: 900 });
  const pair = { left: (await law.getByTestId("research-original").boundingBox())!, right: (await law.getByTestId("research-translation").boundingBox())! };
  expect(pair.left.x + pair.left.width, "the translation stands beside the original").toBeLessThanOrEqual(pair.right.x);
  await scan(page, "the report at 1440 px");
  await page.screenshot({ path: "test-results/screens/research-report-light-1440.png", fullPage: true });
  const site = new URL(page.url()).origin;
  expect(outside.filter((url) => /^https?:/.test(url) && !url.startsWith(site) && !url.startsWith(FAKE_URL)), "no address outside the site").toEqual([]);
});

test("the form: English selected, Comparison and Georgian not offered, one button that saves the request and shows its id", async ({ page }) => {
  await logIn(page);
  await page.goto(LIST);
  await expect(page.getByTestId("research-empty")).toHaveText("No report yet");
  await page.getByRole("button", { name: "New report" }).click();
  const form = page.getByTestId("research-form");
  await expect(form.getByRole("radio", { name: "English" })).toBeChecked();
  await expect(form.getByRole("radio", { name: "Overview" })).toBeChecked();
  await expect(form.getByRole("radio")).toHaveCount(2);
  await expect(form).not.toContainText("Georgian");
  await expect(form).toContainText("is sent to a web search");
  await expect(form.getByRole("button")).toHaveText(["Save request"]);
  await expect(form.getByRole("combobox", { name: "Topic" }).locator("option")).toHaveText(["Resolution", "Supervision", "Deposit insurance", "Emergency liquidity", "Crypto", "Payments", "AML", "In my own words"]);

  // an empty country: nothing is sent, and the route refuses it too
  await form.getByRole("button", { name: "Save request" }).click();
  await expect(form.getByRole("alert")).toHaveText("Name a country.");
  const direct = await page.context().request.post(ROUTE, { data: { mode: "overview", language: "en", country: "", topic: "aml" } });
  expect([direct.status(), await direct.json()]).toEqual([400, { error: "Name a country." }]);

  await form.getByLabel("Country").fill("Sampleland");
  await expect(form.getByRole("alert"), "an answered complaint goes").toHaveCount(0);
  await form.getByRole("combobox", { name: "Topic" }).selectOption({ label: "In my own words" });
  await form.getByLabel("Topic in your own words").fill("Rules for small banks");
  await scan(page, "the form");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: "test-results/screens/research-form-light-1440.png", fullPage: true });
  await form.getByRole("button", { name: "Save request" }).click();
  await expect(page.getByTestId("research-saved")).toHaveText("Saved, not started. Request id: 00000000-0000-4000-8000-000000000601");
  await expect(page.getByTestId("issue-card")).toHaveText([/^OverviewNot run yetSampleland — Rules for small banksRequest 00000000-0000-4000-8000-000000000601/]);
});

test("viewer not found: neither page nor route says a word of Research, and the tables are not even asked", async ({ page, context }) => {
  test.setTimeout(90_000);
  const { id } = await store(asked("Sampleland", 20), { body: BODY });
  await logIn(page);
  await page.goto("about:blank");
  for (const role of ["viewer", "none"] as const) {
    await be(role);
    for (const address of [LIST, `${LIST}/${id}`]) {
      await post("/__fake/counts");
      const body = await (await context.request.get(address)).text();
      expect(Object.keys((await counts()).detail).filter((shape) => shape.includes("research")), `${role} ${address}: no read`).toEqual([]);
      expect(body, `${role} ${address}`).toContain("could not be found");
      for (const word of ["Research", "New report", "Sampleland", "The Bank supervises"]) expect(body, `${role} ${address}: "${word}"`).not.toContain(word);
    }
    await post("/__fake/counts");
    const answer = await context.request.post(ROUTE, { data: { mode: "overview", language: "en", country: "Sampleland", topic: "aml" } });
    expect([answer.status(), Object.keys((await counts()).detail).filter((shape) => shape.includes("research"))], role).toEqual([404, []]);
  }
});

// ── T8: Start and Delete ───────────────────────────────────────────────────────────────────────────────────────────
// The site under test has no GitHub token, so its own route can start nothing. The start checks answer the route in the
// browser; what the route itself decides is in tests/research-generate.test.ts.
const START = "/api/research/start";
const DELETE = "/api/research/delete";
/** Answers the start route in the browser and keeps what it was asked. */
async function answerStart(page: Page, look: { status: number; json: object }, press: { status: number; json: object } = { status: 202, json: { started: true } }) {
  const sent: unknown[] = [];
  await page.route(`**${START}**`, (route) => {
    const r = route.request();
    sent.push(r.method() === "GET" ? new URL(r.url()).search : r.postDataJSON());
    return route.fulfill(r.method() === "GET" ? look : press);
  });
  return sent;
}

test("start: asked only when pressed, what it uses is shown, and only the confirmation starts it", async ({ page }) => {
  const { request } = await store(asked("Sampleland", 22));
  await logIn(page);
  const sent = await answerStart(page, { status: 200, json: { cost: 1, left: 6, limit: 6, refusal: null } });
  await page.goto(LIST);
  const actions = page.getByTestId("research-actions");
  await expect(actions.getByRole("button")).toHaveText(["Start", "Delete"]);
  expect(sent, "opening the page asks nothing").toEqual([]);
  await actions.getByRole("button", { name: "Start" }).click();
  await expect(page.getByTestId("research-allowance")).toHaveText("This report uses 1 of the 6 units left today. One report runs at a time, and starts are 15 minutes apart. Start it?");
  await scan(page, "the confirmation of a start");
  await page.screenshot({ path: "test-results/screens/research-start-light-375.png", fullPage: true });
  await actions.getByRole("button", { name: "Not now" }).click();
  expect(sent, "looking starts nothing").toEqual([`?request=${request}`]);
  await actions.getByRole("button", { name: "Start" }).click();
  await actions.getByRole("button", { name: "Start report" }).click();
  await expect(actions).toHaveText("Started. The report is shown here when the run has ended. Open this page again later.");
  expect(sent.at(-1), "the id and nothing else").toEqual({ request });
  expect(sent).toHaveLength(3);
});

test("start refused: the reason in one sentence and no way to start; a site without a token says so", async ({ page }) => {
  await store(asked("Sampleland", 22));
  await logIn(page);
  await page.goto(LIST);
  const actions = page.getByTestId("research-actions");
  await actions.getByRole("button", { name: "Start" }).click();
  await expect(actions.getByRole("alert"), "the route itself").toHaveText("Start is not set up on this site.");
  const why = "Another Research run is going on. Start this one when it has ended.";
  await answerStart(page, { status: 200, json: { cost: 1, left: 5, limit: 6, refusal: why } });
  await actions.getByRole("button", { name: "Start" }).click();
  await expect(page.getByTestId("research-allowance")).toHaveText(why);
  await expect(actions.getByRole("button")).toHaveText(["Close"]);
  await page.unroute(`**${START}**`);
  // the state changed between the look and the press
  await answerStart(page, { status: 200, json: { cost: 1, left: 1, limit: 6, refusal: null } }, { status: 429, json: { error: why } });
  await actions.getByRole("button", { name: "Close" }).click();
  await actions.getByRole("button", { name: "Start" }).click();
  await expect(page.getByTestId("research-allowance")).toContainText("uses 1 of the 1 unit left today");
  await actions.getByRole("button", { name: "Start report" }).click();
  await expect(actions.getByRole("alert")).toHaveText(why);
});

test("delete: a report goes with its request after a confirmation, from its page and from the list", async ({ page }) => {
  test.setTimeout(90_000);
  const { id } = await store(asked("Firstland", 20), { body: BODY });
  await store(asked("Secondland", 21), { status: "refused", reason: "plan_limit" });
  await logIn(page);
  await page.goto(`${LIST}/${id}`);
  const actions = page.getByTestId("research-actions");
  await actions.getByRole("button", { name: "Delete" }).click();
  await expect(actions).toContainText("Delete this report and its request? This cannot be undone.");
  await scan(page, "the confirmation of a delete");
  await actions.getByRole("button", { name: "Keep" }).click();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 }), "kept").toHaveText("Firstland — Supervision");
  await actions.getByRole("button", { name: "Delete" }).click();
  await actions.getByRole("button", { name: "Delete report" }).click();
  await page.waitForURL((u) => u.pathname === LIST);
  await expect(page.getByTestId("issue-card")).toHaveCount(1);
  await expect(page.getByTestId("issue-card")).toContainText("Secondland");
  expect(await (await page.context().request.get(`${LIST}/${id}`)).text(), "its address").toContain("could not be found");

  await actions.getByRole("button", { name: "Delete" }).click();
  await actions.getByRole("button", { name: "Delete report" }).click();
  await expect(page.getByTestId("research-empty"), "the refused one, with its request").toHaveText("No report yet");
});

test("delete a request that never ran: after a confirmation it is gone and the others stay", async ({ page }) => {
  await store(asked("Firstland", 20));
  await store(asked("Secondland", 21));
  await logIn(page);
  await page.goto(LIST);
  const first = page.getByRole("group", { name: "Firstland — Supervision" });
  await first.getByRole("button", { name: "Delete" }).click();
  await expect(first).toContainText("Delete this request? This cannot be undone.");
  // every button is a full tap target on a phone
  for (const button of await page.getByTestId("research-actions").getByRole("button").all()) expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await first.getByRole("button", { name: "Delete request" }).click();
  await expect(page.getByTestId("issue-card")).toHaveCount(1);
  await expect(page.getByTestId("issue-card")).toContainText("Secondland");
});

test("a viewer's start and delete are not found, and nothing is read or deleted", async ({ page, context }) => {
  const { request } = await store(asked("Sampleland", 20));
  await logIn(page);
  await page.goto("about:blank");
  for (const role of ["viewer", "none"] as const) {
    await be(role);
    await post("/__fake/counts");
    const answers = [
      await context.request.get(`${START}?request=${request}`), await context.request.post(START, { data: { request } }),
      await context.request.post(DELETE, { data: { request } }), await context.request.get(DELETE),
    ];
    for (const answer of answers) expect([answer.status(), await answer.json()], role).toEqual([404, { error: "Not found." }]);
    expect(Object.keys((await counts()).detail).filter((shape) => shape.includes("research")), role).toEqual([]);
  }
  await be("owner");
  await page.goto(LIST);
  await expect(page.getByTestId("issue-card"), "still stored").toHaveCount(1);
});

test("before the tables exist everything fails closed: an empty list, not found, and a request that says it was not saved", async ({ page, context }) => {
  await store(asked("Sampleland", 20), { body: BODY });
  await post("/__fake/research?missing=1");
  await logIn(page);
  await page.goto(LIST);
  await expect(page.getByTestId("research-empty")).toHaveText("No report can be shown: the stored reports could not be read.");
  await page.getByRole("button", { name: "New report" }).click();
  await page.getByLabel("Country").fill("Sampleland");
  await page.getByRole("button", { name: "Save request" }).click();
  await expect(page.getByTestId("research-form").getByRole("alert")).toHaveText("The request could not be saved. Nothing was stored and nothing was started.");
  await expect(page.getByTestId("research-saved")).toHaveCount(0);
  for (const address of [`${LIST}/1`, `${LIST}/999`, `${LIST}/abc`, `${LIST}/1%20or%201=1`]) {
    const body = await (await context.request.get(address)).text();
    expect(body, address).toContain("could not be found");
    expect(body, address).not.toContain("PGRST205");
    expect(body, address).not.toContain("schema cache");
  }
});
