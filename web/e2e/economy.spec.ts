// SPEC-0017 — the Economy section's country pages, /economy/<country>, drawn by one template from each country's
// entry (lib/economy/countries.ts).
//   AC-1703 "nothing lost": everything the record of the old page holds (tests/fixtures/economy-before.json, written
//            from the old pages before the move) is on the new page — in all four states of the record;
//   AC-1704 "nothing added": the new page holds no figure, chart, headline, credit line, link or text that is not in
//            the record, except the block headings and the two plain lines with their one link;
//   AC-1706 "an empty block says so";  AC-1702 (part): a country that is not in the list is "not found".
//   AC-1701, AC-1708: the header's four sections and the links into the section;  AC-1702: the old addresses;
//   AC-1707 "who sees what" (the cache's own both-orders check over every page is e2e/cache.spec.ts).
// The record holds each text's shape (e2e/economy-record.ts: digits and dates masked, because the sample data moves
// with the calendar). The old pages are gone since PLAN-0004 T5: until then each check also read the old page in the
// same run and compared every exact value with it (T2–T3). The check that the old pages matched the record
// (e2e/economy-record.spec.ts, T1) ended with them; what remains of it is here — the new pages against the record.
import { readFileSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { ADDED_RATE, ALLOWED_NEW, collect, enter, GONE_WITH_THE_FOLD, inTheNewTemplate, items, keyFirst, keyLine, leave, missing, NEW_CARD_HEADINGS, onRecordsClock, open, shape, STATE_NAMES, type OldPage, type PageRecord, type StateName, withoutAddedRate, withTodaysAddresses, withTwoTopics } from "./economy-record";
import { ANALYSIS_BAD_LINKS, ANALYSIS_HEADLINE, ANALYSIS_MARK, ANALYSIS_OLD_MARK, FAKE_URL, POLICY_RATES, policyDay, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const RECORD =withTodaysAddresses((JSON.parse(readFileSync(path.resolve(__dirname, "../tests/fixtures/economy-before.json"), "utf-8")) as {
  states: Record<StateName, Record<OldPage, PageRecord>>;
}).states);
// Georgia's news shows two topics since PLAN-0013 T7 (AC-1810): the one block of the record that is read differently
const BEFORE = Object.fromEntries(STATE_NAMES.map((s) => [s, { ...RECORD[s], "/markets/georgia": withTwoTopics(RECORD[s]["/markets/georgia"]) }])) as typeof RECORD;

/** Each country page, the key of the old page's record (the address it had before the move), its blocks in order
 *  (the owner's order of 2026-12-25, which replaces SPEC-0018 REQ-1801's: the same for every country, so written once),
 *  its key line (REQ-1802), and whether it has a news list of its own. */
const BLOCKS = ["key", "data", "news", "calendar"];
const COUNTRIES: { name: string; path: string; old: OldPage; key: string[]; rates: boolean; news: boolean }[] = [
  {
    name: "United States", path: "/economy/united-states", old: "/markets/us-economy",
    key: ["CPIAUCSL", "DFF", "UNRATE", "PAYEMS"], // the sample data's registry holds no US series: a tile is titled by its id
    rates: false, // no exchange-rate card: the next card of its data stands beside the main chart (SPEC-0018 §9a)
    news: false,
  },
  {
    name: "Georgia", path: "/economy/georgia", old: "/markets/georgia",
    // the owner's order of 2026-12-26: "Georgia: policy rate, inflation, real GDP growth, unemployment"
    key: ["Georgia Policy Rate", "Georgia CPI, YoY", "Georgia Real GDP, YoY", "Georgia Unemployment"],
    rates: true, // "exchange rates in one card one third (Georgia: dollar, euro, pound)": the pound is the one addition
    news: true,
  },
];

/** The pieces of text the added rate's row puts on the page, as the record's shapes; none when it is not drawn. */
const addedRateTexts = (page: Page) =>
  page.locator(`main [data-testid="tile"][href="${ADDED_RATE}"]`).evaluateAll((rows) =>
    rows.flatMap((row) =>
      [row, ...row.querySelectorAll("*")]
        .filter((el) => !el.closest("svg") && (el as HTMLElement).checkVisibility())
        .map((el) => [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent).join("").replace(/\s+/g, " ").trim())
        .filter(Boolean),
    ),
  );

/** The page as read, on the record's clock, without the one added figure — whose presence is checked on its own. */
async function readForRecord(page: Page, record: PageRecord): Promise<PageRecord> {
  const texts = shape(await addedRateTexts(page));
  return withoutAddedRate(shape(onRecordsClock(await collect(page), record)), texts);
}

/** Every figure of the key line whole (SPEC-0018 REQ-1802; AC-1801 "same text and value"): a tile's title, the value and
 *  the date are not cut, and nothing a tile holds passes its edges. Returns what is wrong, one line each. */
const keyLineFaults = (page: Page, where = 'main [data-block="key"]') =>
  page.locator(where).locator('[data-testid="tile"], [data-testid="key-figure"]').evaluateAll((tiles) => {
    const faults: string[] = [];
    for (const tile of tiles) {
      const name = tile.getAttribute("title") ?? tile.querySelector("a")?.getAttribute("title") ?? "?";
      const box = tile.getBoundingClientRect();
      for (const id of ["tile-title", "tile-value", "key-value", "tile-date"]) {
        for (const el of tile.querySelectorAll(`[data-testid="${id}"]`)) {
          if (!(el.textContent ?? "").trim()) faults.push(`${name}: ${id} is empty`);
          if (el.scrollWidth > el.clientWidth) faults.push(`${name}: ${id} "${el.textContent}" is cut — ${el.scrollWidth} px of text in ${el.clientWidth} px`);
        }
      }
      for (const el of tile.querySelectorAll("*")) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        if (r.bottom > box.bottom + 0.5) faults.push(`${name}: <${el.tagName.toLowerCase()}> "${(el.textContent ?? "").trim().slice(0, 30)}" passes the tile's bottom edge by ${Math.round(r.bottom - box.bottom)} px`);
        // (the 1-year line's end dot is drawn centred on the line's last point, so half of it stands past the edge)
        if (r.right > box.right + 0.5 && el.getAttribute("data-testid") !== "spark-dot") faults.push(`${name}: <${el.tagName.toLowerCase()}> "${(el.textContent ?? "").trim().slice(0, 30)}" passes the tile's right edge by ${Math.round(r.right - box.right)} px`);
      }
    }
    return faults;
  });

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
    // SPEC-0018 AC-1801 (PLAN-0005 T8). The record is compared whole, item by item; the one thing read differently is
    // the ORDER of the figures, which is the change itself: the figures of the key line come first (keyFirst), and
    // which figures those are is checked here against REQ-1802, for the owner and for a viewer alike.
    test(`nothing lost in the new order: ${country.name} shows, with nothing to open, everything the old page showed, in every state of the record`, async ({ page }) => {
      test.setTimeout(300_000);
      await logIn(page);
      for (const state of STATE_NAMES) {
        await enter(state);
        await open(page, country.path);
        expect(new URL(page.url()).pathname, "the new address is a page of its own, not a redirect").toBe(country.path);
        expect(await keyLine(page), `${state}: the key line`).toEqual(country.key);
        await expect(page.locator("main details"), `${state}: nothing is folded`).toHaveCount(0);
        const read = await collect(page);
        for (const h of read.lists.flatMap((l) => l.headlines)) expect(Date.now() - Date.parse(h.published), `${state}: "${h.title}" is of the last 30 days`).toBeLessThan(30 * 86_400_000);
        // The owner's order of 2026-12-26: "Nothing the pages show today may be lost: every figure, chart, date,
        // "stale" mark, link to the series page and source stays." The record is compared whole; the only differences
        // read into it are the two of inTheNewTemplate (the description line; a source's heading moved to the sources'
        // line), and the one added figure is taken off the page before the comparison (SPEC-0018 AC-1801).
        const now = await readForRecord(page, BEFORE[state][country.old]);
        const before = inTheNewTemplate(keyFirst(BEFORE[state][country.old], country.key), now);
        expect(before.figures.length, `${state}: the reordered record holds every figure once`).toBe(BEFORE[state][country.old].figures.length);
        expect(before.figures.length + before.charts.length, "the record is not empty").toBeGreaterThan(3);
        expect(missing(items(before), items(now)), `${state}: in the record, not on ${country.path}`).toEqual([]);
        // every source the record names beside a figure is still named in words on the page
        for (const group of new Set(BEFORE[state][country.old].figures.map((f) => f.group))) {
          if (BEFORE[state][country.old].texts.includes(group)) expect(read.texts.join(" | "), `${state}: the source "${group}" is still named on the page`).toContain(group);
        }
        // "A figure appears once on a page."
        const hrefs = read.figures.map((f) => f.href);
        expect(hrefs.filter((h, i) => hrefs.indexOf(h) !== i), `${state}: figures drawn twice`).toEqual([]);
        // the one addition: the pound's rate, in the exchange-rate card — for a viewer a tile without a value, as the
        // dollar's and the euro's are (SPEC-0018 REQ-1819)
        const added = read.figures.filter((f) => f.href === ADDED_RATE);
        expect(added.length, `${state}: the added rate`).toBe(country.rates ? 1 : 0);
        if (country.rates && state.startsWith("viewer")) {
          expect(added[0].value, `${state}: the added rate has no value for a viewer`).toBeNull();
          expect(added[0].text, `${state}: the added rate`).toContain("This data is not available to viewers yet");
        }
      }
    });

    test(`nothing added in the new order: ${country.name} shows nothing the old page did not, but the block headings and the two plain lines`, async ({ page }) => {
      test.setTimeout(300_000);
      await logIn(page);
      for (const state of STATE_NAMES) {
        await enter(state);
        await open(page, country.path);
        await expect(page.locator("main details"), `${state}: nothing is folded`).toHaveCount(0);
        const now = await readForRecord(page, BEFORE[state][country.old]);
        // Beyond the block headings and the plain lines, a page with an exchange-rate card may show that card's
        // heading (SPEC-0018 AC-1801, 3) — and nothing else: the captions that named a key figure's source beside it
        // are gone ("sources go in one small line at the end of the page"), and the added rate is checked in "nothing lost".
        const allowed = [...ALLOWED_NEW, ...(country.rates ? NEW_CARD_HEADINGS : [])];
        const extra = (than: PageRecord, have: PageRecord) => missing(missing(items(have), items(than)), allowed);
        expect(extra(inTheNewTemplate(keyFirst(BEFORE[state][country.old], country.key), now), now), `${state}: on ${country.path}, not in the record`).toEqual([]);
        for (const words of GONE_WITH_THE_FOLD) expect(now.texts, `${state}: "${words}" went with the fold`).not.toContain(words);
        await expect(page.locator('main [data-testid="tile-source"]'), `${state}: no source caption beside a figure`).toHaveCount(0);
      }
    });
  });
}

