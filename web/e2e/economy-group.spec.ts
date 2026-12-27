// SPEC-0018 step B / PLAN-0010 T7–T8: the pages of the group "emerging-markets" (Kazakhstan, Uzbekistan, Kyrgyzstan,
// Armenia, Azerbaijan), with made-up numbers switched on for this file's checks (/__fake/economy?emerging=1).
//   "every figure has its period" (REQ-1805, AC-1806);  "a missing figure is left out" (REQ-1806, AC-1807);
//   "an entry only when it has a page" (REQ-1803, AC-1804, its page part);  "who sees what" (REQ-1814, AC-1807).
// The sample data gives a viewer Kazakhstan alone: the other four banks are not shareable, so for a viewer each of those
// countries has two key figures and no page. Armenia's page came with its central bank's rate (D-144).
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { leave, open } from "./economy-record";
import { EMERGING_NEWS, EMERGING_NOT_SHOWN, EMERGING_OUTLET_NAMES, EMERGING_OWNER_ONLY, FAKE_URL, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const address = (name: string) => `/economy/${name.toLowerCase()}`;
const WITH_PAGE = ["Kazakhstan", "Uzbekistan", "Kyrgyzstan", "Armenia", "Azerbaijan"]; // the owner's, in the row's order
const FIVE = WITH_PAGE;
const SHOTS = path.resolve(__dirname, "../../docs/screens/em-figures");

const post = (p: string) => fetch(`${FAKE_URL}${p}`, { method: "POST" });
async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}
const NOT_FOUND = "could not be found";
const tiles = (page: Page, where: string) =>
  page.locator(`${where} [data-testid="tile"]`).evaluateAll((els) =>
    els.map((e) => ({
      title: e.getAttribute("title") ?? "",
      href: e.getAttribute("href") ?? "",
      value: e.querySelector('[data-testid="tile-value"]')?.textContent ?? "",
      date: e.querySelector('[data-testid="tile-date"]')?.textContent ?? "",
    })),
  );

test.beforeEach(async () => {
  await post("/__fake/today?role=owner&quiet=1");
  await post("/__fake/economy?emerging=1");
});
test.afterEach(leave);