// PLAN-0005 T10 (SPEC-0018 REQ-1801, REQ-1809 "in step A"; AC-1801): the news block is headed "Important news"; a
// page with no country news says "No country news in the last 30 days", with a link to News only for a reader whose
// menu has News; "No calendar yet" is the last thing on the page (the owner, 2026-12-25).
test("an empty block says so: no country news in the last 30 days with its link to News, no calendar yet at the very end, nothing folded, no intro", async ({ page, context }) => {
  test.setTimeout(180_000);
  await logIn(page);
  for (const country of COUNTRIES) {
    await open(page, country.path);
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { level: 2, name: "Important news", exact: true }), country.name).toBeVisible();
    await expect(main.getByText("No country news yet"), `${country.name}: the old line is gone`).toHaveCount(0);
    await expect(main.getByText("Markets → News"), `${country.name}: the old link is gone`).toHaveCount(0);
    const calendar = main.getByText("No calendar yet", { exact: true });
    await expect(calendar, country.name).toHaveCount(1);
    await expect(calendar, `${country.name}: on the page without opening anything`).toBeVisible();
    // the blocks in the template's order; nothing stands between the page's header and the key line (the place of
    // "What is happening", SPEC-0018 REQ-1801)
    // (the owner's page opens with the owner's block "What is happening" since PLAN-0014 T7; nothing else stands
    // between the page's header and the key line)
    expect(await main.locator("[data-block]").evaluateAll((els) => els.map((e) => e.getAttribute("data-block"))), country.name).toEqual(["analysis", ...BLOCKS]);
    expect(await main.locator(":scope > *").evaluateAll((els) => els.slice(0, 3).map((e) => e.tagName + (e.getAttribute("data-block") ?? ""))), `${country.name}: no intro`).toEqual(["HEADER", "SECTIONanalysis", "DIVkey"]);
    await expect(main.locator("details"), `${country.name}: nothing is folded`).toHaveCount(0);
    for (const words of GONE_WITH_THE_FOLD) await expect(main.getByText(words, { exact: true }), `${country.name}: "${words}" went with the fold`).toHaveCount(0);
    const none = main.getByText("No country news in the last 30 days");
    if (country.news) {
      await expect(none, `${country.name} has a news list`).toHaveCount(0);
      // its block is unchanged in content: the five headlines and the link to all of them, at its new address
      const list = main.getByRole("region", { name: "Georgia news" });
      await expect(list.getByRole("listitem")).toHaveCount(5);
      await expect(list.getByRole("link", { name: "All Georgia news →" })).toHaveAttribute("href", "/news/georgia");
    } else {
      await expect(none).toHaveCount(1);
      await expect(none).toBeVisible();
      await expect(none.getByRole("link")).toHaveCount(1);
      await expect(none.getByRole("link")).toHaveText("News");
      await expect(none.getByRole("link")).toHaveAttribute("href", "/news/global");
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${country.name}: no sideways scroll`).toBeLessThanOrEqual(0);
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(axe.violations.map((v) => `${country.name}: ${v.id} — ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  }

  // a viewer, whose menu has no News section (SPEC-0018 REQ-1818): the same sentence, and no link into it — on the
  // page and in the answer as it left the server (afterEach puts the owner back)
  await fetch(`${FAKE_URL}/__fake/today?role=viewer`, { method: "POST" });
  const empty = COUNTRIES.find((c) => !c.news)!;
  await open(page, empty.path);
  const line = page.getByRole("main").getByText("No country news in the last 30 days");
  await expect(line, "a viewer reads the sentence").toBeVisible();
  await expect(line.getByRole("link"), "a viewer gets no link to a section hidden from them").toHaveCount(0);
  const answer = await (await context.request.get(empty.path)).text();
  expect(answer, "the check itself: the answer is the page").toContain("No country news in the last 30 days");
  // (an address as a value of its own, in the HTML or in the data React reads from it — as e2e/menu.spec.ts searches)
  expect(answer.match(/"\/news(?=[/"\\?])/g) ?? [], "a viewer's answer names no News address").toEqual([]);
});

// ---- One order for every country (SPEC-0018 AC-1802 without its A3 clause; REQ-1802), in the owner's order of
// 2026-12-25: "First the key figures, then all the data, then the news, then the sources", and the calendar line "to the
// very end" ----

/** Pictures of the two pages for the eye: written by the check below as it goes. */
const ORDER_SHOTS = path.resolve(__dirname, "../.tmp/economy-order");

/** Runs `look` with the page in the light and then the dark theme, and puts the page's own theme back. */
async function inBothThemes(page: Page, look: (theme: "light" | "dark") => Promise<void>) {
  const before = await page.evaluate(() => document.documentElement.dataset.theme ?? null);
  for (const theme of ["light", "dark"] as const) {
    await page.evaluate((t) => {
      document.documentElement.dataset.theme = t;
    }, theme);
    await page.waitForTimeout(500); // the colours move over a moment
    await look(theme);
  }
  await page.evaluate((t) => {
    if (t === null) delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = t;
  }, before);
}

for (const [width, height] of [[1440, 900], [375, 812]] as const) {
  test(`one order for every country at ${width} px: key figures, all the data open, Important news, the sources, the calendar line`, async ({ browser }) => {
    test.setTimeout(300_000);
    const phone = width < 640;
    const context = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone });
    const page = await context.newPage();
    await logIn(page);
    for (const role of ["owner", "viewer"] as const) {
      // the United States' sample series switched on, so that its two charts have a line to draw (afterEach: off)
      await fetch(`${FAKE_URL}/__fake/economy?late=0&us=1&quiet=1`, { method: "POST" });
      await fetch(`${FAKE_URL}/__fake/today?role=${role}`, { method: "POST" });
      for (const country of COUNTRIES) {
        const where = `${country.name}, ${role}, ${width} px`;
        await open(page, country.path);
        const main = page.getByRole("main");

        // the blocks, top to bottom: the key line, the data, the news, the sources, the calendar line
        // the owner's order of 2026-12-26: "then news, then sources" — the calendar line stands after the news, so that
        // the sources end the page (SPEC-0018 REQ-1801)
        const parts = await main.locator(':scope > [data-block="key"], :scope > [data-block="data"], :scope > div > [data-block="news"], :scope > footer, :scope > div > [data-block="calendar"]').evaluateAll((els) =>
          els.map((e) => ({ what: e.getAttribute("data-block") ?? e.tagName, top: e.getBoundingClientRect().top, shown: (e as HTMLElement).checkVisibility() })),
        );
        expect(parts.map((p) => p.what), `${where}: the blocks in order`).toEqual(["key", "data", "news", "calendar", "FOOTER"]);
        expect(parts.every((p) => p.shown), `${where}: each is on the page without opening anything — ${JSON.stringify(parts)}`).toBe(true);
        expect([...parts].sort((a, b) => a.top - b.top).map((p) => p.what), `${where}: and stand in that order on screen`).toEqual(parts.map((p) => p.what));
        await expect(main.getByRole("heading", { level: 2, name: "Important news", exact: true }), where).toBeVisible();

        // the key line: three or four figures, one row on a computer and at most two on a phone
        const figures = await main.locator('[data-block="key"]').locator('[data-testid="tile"], [data-testid="key-figure"]').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
        expect([3, 4], `${where}: figures in the key line — ${figures.length}`).toContain(figures.length);
        expect(new Set(figures).size, `${where}: rows of the key line — ${JSON.stringify(figures)}`).toBeLessThanOrEqual(phone ? 2 : 1);
        // Georgia: exactly policy rate, inflation, real GDP growth, unemployment (the owner's order of 2026-12-26) —
        // for the owner, and until part A3 for a viewer too, who keeps the policy rate's tile with its note
        if (country.name === "Georgia") expect(await keyLine(page), `${where}: the key line`).toEqual(country.key);
        // every figure of the line whole, in both themes (the dark tile has a box, so less room): no value or date cut
        await inBothThemes(page, async (theme) => {
          expect(await keyLineFaults(page), `${where}, ${theme}: the key line's figures are whole`).toEqual([]);
        });

        // every group and every chart is open, and each chart draws its line at its own width
        await expect(main.locator("details"), `${where}: nothing is folded`).toHaveCount(0);
        const data = main.locator('[data-block="data"]');
        for (const part of await data.locator("section[aria-label]").all()) await expect(part, `${where}: ${await part.getAttribute("aria-label")}`).toBeVisible();
        const drawn = data.locator('[data-slot="card-content"] [data-testid]');
        await expect(drawn, `${where}: charts on the page`).toHaveCount(2);
        for (const chart of await drawn.all()) await expect(chart.locator(".recharts-line path").first(), where).toBeAttached();
        const charts = await drawn.evaluateAll((els) =>
          els.map((e) => ({
            chart: e.getAttribute("data-testid"),
            width: Math.round(e.getBoundingClientRect().width),
            lines: [...e.querySelectorAll(".recharts-line path")].map((p) => Math.round(p.getBoundingClientRect().width)),
          })),
        );
        for (const c of charts) {
          expect(c.width, `${where}: ${c.chart} has its room — ${JSON.stringify(c)}`).toBeGreaterThan(250);
          expect(Math.max(...c.lines), `${where}: ${c.chart}'s line is drawn wide — ${JSON.stringify(c)}`).toBeGreaterThan(100);
        }

        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${where}: no sideways scroll`).toBeLessThanOrEqual(0);
        if (role === "owner") {
          await page.waitForTimeout(1500); // the charts' lines have finished drawing themselves
          await inBothThemes(page, (theme) => page.screenshot({ path: `${ORDER_SHOTS}/${country.path.split("/").pop()}-${width}-${theme}.png`, fullPage: true }).then(() => {}));
        }
      }
    }

    // the tallest state of a key-line tile: a late figure with its "stale" mark and its two changes (afterEach: off)
    await fetch(`${FAKE_URL}/__fake/economy?late=0&stalekey=1&quiet=1`, { method: "POST" });
    await fetch(`${FAKE_URL}/__fake/today?role=owner`, { method: "POST" });
    const georgia = COUNTRIES.find((c) => c.name === "Georgia")!;
    await open(page, georgia.path);
    // (that figure, the dollar's rate, stands in the exchange-rate card since the owner's order of 2026-12-26 — "exchange
    // rates in one card one third" — so the same checks read it there; the key line's own stale figure follows below)
    const RATES = 'main section[aria-label="Exchange rates"]';
    const lateRate = page.locator(`${RATES} [data-testid="tile"]`).filter({ hasText: "stale" });
    await expect(lateRate, `${width} px: the check itself — a figure of the exchange-rate card is stale`).toHaveCount(1);
    await expect(lateRate.locator("svg"), `${width} px: the stale figure keeps its 1-year line`).toBeVisible();
    const late = page.locator('main [data-block="key"] [data-testid="tile"]').filter({ hasText: "stale" });
    await inBothThemes(page, async (theme) => {
      expect(await keyLineFaults(page, RATES), `Georgia, a stale figure, ${width} px, ${theme}: the exchange-rate card's figures are whole`).toEqual([]);
      expect(await keyLineFaults(page), `Georgia, a stale figure, ${width} px, ${theme}: the key line's figures are whole`).toEqual([]);
      await page.screenshot({ path: `${ORDER_SHOTS}/georgia-${width}-${theme}-stale.png`, clip: { x: 0, y: 0, width, height } });
    });

    // the longest title of the key line beside the mark: it takes a second line, no letter is cut (D-132)
    await fetch(`${FAKE_URL}/__fake/economy?late=0&stalekey=long&quiet=1`, { method: "POST" });
    await fetch(`${FAKE_URL}/__fake/today?role=owner`, { method: "POST" });
    await open(page, georgia.path);
    await expect(late, `${width} px: the check itself — the long title is the stale one`).toHaveAttribute("title", "Georgia Real GDP, YoY");
    await inBothThemes(page, async (theme) => {
      expect(await keyLineFaults(page), `Georgia, a stale figure with a long title, ${width} px, ${theme}: the key line's figures are whole`).toEqual([]);
      await page.screenshot({ path: `${ORDER_SHOTS}/georgia-${width}-${theme}-stale-long.png`, clip: { x: 0, y: 0, width, height } });
    });
    await context.close();
  });
}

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
  for (const word of ["Important news", "No calendar yet", "No country news in the last 30 days"]) expect(body, `not an empty template: ${word}`).not.toContain(word);
  // the session is checked as on every page, and the header asks the reader's role once for its menu (SPEC-0018
  // REQ-1818); no table and no data function is asked for anything
  expect(Object.entries(counts.detail).filter(([shape]) => /^(core|markets|portfolio)\./.test(shape))).toEqual([["core.rpc/app_role", 1]]);
});