test("every figure has its period and its frequency; a forecast says so, beside its value, and is no key figure and on no chart", async ({ page }) => {
  test.setTimeout(180_000);
  await logIn(page);
  const year = new Date().getUTCFullYear();
  for (const name of WITH_PAGE) {
    await open(page, address(name));
    await expect(page.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();
    const key = await tiles(page, 'main [data-block="key"]');
    expect(key.map((t) => t.href.replace("/series/", "").replace(/[A-Z]{3}$/, "")).slice(0, 2), name).toEqual(["IMFCPIYOY", "WBGDPGROWTH"]);
    expect(key.length, `${name}: the key line`).toBe(3);
    const all = await tiles(page, "main");
    expect(all.length, `${name}: three key figures, unemployment, two forecasts for two years`).toBe(8);
    for (const t of all) {
      expect(t.value, `${name}, ${t.title}`).toMatch(/\d/);
      expect(t.date, `${name}, ${t.title}`).toMatch(/^([A-Z][a-z]{2} \d{4}, monthly|\d{4}, annual|[A-Z][a-z]{2} \d{1,2}, \d{4}, daily|IMF forecast \d{4}, annual)$/);
    }
    const ahead = all.filter((t) => t.href.includes("IMFWEO"));
    expect(ahead.map((t) => t.date), `${name}: this year's and the next`).toEqual([year, year + 1, year, year + 1].map((y) => `IMF forecast ${y}, annual`));
    expect(key.filter((t) => t.href.includes("IMFWEO") || t.date.includes("forecast"))).toEqual([]);
    const charts = await page.locator('main [data-block="data"] [data-slot="card-content"] [data-testid]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
    expect(charts, name).toEqual(["inflation-history", "growth-history", "rate-history"]);
    for (const id of charts) await expect(page.getByTestId(id!).locator(".recharts-line path").first(), `${name}: ${id} draws its line`).toBeAttached();
  }
});

test("a forecast's own page headlines this year's value, says it is a forecast and draws it as one", async ({ page }) => {
  await logIn(page);
  const year = new Date().getUTCFullYear();
  await open(page, address("Kazakhstan"));
  const tile = (await tiles(page, "main")).find((t) => t.href === "/series/IMFWEOGDPFKAZ" && t.date.includes(String(year)))!;
  await page.goto("/series/IMFWEOGDPFKAZ");
  await expect(page.getByTestId("latest-date")).toHaveText(`IMF forecast ${year}`, { timeout: 30_000 });
  await expect(page.getByTestId("latest-value"), "the same value as on the country's page").toHaveText(tile.value);
  await expect(page.getByTestId("change-1d")).toHaveCount(0);
  await expect(page.getByText(`Every year on this chart, ${year} to ${year + 5}, is an IMF forecast.`)).toBeVisible();
  await expect(page.getByTestId("series-chart").locator("path.recharts-area-curve")).toHaveAttribute("stroke-dasharray", "6 4");
});

test("a missing figure is left out, not shown empty; the page keeps the one order", async ({ page }) => {
  test.setTimeout(120_000);
  await logIn(page);
  for (const name of WITH_PAGE) {
    await open(page, address(name));
    const main = page.locator("main");
    for (const words of ["Not in the registry", "No data", "not available to viewers", "No forecast has been loaded"]) await expect(main.getByText(words), `${name}: ${words}`).toHaveCount(0);
    const parts = await main.locator("[data-block], footer").evaluateAll((els) => els.map((e) => e.getAttribute("data-block") ?? e.tagName));
    // the owner's order of 2026-12-26: "then news, then sources"; the owner's block "What is happening" stays at the top (PLAN-0014 T7)
    expect(parts, name).toEqual(["analysis", "key", "data", "news", "calendar", "FOOTER"]);
    await expect(main.locator("details"), `${name}: nothing is folded`).toHaveCount(0);
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(axe.violations.map((v) => `${name}: ${v.id} — ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  }
});

test("an entry only when it has a page: three key figures or not found, for the owner and for a viewer", async ({ page, context }) => {
  test.setTimeout(180_000);
  await logIn(page);
  const found = async (name: string) => {
    const response = await context.request.get(address(name));
    const body = await response.text();
    await page.goto(address(name));
    const missing = page.locator("main, body").getByText(NOT_FOUND);
    const heading = page.getByRole("heading", { level: 1, name, exact: true });
    await expect(missing.or(heading).first()).toBeVisible({ timeout: 30_000 });
    // (the words "could not be found" travel in every page's data, unseen: what is on screen and the mark decide)
    const there = await heading.isVisible();
    expect(/<meta name="robots" content="noindex"/.test(body), `${name}: only an address that is not found asks not to be indexed`).toBe(!there);
    // as every page of the site that is not there: the frame has left before the page is known, so the status is 200
    expect(response.status(), name).toBe(200);
    if (!there) for (const word of ["Important news", "key figures", "IMF forecast"]) expect(body, `${name}, not found: ${word}`).not.toContain(word);
    return there;
  };
  const pages = async () => {
    const out: string[] = [];
    for (const name of FIVE) if (await found(name)) out.push(name);
    return out;
  };
  expect(await pages(), "the owner: all five have three key figures").toEqual(WITH_PAGE);
  expect(await found("France")).toBe(false);
  await post("/__fake/today?role=viewer&quiet=1");
  expect(await pages(), "a viewer: only a country whose three figures are theirs to see").toEqual(["Kazakhstan"]);
  await open(page, address("Kazakhstan"));
  expect((await tiles(page, 'main [data-block="key"]')).length, "a page a viewer can open has three key figures").toBe(3);
  // nothing loaded yet (the live site before the first run): no page for anyone, and no error
  await post("/__fake/today?role=owner&quiet=1");
  await post("/__fake/economy?emerging=0");
  expect(await pages(), "before the first figures").toEqual([]);
});

test("who sees what: a viewer's answer at any of the five addresses holds no value, id or credit line of a source that is not shareable", async ({ page, context }) => {
  test.setTimeout(180_000);
  await logIn(page);
  const answer = async (name: string) => (await (await context.request.get(address(name))).text()).replace(/\\/g, "");
  // the owner first: what there is to leak, and what the viewer's request meets kept from the owner's
  const secrets: string[] = [];
  for (const { country, id, credit } of EMERGING_OWNER_ONLY) {
    await open(page, address(country));
    const rate = (await tiles(page, 'main [data-block="key"]')).find((t) => t.href === `/series/${id}`)!;
    secrets.push(rate.value, id, credit, credit.replace("Sample: ", ""));
    const body = await answer(country);
    for (const s of secrets.slice(-4)) expect(body, `the check itself: the owner's answer holds ${s}`).toContain(s);
  }
  expect(secrets.length).toBe(16);
  await post("/__fake/today?role=viewer&quiet=1");
  for (const name of FIVE) {
    const body = await answer(name);
    for (const s of secrets) expect(body, `a viewer's ${name} holds ${s}`).not.toContain(s);
  }
  // an account without a role: no figure
  await post("/__fake/today?role=none&quiet=1");
  await page.goto(address("Kazakhstan"));
  await expect(page.getByText("Your account does not have access yet. Please ask the site owner.")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('main [data-testid="tile"]')).toHaveCount(0);
});

// ---- PLAN-0013 T6 (REQ-1808, REQ-1809; AC-1810) ----

test("country news: the owner reads the newest eight of three outlets, a viewer the shareable outlet's alone, each country only its own; with none, the one line", async ({ page, context }) => {
  test.setTimeout(180_000);
  await logIn(page);
  const EMPTY = "No country news in the last 30 days";
  const block = (name: string) => page.getByRole("region", { name: `${name} news`, exact: true });
  const shown = (name: string) =>
    block(name).getByRole("listitem").evaluateAll((els) =>
      els.map((li) => ({ title: li.querySelector("a")?.textContent, href: li.querySelector("a")?.getAttribute("href"), target: li.querySelector("a")?.getAttribute("target"), date: li.querySelector("time")?.textContent, text: li.textContent ?? "" })),
    );
  const answer = async (name: string) => (await context.request.get(address(name))).text();
  const all = Object.values(EMERGING_NEWS).flat();
  const { n1, n2, n3 } = EMERGING_OUTLET_NAMES;

  // the owner, one country after the other: each finds its own, newest first, and nothing of the other's
  for (const [name, news] of Object.entries(EMERGING_NEWS)) {
    await open(page, address(name));
    const list = await shown(name);
    expect(list.map((it) => it.title), name).toEqual(news.slice(0, 8).map(([title]) => title));
    list.forEach((it, i) => {
      expect(it.href, it.title!).toMatch(/^https:\/\/example\.test\/em\/sample-/);
      expect(it.target, `${it.title}: opens the outlet's page beside this one`).toBe("_blank");
      expect(it.text, `${it.title}: its outlet`).toContain(EMERGING_OUTLET_NAMES[news[i][1]]);
      expect(it.date, `${it.title}: its date`).toMatch(/^[A-Z][a-z]{2} \d{1,2}, \d{4}$/);
    });
    await expect(page.locator("main footer"), "the outlets shown are credited").toContainText(`News: ${n1}, ${n2}, ${n3}; each headline belongs to its publisher.`);
    const body = await answer(name);
    expect(body, "the check itself: the answer holds the headlines").toContain(news[0][0]);
    for (const [title] of all.filter((it) => !news.includes(it))) expect(body, `${name} holds the other country's "${title}"`).not.toContain(title);
    for (const title of EMERGING_NOT_SHOWN) expect(body, `${name} holds "${title}"`).not.toContain(title);
  }
  for (const name of ["Kyrgyzstan", "Azerbaijan"]) {
    await open(page, address(name));
    await expect(block(name).getByText(EMPTY)).toBeVisible();
    await expect(block(name).getByRole("link")).toHaveText("News");
    await expect(page.locator("main footer")).not.toContainText("each headline belongs to its publisher");
  }

  // a viewer, whose request meets what the owner's left kept: the shareable outlet's one headline, and in the raw
  // answer at any of the five addresses no title, link or name of the other two outlets
  await post("/__fake/today?role=viewer&quiet=1");
  await open(page, address("Kazakhstan"));
  expect((await shown("Kazakhstan")).map((it) => it.title)).toEqual([EMERGING_NEWS.Kazakhstan[0][0]]);
  await expect(page.locator("main footer")).toContainText(`News: ${n1}; each headline belongs to its publisher.`);
  const hidden = all.filter(([, outlet]) => outlet !== "n1").map(([title]) => title);
  expect(hidden.length).toBe(11);
  for (const name of FIVE) {
    const body = await answer(name);
    for (const words of [...hidden, n2, n3, "kursiv", "timesca"]) expect(body, `a viewer's ${name} holds "${words}"`).not.toContain(words);
  }

  // and in the other order: the viewer first, then the owner
  await post("/__fake/reset");
  expect(await answer("Kazakhstan")).not.toContain(hidden[0]);
  await post("/__fake/today?role=owner&quiet=1");
  expect(await answer("Kazakhstan"), "the owner gets the owner's list after a viewer filled the viewer's").toContain(hidden[0]);
});

// ---- PLAN-0010 T10–T11 (REQ-1803; AC-1804, AC-1826): the tab, the country row, the two temporary redirects ----

const GROUP = "/economy/emerging-markets";
const tabRow = (page: Page) => page.getByRole("navigation", { name: "Economy", exact: true });
const countryRow = (page: Page) => page.getByRole("navigation", { name: "Emerging Markets", exact: true });

test("the country row: the owner's countries in order, the open one marked; the tab is open on each; the addresses lead there for now", async ({ page, context }) => {
  test.setTimeout(180_000);
  await logIn(page);
  for (const [from, to] of [["/economy", "/economy/georgia"], [GROUP, "/economy/kazakhstan"]] as const) {
    const answer = await context.request.get(from, { maxRedirects: 0 });
    expect(answer.status(), `${from}: a temporary redirect`).toBe(307);
    expect(new URL(answer.headers().location, page.url()).pathname, from).toBe(to);
  }
  // a click on the tab, as a reader does it
  await open(page, "/economy/georgia");
  await expect(countryRow(page), "a country outside the group has no country row").toHaveCount(0);
  await tabRow(page).getByRole("link", { name: "Emerging Markets", exact: true }).click();
  await page.waitForURL((u) => u.pathname === "/economy/kazakhstan");
  for (const name of WITH_PAGE) {
    await open(page, address(name));
    expect(await countryRow(page).getByRole("link").allInnerTexts(), `${name}: the row`).toEqual(WITH_PAGE);
    expect(await countryRow(page).locator('[aria-current="page"]').allInnerTexts(), name).toEqual([name]);
    expect(await tabRow(page).getByRole("link").allInnerTexts(), name).toEqual(["Georgia", "United States", "Euro area", "United Kingdom", "Japan", "Emerging Markets"]);
    expect(await tabRow(page).locator('[aria-current="page"]').allInnerTexts(), `${name}: the tab is open`).toEqual(["Emerging Markets"]);
  }
  await countryRow(page).getByRole("link", { name: "Uzbekistan", exact: true }).click();
  await page.waitForURL((u) => u.pathname === "/economy/uzbekistan");
  await expect(page.getByRole("heading", { level: 1, name: "Uzbekistan", exact: true })).toBeVisible();
});

test("one country, no row: a viewer whose only country is Kazakhstan lands there and reads its name in the title; with none, not found", async ({ page, context }) => {
  test.setTimeout(120_000);
  await post("/__fake/today?role=viewer");
  await logIn(page);
  await page.goto(GROUP);
  await page.waitForURL((u) => u.pathname === "/economy/kazakhstan");
  await expect(page.getByRole("heading", { level: 1, name: "Kazakhstan", exact: true })).toBeVisible();
  await expect(countryRow(page)).toHaveCount(0);
  expect(await tabRow(page).locator('[aria-current="page"]').allInnerTexts()).toEqual(["Emerging Markets"]);
  await post("/__fake/economy?emerging=0");
  expect((await context.request.get(GROUP, { maxRedirects: 0 })).status(), "nothing stored: no country for anyone").toBe(404);
});

test("on a phone the Emerging Markets tab is in view when a country's page is opened by its address", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await logIn(page);
  await open(page, address("Kazakhstan"));
  const tab = tabRow(page).getByRole("link", { name: "Emerging Markets", exact: true });
  await expect(tab).toHaveAttribute("aria-current", "page");
  // the row scrolls on this screen (the check itself: without that the tab is in view whatever the code does), and
  // nobody has touched it: the whole tab lies inside the part of the row that shows
  await expect
    .poll(() =>
      tab.evaluate((e) => {
        let row = e.parentElement!;
        while (row.scrollWidth <= row.clientWidth + 1 && row !== document.body) row = row.parentElement!;
        const [t, r] = [e.getBoundingClientRect(), row.getBoundingClientRect()];
        return { scrolls: row !== document.body, inView: t.left >= r.left - 0.5 && t.right <= Math.min(r.right, innerWidth) + 0.5 };
      }),
    )
    .toEqual({ scrolls: true, inView: true });
  await context.close();
});

for (const [width, height] of [[375, 812], [1440, 900]] as const) {
  test(`the page at ${width} px: every figure whole, no sideways scroll, in both themes`, async ({ browser }) => {
    test.setTimeout(180_000);
    const phone = width < 640;
    const context = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone });
    const page = await context.newPage();
    await logIn(page);
    for (const name of WITH_PAGE) {
      await open(page, address(name));
      const row = await countryRow(page).getByRole("link").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
      expect(row.length, `${name}: the country row`).toBe(WITH_PAGE.length);
      if (phone) for (const tall of row) expect(tall, `${name}: a country is a 44 px target`).toBeGreaterThanOrEqual(44);
      const inView = await countryRow(page).locator('[aria-current="page"]').evaluate((e) => {
        const r = e.getBoundingClientRect();
        return r.left >= 0 && r.right <= document.documentElement.clientWidth + 0.5;
      });
      expect(inView, `${name}: the open country is whole on screen`).toBe(true);
      const tops = await page.locator('main [data-block="key"] [data-testid="tile"]').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
      expect(new Set(tops).size, `${name}: rows of the key line`).toBeLessThanOrEqual(phone ? 2 : 1);
      for (const theme of ["light", "dark"] as const) {
        await page.evaluate((t) => {
          document.documentElement.dataset.theme = t;
        }, theme);
        await page.waitForTimeout(500);
        const cut = await page.locator('main [data-testid="tile-value"], main [data-testid="tile-date"]').evaluateAll((els) => {
          const out: string[] = [];
          for (const e of els) {
            const tile = e.closest('[data-testid="tile"]')!.getBoundingClientRect();
            const r = e.getBoundingClientRect();
            if (e.scrollWidth > e.clientWidth || r.right > tile.right + 0.5 || r.bottom > tile.bottom + 0.5) out.push(`${e.textContent} (${Math.round(r.width)} px in ${Math.round(tile.width)} px)`);
          }
          return out;
        });
        expect(cut, `${name}, ${width} px, ${theme}: cut off`).toEqual([]);
        const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(sideways, `${name}, ${width} px, ${theme}: sideways scroll`).toBeLessThanOrEqual(0);
        if (name === "Kazakhstan" && process.env.EM_SHOTS) {
          await page.waitForTimeout(1500); // the charts' lines have finished drawing themselves
          await page.screenshot({ path: `${SHOTS}/kazakhstan-${width}-${theme}.png`, fullPage: true });
        }
      }
    }
    await context.close();
  });
}