// ---- PLAN-0004 T4: the header's sections and the links into the Economy section (AC-1701, AC-1708), with the five
// sections of SPEC-0018 REQ-1815 (PLAN-0005 T4a) ----

// the owner's order of 2026-12-26 (design/OWNER-ORDER-2026-12-26.md): "Order: News, Markets, Economy, Regulatory, Portfolio"
const SECTION_NAMES = ["News", "Markets", "Economy", "Regulatory", "Portfolio"];
const HEADER_SHOTS = path.resolve(__dirname, "../.tmp/evening/hub");

/** The section links on screen: while an answer streams in, the reader's menu waits hidden beside the shared part. */
const sectionLinks = 'nav[aria-label="Sections"]:visible a';
const currentSection = (page: Page) => page.locator(`${sectionLinks}[aria-current="page"]`).evaluateAll((els) => els.map((e) => (e.textContent ?? "").trim()));

/** The sections as they are on screen — in the header, on a phone in the bar at the bottom (SPEC-0018 REQ-1816): every
 *  item's box, the room its row has, and how far the page scrolls sideways. */
const headerBoxes = (page: Page) =>
  page.evaluate(() => {
    const shown = [...document.querySelectorAll('nav[aria-label="Sections"]')].filter((n) => n.getClientRects().length > 0);
    const nav = shown[0].getBoundingClientRect();
    const home = document.querySelector('header a[href="/"][aria-label]')?.getBoundingClientRect();
    return {
      screen: document.documentElement.clientWidth,
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      row: { left: nav.left, right: nav.right },
      home: home ? { left: home.left, right: home.right, width: home.width } : null,
      items: shown.flatMap((n) => [...n.querySelectorAll("a")]).map((a) => {
        const r = a.getBoundingClientRect();
        return { name: (a.textContent ?? "").trim(), left: r.left, right: r.right, width: r.width, height: r.height };
      }),
    };
  });

for (const [width, height] of [[375, 812], [1440, 900]] as const) {
  test(`five sections: News, Markets, Economy, Regulatory, Portfolio at ${width} px, each whole, the right one current`, async ({ browser }) => {
    test.setTimeout(180_000);
    const phone = width < 640;
    const context = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone });
    const page = await context.newPage();
    await logIn(page);

    const whole = async (where: string) => {
      const h = await headerBoxes(page);
      expect(h.items.map((i) => i.name), `${where}: the sections on screen, in order — ${JSON.stringify(h)}`).toEqual(SECTION_NAMES);
      for (const i of h.items) {
        // wholly inside the screen, and inside its own row: an item pushed under the row's edge is cut off
        expect(i.left, `${where}: ${i.name} starts inside the screen — ${JSON.stringify(h)}`).toBeGreaterThanOrEqual(Math.max(0, h.row.left) - 0.5);
        expect(i.right, `${where}: ${i.name} ends inside the screen — ${JSON.stringify(h)}`).toBeLessThanOrEqual(Math.min(h.screen, h.row.right) + 0.5);
        if (phone) expect(i.height, `${where}: ${i.name} is a 44 px target`).toBeGreaterThanOrEqual(44);
      }
      // the logo keeps its link to Today, on screen at every width
      expect(h.home && h.home.width >= 44 && h.home.left >= 0 && h.home.right <= h.screen, `${where}: the logo's link to Today — ${JSON.stringify(h.home)}`).toBe(true);
      expect(h.sideways, `${where}: the page scrolls sideways by, px`).toBeLessThanOrEqual(0);
    };

    await open(page, "/");
    await expect(page.locator(sectionLinks)).toHaveCount(SECTION_NAMES.length);
    expect(await currentSection(page), "on /: no section is current").toEqual([]);
    await whole("/");

    await page.goto("/markets");
    await expect(page.locator(`${sectionLinks}[aria-current="page"]`), "on /markets").toHaveText("Markets");

    await open(page, "/economy/georgia");
    expect(await currentSection(page), "on /economy/georgia").toEqual(["Economy"]);
    await whole("/economy/georgia");
    // the section's own tabs: one per country, the open one marked
    const tabs = page.getByRole("navigation", { name: "Economy" }).getByRole("link");
    expect(await tabs.allInnerTexts()).toEqual(["Georgia", "United States", "Euro area", "United Kingdom", "Japan", "Emerging Markets"]); // the owner's order of 2026-12-26; SPEC-0024 REQ-2406
    await expect(tabs.filter({ hasText: "Georgia" })).toHaveAttribute("aria-current", "page");
    await expect(tabs.filter({ hasText: "United States" })).not.toHaveAttribute("aria-current", "page");
    if (phone) for (const box of await tabs.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(box, "a country tab is a 44 px target").toBeGreaterThanOrEqual(44);
    for (const scheme of ["light", "dark"] as const) {
      await page.evaluate((t) => {
        document.documentElement.dataset.theme = t;
      }, scheme);
      await page.waitForTimeout(500); // the colours move over a moment
      await page.screenshot({ path: `${HEADER_SHOTS}/header-${width}-${scheme}.png`, clip: { x: 0, y: 0, width, height: 150 } });
    }

    // a series page opened from a Georgia tile stays under Markets
    await page.locator('main [data-testid="tile"] a[href^="/series/"], main a[data-testid="tile"][href^="/series/"]').first().click();
    await page.waitForURL(/\/series\//);
    await expect(page.locator(`${sectionLinks}[aria-current="page"]`)).toHaveText("Markets");
    await whole("a series page");

    await page.goto("/portfolio");
    await expect(page.locator(`${sectionLinks}[aria-current="page"]`), "on /portfolio").toHaveText("Portfolio");
    await context.close();
  });
}

test("the links lead to Economy: Markets has three tabs, Overview, Digest and Weekly; the Overview's blocks, Today's quick links and the country tabs open the new pages", async ({ page }) => {
  test.setTimeout(120_000);
  await logIn(page);
  const landed = async (address: string, title: string) => {
    await page.waitForURL((u) => u.pathname === address);
    await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(`${sectionLinks}[aria-current="page"]`)).toHaveText("Economy");
  };

  await open(page, "/markets");
  expect(await page.getByRole("navigation", { name: "Markets" }).getByRole("link").allInnerTexts(), "the Markets tabs").toEqual(["Overview", "Digest", "Weekly"]);
  for (const [block, address, title] of [["us", "/economy/united-states", "US Economy"], ["georgia", "/economy/georgia", "Georgia"]] as const) {
    await open(page, "/markets");
    const link = page.locator(`[data-ov-block="${block}"] a[href^="/"]`).filter({ hasText: "Full page" });
    await expect(link).toHaveAttribute("href", address);
    await link.click();
    await landed(address, title);
  }

  // Today has no quick links any more (SPEC-0023 REQ-2301): the menu's own tab leads on
  await open(page, "/economy/georgia");
  await page.getByRole("navigation", { name: "Economy" }).getByRole("link", { name: "United States", exact: true }).click();
  await landed("/economy/united-states", "US Economy");

  // one click on the other country's tab
  await page.getByRole("navigation", { name: "Economy" }).getByRole("link", { name: "Georgia", exact: true }).click();
  await landed("/economy/georgia", "Georgia");
});

// ---- PLAN-0004 T5: the old addresses (AC-1702) ----

/** [old address, where it leads for good] */
const MOVED = [
  ["/markets/us-economy", "/economy/united-states"],
  ["/markets/georgia", "/economy/georgia"],
  ["/georgia", "/economy/georgia"],
] as const;

test("old addresses lead to the new pages in one step, with ?x=1 kept — signed in and signed out", async ({ page, playwright, baseURL }) => {
  test.setTimeout(120_000);
  await logIn(page);
  const signedOut = await playwright.request.newContext({ baseURL });
  const where = (location: string | undefined) => {
    const u = new URL(location ?? "missing://", baseURL);
    return u.pathname + u.search;
  };

  for (const [who, api] of [["signed in", page.context().request], ["signed out", signedOut]] as const) {
    for (const query of ["", "?x=1"]) {
      for (const [old, now] of MOVED) {
        // the first answer: moved for good, straight to the final address
        const first = await api.get(old + query, { maxRedirects: 0 });
        expect([301, 308], `${who} ${old}${query}: a permanent redirect, got ${first.status()}`).toContain(first.status());
        expect(where(first.headers().location), `${who} ${old}${query}`).toBe(now + query);
        // no second redirect to another address of the site: signed in, the new address answers with the page itself;
        // signed out, the old address still answered with its redirect above, and the new one asks for the login
        const second = await api.get(now + query, { maxRedirects: 0 });
        if (who === "signed in") expect(second.status(), `${who} ${now}${query}: the page itself`).toBe(200);
        else {
          expect([302, 307], `${who} ${now}${query}: to the login, got ${second.status()}`).toContain(second.status());
          expect(where(second.headers().location), `${who} ${now}${query}`).toBe("/login");
        }
      }
      // /economy: for now only, so that it can become a page of its own
      const economy = await api.get(`/economy${query}`, { maxRedirects: 0 });
      expect([302, 307], `${who} /economy${query}: a temporary redirect, got ${economy.status()}`).toContain(economy.status());
      expect(where(economy.headers().location), `${who} /economy${query}`).toBe(`/economy/georgia${query}`); // the first tab (SPEC-0018 REQ-1803)
    }
  }
  await signedOut.dispose();

  // an old bookmark in the browser arrives on the new page
  await page.goto("/markets/georgia?x=1");
  expect(where(page.url())).toBe("/economy/georgia?x=1");
  await expect(page.getByRole("heading", { level: 1, name: "Georgia", exact: true })).toBeVisible({ timeout: 30_000 });
  await page.goto("/markets/us-economy");
  expect(where(page.url())).toBe("/economy/united-states");
  await expect(page.getByRole("heading", { level: 1, name: "US Economy", exact: true })).toBeVisible({ timeout: 30_000 });
  // and the header's Economy button lands on the first country
  await page.goto("/markets");
  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Economy", exact: true }).click();
  await page.waitForURL((u) => u.pathname === "/economy/georgia");
  await expect(page.getByRole("heading", { level: 1, name: "Georgia", exact: true })).toBeVisible({ timeout: 30_000 });
});

// ---- PLAN-0004 T6: the same access as before the move (AC-1707) ----

test("who sees what: signed out → the login; no role → no access; a viewer gets nothing of a source that is not shareable, in either order of visits", async ({ page, browser, context }) => {
  test.setTimeout(300_000);
  const GEORGIA = "/economy/georgia";
  const post = (p: string) => fetch(`${FAKE_URL}${p}`, { method: "POST" });
  /** Who the database says the session is — without telling the site, so nothing kept between requests is thrown away
   *  by the switch (as in e2e/cache.spec.ts): a viewer's request meets whatever the owner's request left. */
  const be = (role: "owner" | "viewer" | "none") => post(`/__fake/today?role=${role}&quiet=1`);
  const flush = () => post("/__fake/reset"); // every kept entry stale

  // signed out: the login page, for every country and for the section's own address
  const visitor = await browser.newContext();
  const outside = await visitor.newPage();
  for (const address of [...COUNTRIES.map((c) => c.path), "/economy"]) {
    await outside.goto(address);
    expect(new URL(outside.url()).pathname, `signed out, ${address}`).toBe("/login");
    await expect(outside.getByLabel("Password")).toBeVisible();
    await expect(outside.getByTestId("tile"), "nothing of the page").toHaveCount(0);
  }
  await visitor.close();

  await logIn(page);
  const answer = async () => (await context.request.get(GEORGIA)).text(); // the answer as it left the server
  const nbg = (r: PageRecord) => r.figures.filter((f) => f.group === "National Bank of Georgia"); // its source is not shareable
  const headlines = (r: PageRecord) => r.lists.flatMap((l) => l.headlines.map((h) => h.title));

  /** The owner's page: the National Bank's figures and the Georgia headlines (no news source is shareable). */
  const asOwner = async (when: string) => {
    await be("owner");
    await open(page, GEORGIA);
    const r = await collect(page);
    // (the sample data holds no value for one of the three)
    expect(nbg(r).filter((f) => f.value !== null).length, `${when}: the owner reads the National Bank's figures`).toBeGreaterThanOrEqual(2);
    expect(headlines(r).length, `${when}: the owner reads the Georgia headlines`).toBeGreaterThan(0);
    return r;
  };
  /** A viewer's page and its raw answer hold no row of those sources. */
  const asViewer = async (when: string, ownerOnly: string[]) => {
    await be("viewer");
    await open(page, GEORGIA);
    const r = await collect(page);
    expect(nbg(r).length, `${when}: the three tiles are there`).toBe(3);
    for (const f of nbg(r)) {
      expect(f.value, `${when}: ${f.href} has no value for a viewer`).toBeNull();
      expect(f.text, `${when}: ${f.href}`).toContain("This data is not available to viewers yet");
    }
    expect(headlines(r), `${when}: no headline of a source that is not shareable`).toEqual([]);
    // what is shareable is still read: the statistics office's figures
    expect(r.figures.filter((f) => f.group === "Geostat" && f.value !== null).length, `${when}: Geostat's figures`).toBeGreaterThan(0);
    const html = await answer();
    expect(html, `${when}: the answer is the page`).toContain("National Bank of Georgia");
    for (const title of ownerOnly) expect(html, `${when}: a viewer's answer holds the owner's "${title}"`).not.toContain(title);
    return r;
  };

  // ---- order 1: owner first, then viewer ----
  await flush();
  const owner = await asOwner("owner first");
  // the owner's headlines, as they stand in an answer (those with no character that HTML writes differently)
  const ownerOnly = [...new Set(headlines(owner))].filter((t) => t.length > 12 && !/[&<>"']/.test(t));
  expect(ownerOnly.length, "headlines to look for").toBeGreaterThan(2);
  expect(await answer(), "the check itself: the owner's answer holds the owner's headline").toContain(ownerOnly[0]);
  const viewerAfterOwner = await asViewer("viewer after owner", ownerOnly);

  // ---- order 2: viewer first, then owner, then the viewer again ----
  await flush();
  const viewerFirst = await asViewer("viewer first", ownerOnly);
  expect(items(viewerFirst), "a viewer reads the same page in either order").toEqual(items(viewerAfterOwner));
  const ownerAfterViewer = await asOwner("owner after viewer");
  expect(items(ownerAfterViewer), "the owner gets the owner's rows after a viewer filled the viewer's").toEqual(items(owner));
  expect(items(await asViewer("viewer last", ownerOnly)), "the viewer again, with both roles' entries kept").toEqual(items(viewerAfterOwner));

  // ---- an account without a role: "no access", on every country, and nothing of the data ----
  await be("none");
  for (const country of COUNTRIES) {
    await page.goto(country.path);
    await expect(page.getByText("Your account does not have access yet. Please ask the site owner."), country.name).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("skeleton")).toHaveCount(0, { timeout: 30_000 });
    await expect(page.locator('main [data-testid="tile"], main [data-testid="key-figure"], main section[aria-label]'), `${country.name}: no figure, chart or list`).toHaveCount(0);
  }
  const html = await answer();
  expect(html).toContain("does not have access yet");
  for (const title of ownerOnly) expect(html, `no role: the answer holds the owner's "${title}"`).not.toContain(title);
});

// ---- SPEC-0018 step D, PLAN-0014 T7: the block "What is happening" (REQ-1810, REQ-1812 to REQ-1814; AC-1813) ----
// The owner's alone (PLAN-0014 §5 line 3). The fake's sample texts are made-up words (e2e/fake-supabase.ts
// SAMPLE_ANALYSES): Kazakhstan has two, every other country none.

const KAZAKHSTAN = "/economy/kazakhstan";
const ANALYSIS = 'main [data-block="analysis"]';
/** What a page or an answer holds of the block, in words a reader — or a search of the raw answer — would find. */
const OF_THE_BLOCK = [ANALYSIS_MARK, ANALYSIS_OLD_MARK, "What is happening", ANALYSIS_HEADLINE.title, ANALYSIS_HEADLINE.href, 'data-block="analysis"', "analysis-text", "analysis-written", "No analysis has been written", "by an AI model"];
/** The Generate control's state, answered in place of the site's route (which would ask GitHub); the presses it got. */
async function answerGenerate(page: Page, state: object) {
  const presses: unknown[] = [];
  await page.route("**/api/economy/analysis**", async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: state });
    presses.push(route.request().postDataJSON());
    return route.fulfill({ status: 202, json: { remaining: 8, nextAt: null, reason: "ok", phase: null } });
  });
  return presses;
}
const IDLE = { remaining: 9, nextAt: null, reason: "ok", phase: null };

test("who sees the analysis: the owner reads the newest text as plain text with its date and its headline; a viewer and an account without a role get no byte of it", async ({ page, context }) => {
  test.setTimeout(300_000);
  const post = (p: string) => fetch(`${FAKE_URL}${p}`, { method: "POST" });
  await post("/__fake/economy?emerging=1");
  await logIn(page);
  await answerGenerate(page, IDLE);
  const answer = async () => (await context.request.get(KAZAKHSTAN)).text(); // the answer as it left the server
  const readsOfTheText = async () => {
    await post("/__fake/counts");
    const html = await answer();
    const counts = (await (await fetch(`${FAKE_URL}/__fake/counts`)).json()) as { detail: Record<string, number> };
    return { html, reads: Object.entries(counts.detail).filter(([shape]) => shape.includes("country_analys")).reduce((n, [, calls]) => n + calls, 0) };
  };

  // ---- the owner ----
  await open(page, KAZAKHSTAN);
  const block = page.locator(ANALYSIS);
  await expect(block).toBeVisible();
  expect(await page.locator("main > *").evaluateAll((els) => els.findIndex((e) => e.getAttribute("data-block") === "analysis") < els.findIndex((e) => e.getAttribute("data-block") === "key")), "the block stands above the key figures").toBe(true);
  await expect(block.getByRole("heading", { level: 2, name: "What is happening", exact: true })).toBeVisible();
  const text = block.getByTestId("analysis-text");
  await expect(text).toContainText(ANALYSIS_MARK);
  await expect(text, "the newest text, not the older one").not.toContainText(ANALYSIS_OLD_MARK);
  // the stored text is text: its markup is read as characters, and nothing of it ran
  await expect(text).toContainText("<b>bold</b> <script>window.__analysis = 1</script>");
  expect(await text.locator("*").count(), "no element came out of the stored text").toBe(0);
  expect(await page.evaluate(() => (window as unknown as { __analysis?: number }).__analysis), "no script of the stored text ran").toBeUndefined();
  await expect(block.getByTestId("analysis-written")).toHaveText("Written Dec 26, 2026, 14:05 Tbilisi time by an AI model, from the figures on this page and the headlines below.");
  // links: only the stored headline with a whole https address
  const links = await block.locator("a").evaluateAll((els) => els.map((a) => [a.textContent, a.getAttribute("href")]));
  expect(links).toEqual([[ANALYSIS_HEADLINE.title, ANALYSIS_HEADLINE.href]]);
  await expect(block.getByTestId("analysis-headlines")).toContainText(ANALYSIS_HEADLINE.outlet);
  const html = await page.locator(ANALYSIS).innerHTML();
  for (const bad of [...ANALYSIS_BAD_LINKS, "Bad Wire"]) expect(html, `the block holds "${bad}"`).not.toContain(bad);
  // 44 px targets, and nothing passes the card's sides
  for (const target of await block.locator("a, button").all()) expect((await target.boundingBox())!.height, await target.textContent() ?? "").toBeGreaterThanOrEqual(44);
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(sideways, "no sideways scroll").toBeLessThanOrEqual(0);
  const axe = await new AxeBuilder({ page }).include(ANALYSIS).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id} — ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  const owners = await readsOfTheText();
  expect(owners.html, "the check itself: the owner's answer holds the text").toContain(ANALYSIS_MARK);
  expect(owners.reads, "one read of the text per page").toBe(1);

  // ---- a viewer: no block, no heading, no word, no date — on the page, in the raw answer, and not even asked for ----
  await post("/__fake/today?role=viewer");
  await open(page, KAZAKHSTAN);
  await expect(page.locator('main [data-block="key"]'), "the check itself: a viewer has the page").toBeVisible();
  await expect(page.locator(ANALYSIS)).toHaveCount(0);
  await expect(page.getByTestId("generate")).toHaveCount(0);
  const viewers = await readsOfTheText();
  expect(viewers.html, "the check itself: the answer is the page").toContain("Kazakhstan");
  for (const words of OF_THE_BLOCK) expect(viewers.html, `a viewer's answer holds "${words}"`).not.toContain(words);
  expect(viewers.reads, "a viewer's page does not ask for the text").toBe(0);
  await page.unroute("**/api/economy/analysis**");
  expect((await context.request.get("/api/economy/analysis?country=kz")).status(), "a viewer asks the Generate state").toBe(403);
  expect((await context.request.post("/api/economy/analysis", { data: { country: "kz" } })).status(), "a viewer presses Generate").toBe(403);

  // ---- an account without a role ----
  await post("/__fake/today?role=none");
  await page.goto(KAZAKHSTAN);
  await expect(page.locator(ANALYSIS)).toHaveCount(0);
  const nobodys = await readsOfTheText();
  for (const words of OF_THE_BLOCK) expect(nobodys.html, `the answer of an account without a role holds "${words}"`).not.toContain(words);
  expect(nobodys.reads, "nothing is asked for an account without a role").toBe(0);
  expect((await context.request.get("/api/economy/analysis?country=kz")).status(), "no role asks the Generate state").toBe(401);
  expect((await context.request.post("/api/economy/analysis", { data: { country: "kz" } })).status(), "no role presses Generate").toBe(401);
});

test("no text yet: one line and the button; opening the page starts nothing, one press starts one run", async ({ page }) => {
  test.setTimeout(180_000);
  await fetch(`${FAKE_URL}/__fake/economy?emerging=1`, { method: "POST" });
  await logIn(page);
  const presses = await answerGenerate(page, IDLE);
  await open(page, "/economy/uzbekistan");
  const block = page.locator(ANALYSIS);
  await expect(block.getByTestId("analysis-none")).toHaveText("No analysis has been written yet.");
  await expect(block.getByTestId("analysis-text")).toHaveCount(0);
  await expect(block.getByTestId("analysis-written")).toHaveCount(0);
  const button = block.getByRole("button", { name: "Generate" });
  await expect(button).toBeEnabled();
  await expect(block.getByTestId("generate-left")).toHaveText("9 of 10 left today");
  expect((await button.boundingBox())!.height, "a 44 px target").toBeGreaterThanOrEqual(44);
  // the card does not move when the control's state arrives: the control has its height before it
  const before = (await block.boundingBox())!.height;
  await page.reload();
  await expect(block.getByTestId("generate")).toBeVisible();
  expect(Math.abs((await block.boundingBox())!.height - before), "the card's height, with and without the state").toBeLessThanOrEqual(1);
  await expect(button).toBeEnabled();
  expect(presses, "opening the page — twice — started nothing").toEqual([]);
  await button.click();
  await expect(block.getByTestId("generate-steps")).toBeVisible();
  expect(presses, "one press, one run, in the country's name").toEqual([{ country: "uz" }]);
});

test("Generate says why: where no analysis can be written the button is off and the reason is read", async ({ page }) => {
  test.setTimeout(120_000);
  await logIn(page);
  const WHY = "None of this page's figures may be given to the AI writer, so no analysis is written.";
  const presses = await answerGenerate(page, { refusal: WHY });
  await open(page, "/economy/united-states");
  const block = page.locator(ANALYSIS);
  await expect(block.getByTestId("generate-why")).toHaveText(WHY);
  await expect(block.getByRole("button", { name: "Generate" })).toBeDisabled();
  await page.unroute("**/api/economy/analysis**");
  // and the limits: none left today, with the next allowed time
  await answerGenerate(page, { remaining: 0, nextAt: "2026-12-27T20:00:00Z", reason: "limit", phase: null });
  await open(page, "/economy/georgia");
  await expect(block.getByTestId("generate-left")).toHaveText("none of 10 left today · next at 00:00");
  await expect(block.getByRole("button", { name: "Generate" })).toBeDisabled();
  const axe = await new AxeBuilder({ page }).include(ANALYSIS).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id} — ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  expect(presses).toEqual([]);
});

// ---- SPEC-0018 step B2, PLAN-0012 T5: the policy rate read from the central banks' own pages (REQ-1820, REQ-1806;
// AC-1825) ----
// The fake's data (e2e/fake-supabase.ts POLICY_RATES, made-up numbers): Kazakhstan's page was last read 1 day ago,
// Armenia's 4 days ago; Uzbekistan's one row is two years old. All five sources are the owner's alone.

/** Pictures of the Kazakhstan page for the eye (PLAN-0012 T6), written by the check below as it goes. */
const POLICY_SHOTS = path.resolve(__dirname, "../.tmp/em-policy-rate");
const dayText = (iso: string) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

test("the policy rate, its date and its stale mark: the owner's fourth figure on the country page and its series page; a viewer's answers hold nothing of it", async ({ page, context }) => {
  test.setTimeout(480_000);
  const post = (p: string) => fetch(`${FAKE_URL}${p}`, { method: "POST" });
  await post("/__fake/economy?emerging=1&policy=1");
  await logIn(page);
  await answerGenerate(page, IDLE);
  const rate = (country: string) => POLICY_RATES.find((p) => p.country === country)!;
  const [kz, uz, am] = [rate("Kazakhstan"), rate("Uzbekistan"), rate("Armenia")];
  const tileOf = (id: string) => page.locator(`main [data-block="key"] [data-testid="tile"][href="/series/${id}"]`);
  const raw = async (address: string) => (await context.request.get(address)).text(); // the answer as it left the server
  /** One plain request for the page, every kept entry stale: its answer and what it asked the database. */
  const cold = async (address: string) => {
    await post("/__fake/reset");
    await post("/__fake/counts");
    const html = await raw(address);
    const counts = (await (await fetch(`${FAKE_URL}/__fake/counts`)).json()) as { detail: Record<string, number> };
    return { html, asked: JSON.stringify(counts.detail), lastSuccess: Object.entries(counts.detail).filter(([shape]) => shape.includes("last_success")).reduce((n, [, calls]) => n + calls, 0) };
  };

  // ---- the owner, Kazakhstan: four figures, the rate with the day it was last read, not stale ----
  await open(page, KAZAKHSTAN);
  const keyTiles = page.locator('main [data-block="key"] [data-testid="tile"]');
  await expect(keyTiles).toHaveCount(4);
  expect(await keyTiles.last().getAttribute("href"), "the policy rate is the fourth").toBe(`/series/${kz.id}`);
  await expect(tileOf(kz.id).getByTestId("tile-title")).toHaveText("Kazakhstan Policy rate");
  await expect(tileOf(kz.id).getByTestId("tile-value")).toHaveText("15.75%");
  // its newest row is 60 days old and the registry's rule is 3 business days: the date is the read's, and so is the rule
  await expect(tileOf(kz.id).getByTestId("tile-date")).toHaveText(`read ${dayText(policyDay(kz.readDaysAgo))}`);
  await expect(tileOf(kz.id), "read a day ago").not.toContainText("stale");
  expect(await keyLineFaults(page), "nothing of the four figures is cut").toEqual([]);
  await expect(page.getByRole("region", { name: "Policy rate, history" }).getByTestId("policy-history")).toBeVisible();
  await expect(page.locator('main footer [data-testid="sources"]')).toContainText(`${kz.credit}.`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "no sideways scroll").toBeLessThanOrEqual(0);

  // the pictures: 1440 and 375 px, light and dark
  for (const [width, height] of [[1440, 900], [375, 812]] as const) {
    await page.setViewportSize({ width, height });
    await open(page, KAZAKHSTAN);
    await expect(keyTiles).toHaveCount(4);
    expect(await keyLineFaults(page), `${width} px: nothing of the four figures is cut`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width} px: no sideways scroll`).toBeLessThanOrEqual(0);
    await inBothThemes(page, async (theme) => {
      await page.screenshot({ path: path.join(POLICY_SHOTS, `kazakhstan-${width}-${theme}.png`), fullPage: true });
    });
  }
  await page.setViewportSize({ width: 1280, height: 720 });

  // ---- Armenia: last read 4 days ago — the last value and date, with the "stale" badge ----
  await open(page, "/economy/armenia");
  await expect(tileOf(am.id).getByTestId("tile-value")).toHaveText("7.25%");
  await expect(tileOf(am.id).getByTestId("tile-date")).toHaveText(`read ${dayText(policyDay(am.readDaysAgo))}`);
  await expect(tileOf(am.id).getByText("stale", { exact: true })).toBeVisible();

  // ---- Uzbekistan: its page gives the day the rate is in force from; a row two years old is still shown ----
  await open(page, "/economy/uzbekistan");
  await expect(tileOf(uz.id).getByTestId("tile-value")).toHaveText("14.00%");
  await expect(tileOf(uz.id).getByTestId("tile-date")).toHaveText(`in force from ${dayText(policyDay(uz.rows[0][0]))}`);
  await expect(tileOf(uz.id)).not.toContainText("stale");

  // ---- the series pages, where the tiles lead: the same rule ----
  await page.goto(`/series/${kz.id}`);
  await expect(page.getByRole("main")).toContainText(kz.credit, { timeout: 30_000 });
  await expect(page.getByRole("main")).toContainText("15.75");
  await expect(page.getByRole("main"), "a 60-day-old row read yesterday is not stale").not.toContainText("stale");
  await page.goto(`/series/${am.id}`);
  await expect(page.getByRole("main")).toContainText(`stale — last accepted read ${dayText(policyDay(am.readDaysAgo))}`, { timeout: 30_000 });

  // ---- the owner's answer, cold: the check itself, and one read of the last accepted read ----
  const owners = await cold(KAZAKHSTAN);
  for (const words of [kz.id, kz.credit, "15.75%", "Policy rate"]) expect(owners.html, `the check itself: the owner's answer holds "${words}"`).toContain(words);
  expect(owners.lastSuccess, "the owner's page reads the last accepted read once").toBe(1);

  // ---- a viewer: three figures; the raw answers of the country page and of the series page hold no policy value,
  // id, credit line or word of it, and the country page asks the database for none of it ----
  const NOTHING_OF_IT = [...POLICY_RATES.flatMap((p) => [p.id, p.source, p.credit]), "POLICYRATE", "Policy rate", "policy-history", "base rate page", "policy rate page", "refinancing rate page", "last accepted read", `read ${dayText(policyDay(kz.readDaysAgo))}`];
  await post("/__fake/today?role=viewer");
  await open(page, KAZAKHSTAN);
  await expect(keyTiles, "a viewer's Kazakhstan has three figures").toHaveCount(3);
  await expect(tileOf(kz.id)).toHaveCount(0);
  const viewers = await cold(KAZAKHSTAN);
  expect(viewers.html, "the check itself: the answer is the page").toContain("Kazakhstan key figures");
  for (const words of NOTHING_OF_IT) expect(viewers.html, `a viewer's answer for the country page holds "${words}"`).not.toContain(words);
  expect(viewers.html, "a viewer's answer for the country page holds the rate").not.toMatch(/\b15\.75\b/);
  expect(viewers.lastSuccess, "a viewer's page does not ask for the last accepted read").toBe(0);
  // The fake counts what was asked by its shape, not by its ids (review C1): the page's read of the registry names six
  // series for a viewer — inflation, growth, unemployment, the two forecasts, the exchange rate — and a seventh, the
  // policy rate, for the owner alone.
  expect(owners.asked, "the check itself: the owner's read names seven series").toContain("core.series [id.in×7]");
  expect(viewers.asked, "a viewer's read names the six series of before").toContain("core.series [id.in×6]");
  expect(viewers.asked, "a viewer's read does not name a seventh series").not.toContain("in×7");
  // the series page: the registry's name and the plain sentence — no value, no date of it, no credit line
  const series = await cold(`/series/${kz.id}`);
  expect(series.html, "the check itself: the answer is the page").toContain("This data is not available to viewers yet");
  for (const words of [...POLICY_RATES.flatMap((p) => [p.credit]), "base rate page", "last accepted read", "Retrieved", `read ${dayText(policyDay(kz.readDaysAgo))}`]) expect(series.html, `a viewer's answer for the series page holds "${words}"`).not.toContain(words);
  for (const value of [/\b15\.75\b/, /\b16\.5\b/, /\b14\.25\b/]) expect(series.html, `a viewer's answer for the series page holds ${value}`).not.toMatch(value);
  expect(series.lastSuccess, "a viewer's series page does not ask for the last accepted read").toBe(0);
  // a country whose page a viewer does not have: "not found", and nothing of the rate
  const armenia = await raw("/economy/armenia");
  expect(armenia, "a viewer has no page of Armenia").not.toContain("Armenia key figures");
  for (const words of NOTHING_OF_IT) expect(armenia, `a viewer's answer for Armenia holds "${words}"`).not.toContain(words);
  expect(armenia, "a viewer's answer for Armenia holds the rate").not.toMatch(/\b7\.25\b/);
});
