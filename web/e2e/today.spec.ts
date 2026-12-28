// SPEC-0023 — the home page "Today" at /, in the layout of the owner's order of 2026-12-26: the date as the title with
// the three cities' times, the main story with the lari beside it, "Magnificent 7" with the chart "How the
// markets compare" beside them, new from regulators, then "From the digest", policy rates and inflation and the newsletter;
// the portfolio block, the five market tiles, the quick links and the tick "Show on Today" are gone. Every figure is
// compared with the page it links to or with the sample data; a viewer's answer holds nothing of the owner's.
// The fake Supabase is switched for the length of one test through POST /__fake/today and put back afterwards.
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { marketWord } from "../lib/market-hours";
import { FAKE_URL, SELL_PORTFOLIO, SELL_PORTFOLIO_NAME, STORY_PICTURE, TEST_EMAIL, TEST_PASSWORD, UNSAFE_TITLE } from "./fake-supabase";

type Switches = {
  role?: "owner" | "viewer" | "none"; digest?: "sample" | "none" | "today"; radar?: 0 | 1; flag?: string;
  story?: "plain" | "picture" | "host" | "nocause" | "unsafe" | "logo"; storyread?: "ok" | "slow" | "fail"; seven?: "all" | "gaps" | "none"; lari?: "default" | "full" | "stale"; nofund?: 0 | 1; latefund?: 0 | 1;
  watch?: "lists" | "none"; rates?: "none" | "pce" | "cpi" | "all"; quiet?: 1;
};
const fake = (s: Switches) => fetch(`${FAKE_URL}/__fake/today?${new URLSearchParams(Object.entries(s).map(([k, v]) => [k, String(v)]))}`, { method: "POST" });
/** News items with pictures and a wire's logo (D-739); off for every other test. */
const pictures = (on: 0 | 1) => fetch(`${FAKE_URL}/__fake/news?pictures=${on}`, { method: "POST" });
const DEMO = "00000000-0000-4000-8000-0000000000d1";
/** Our own photo of a topic, the large file of the site (D-739). */
const TOPIC_PHOTO = /^\/news\/large\/[a-z-]+-[1-6]\.webp$/;
/** A day with something in every block. */
const FULL: Switches = { digest: "today", radar: 1, story: "picture", lari: "full", rates: "pce" };
/** The owner's order of 2026-12-26: row 1 the main story and the lari, row 2 Magnificent 7 (since the order of 2026-12-28, in the movers' place) and the chart, row 3 new from
 *  regulators, then the blocks of the second pull request (the newsletter card, when there is an issue, comes last). */
const BLOCKS = ["story", "lari", "seven", "compare", "radar", "points", "rates"];
const GONE = ["movers", "portfolio", "markets", "links", "digest", "day-change"];

test.beforeEach(async ({ page }) => {
  // the pictures come from outside hosts through the image route: a grey one stands in, nothing leaves the machine
  await page.route(/\/_next\/image/, (route) =>
    route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="384" height="216"><rect width="384" height="216" fill="#8a8f98"/></svg>' }),
  );
});
test.afterEach(async () => {
  await pictures(0);
  await fake({ role: "owner", digest: "sample", radar: 0, flag: "none", story: "plain", storyread: "ok", seven: "all", lari: "default", nofund: 0, latefund: 0, watch: "lists", rates: "none" });
});

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

const squeeze = (s: string) => s.replace(/\s+/g, " ").trim();
const texts = async (l: Locator) => (await l.allInnerTexts()).map(squeeze);
const inZone = (timeZone: string, when: Date | string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(when));

/** The calendar day in Tbilisi, written by the test itself (not by the code under test). */
const tbilisiDay = (when: Date | string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tbilisi", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(when));

async function openToday(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Today", exact: true })).toBeVisible();
  // the footer is the page's last part: once it is there and no skeleton is left, every block has answered
  await expect(page.getByTestId("today-footer")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("skeleton")).toHaveCount(0, { timeout: 20_000 });
}
/** The blocks on the page, top to bottom, by their test ids. */
const order = (page: Page) =>
  page.locator('main section[data-testid^="today-"]').evaluateAll((els) => els.map((e) => (e.getAttribute("data-testid") ?? "").replace("today-", "")));

test("login lands on Today, and / answers with the page itself — no redirect to Markets", async ({ page }) => {
  await logIn(page);
  expect(new URL(page.url()).pathname).toBe("/");
  await expect(page.getByRole("heading", { level: 1, name: "Today", exact: true })).toBeVisible();
  const answer = await page.context().request.get("/", { maxRedirects: 0 });
  expect(answer.status()).toBe(200);
  expect(await answer.text()).toContain(">Today</h1>");
  // the date under the title is today's in Tbilisi, and the three cities show that same moment's time
  const stamp = (await page.getByTestId("today-date").locator("time").getAttribute("datetime"))!;
  expect(tbilisiDay(stamp)).toBe(tbilisiDay(new Date()));
  const cities = await texts(page.locator('[data-testid="today-times"] > li'));
  expect(cities).toHaveLength(3);
  for (const [i, [name, zone]] of ([["Tbilisi", "Asia/Tbilisi"], ["London", "Europe/London"], ["New York", "America/New_York"]] as const).entries()) {
    // the word is the calendar's for that very moment (its own cases: tests/market-hours.test.ts), and it is there
    const word = marketWord(name, new Date(stamp));
    if (name !== "Tbilisi") expect(word, `${name}: the calendar covers today`).toMatch(/^(open|closed)$/);
    expect(cities[i]).toBe([name, inZone(zone, stamp), ...(word ? [word] : [])].join(" "));
  }
  expect(cities[0], "no word for Tbilisi: no trading calendar is known").not.toMatch(/open|closed/);
  // the mark in the header leads back here from any page
  await page.goto("/regulatory/radar");
  await page.locator("body > header a[href='/']").click(); // the mark, the header's one link to "/" (SPEC-0018 REQ-1815)
  await page.waitForURL((u) => u.pathname === "/");
  // signed out, / asks for the login like every other page
  await page.context().clearCookies();
  const anonymous = await page.context().request.get("/", { maxRedirects: 0 });
  expect(anonymous.status()).toBe(307);
  expect(anonymous.headers()["location"]).toMatch(/\/login$/);
});

test("the owner sees the blocks in the owner's order, and nothing of the old page", async ({ page }) => {
  await fake({ ...FULL, flag: DEMO }); // a portfolio still flagged in the database shows nowhere
  await logIn(page);
  await openToday(page);
  expect(await order(page)).toEqual(BLOCKS);
  for (const id of GONE) await expect(page.getByTestId(`today-${id}`), id).toHaveCount(0);
  const html = await (await page.context().request.get("/")).text();
  for (const word of ["Demo portfolio", SELL_PORTFOLIO_NAME, "Day change", "Quick links", "key-figure"]) expect(html, word).not.toContain(word);
  for (const [id, href] of [["story", "/markets/digest"], ["points", "/markets/digest"], ["compare", "/markets"], ["rates", "/economy/georgia"], ["radar", "/regulatory/radar"]]) {
    await expect(page.getByTestId(`today-${id}-link`), id).toHaveAttribute("href", href);
  }
  // review C1: the US lines come from a FRED source, so the page carries FRED's notice, the acceptance sentence and
  // the link to its Terms of Use (docs/domain/fred.md), in the page's last part
  const footer = page.getByTestId("today-footer");
  await expect(page.locator('[data-chart-of="us"]')).toBeVisible();
  await expect(footer).toContainText("This product uses the FRED® API but is not endorsed or certified by the Federal Reserve Bank of St. Louis.");
  await expect(footer).toContainText("By using this site you accept the FRED Terms of Use.");
  await expect(footer.getByRole("link", { name: "FRED Terms of Use" })).toHaveAttribute("href", "https://fred.stlouisfed.org/docs/api/terms_of_use.html");
  // review C2: the story has its picture, so the headlines' source is named; the seven's prices name theirs
  await expect(page.getByTestId("today-sources")).toContainText("Sample: Yahoo Finance");
  await expect(page.getByTestId("today-sources")).toContainText("Headlines: Finnhub (finnhub.io); each headline belongs to its publisher");
});

test("the line of sources names Finnhub and FRED only for what is on the page", async ({ page }) => {
  // no story picture, no US series: neither credit
  await fake({ digest: "today", radar: 1, story: "plain", rates: "none" });
  await logIn(page);
  await openToday(page);
  const footer = page.getByTestId("today-footer");
  await expect(page.getByTestId("today-story-picture").getByTestId("topic-photo")).toBeVisible(); // our own photo (D-739) is no headline
  await expect(page.locator('[data-chart-of="us"]')).toHaveCount(0);
  await expect(footer).toContainText("Sample: National Bank of Georgia"); // the check itself: the line is there
  await expect(footer).not.toContainText("Finnhub");
  await expect(footer).not.toContainText("FRED");
  // the story's picture alone brings the headlines' credit
  await fake({ story: "picture" });
  await openToday(page);
  await expect(page.getByTestId("today-story-credit")).toBeVisible();
  await expect(footer).toContainText("Headlines: Finnhub");
  await expect(footer).not.toContainText("FRED");
  // the shared FRED source's series (the effective rate, the CPI) bring FRED's notice
  await fake({ rates: "cpi" });
  await openToday(page);
  await expect(page.locator('[data-chart-of="us"]')).toBeVisible();
  await expect(page.getByTestId("today-fred")).toContainText("This product uses the FRED® API");
});

// ---------------------------------------------------------------- block 2, the lari cards

test("the lari cards: today's official rate, the change in words, the source, and no up or down colour in either theme", async ({ page }) => {
  await fake({ ...FULL });
  await logIn(page);
  await openToday(page);
  const cards = page.getByTestId("lari-card");
  await expect(cards).toHaveCount(3);
  expect(await cards.locator("h3").allInnerTexts()).toEqual(["US dollar", "Euro", "Pound"]);
  for (const [i, id] of ["NBGGELUSD", "NBGGELEUR", "NBGGELGBP"].entries()) {
    const card = cards.nth(i);
    await expect(card.getByRole("link")).toHaveAttribute("href", `/series/${id}`);
    // the rate, and the date it applies from, never the one that applies from the day after tomorrow (9.9999)
    await expect(card.getByTestId("lari-rate")).toHaveText(/^\d\.\d{4}$/);
    await expect(card).not.toContainText("9.9999");
    expect((await card.locator("time").getAttribute("datetime"))! <= tbilisiDay(new Date())).toBe(true);
    await expect(card.getByTestId("lari-change")).toHaveText(/^(Lari (stronger|weaker) by \d\.\d{4} \(\d+\.\d{2}%\)|Unchanged)$/);
    await expect(card.getByText("stale")).toHaveCount(0);
  }
  // the source's name stands once, in the page's line of sources (the order: "sources go in one small line at the end")
  await expect(page.getByTestId("today-footer")).toContainText("Sample: National Bank of Georgia");
  await expect(page.getByTestId("today-lari")).not.toContainText("National Bank of Georgia");
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await openToday(page);
    const coloured = await page.getByTestId("today-lari").evaluate((block) => {
      // the browser itself turns each token into the colour it draws
      const probe = document.createElement("i");
      block.append(probe);
      const signs = ["--up", "--down", "--down-text", "--up-fill", "--down-fill"].map((v) => ((probe.style.color = `var(${v})`), getComputedStyle(probe).color));
      probe.remove();
      const all = [...block.querySelectorAll("*")];
      return {
        seen: all.length,
        lines: block.querySelectorAll("svg path").length,
        hits: all.flatMap((e) => { const s = getComputedStyle(e); return [s.color, s.backgroundColor, s.fill, s.stroke].filter((c) => signs.includes(c)).map((c) => `${e.tagName} ${c}`); }),
      };
    });
    expect(coloured.lines, "a line of the past year on each card").toBe(3);
    expect(coloured.seen).toBeGreaterThan(20);
    expect(coloured.hits, scheme).toEqual([]);
  }
});

test("the lari cards equal the rate's own page; a stale rate is marked; a currency without rows has no card", async ({ page }) => {
  await logIn(page);
  await openToday(page); // the samples: no euro rate is stored
  const cards = page.getByTestId("lari-card");
  expect(await cards.locator("h3").allInnerTexts()).toEqual(["US dollar", "Pound"]);
  const rate = squeeze(await cards.first().getByTestId("lari-rate").innerText());
  await page.goto("/series/NBGGELUSD");
  await expect(page.getByText(rate).first()).toBeVisible({ timeout: 20_000 });
  await fake({ lari: "stale" });
  await openToday(page);
  await expect(cards.first().getByText("stale", { exact: true })).toBeVisible();
  await expect(cards.nth(1).getByText("stale", { exact: true })).toHaveCount(0);
});

// ---------------------------------------------------------------- block 3, the main story

test("the main story: the digest's headline, two sentences, the cited item's picture with its title and publisher", async ({ page }) => {
  await fake({ ...FULL });
  await logIn(page);
  await openToday(page);
  const story = page.getByTestId("today-story");
  await expect(page.getByTestId("today-story-stale")).toHaveCount(0); // written today
  const headline = squeeze(await page.getByTestId("today-story-headline").innerText());
  expect(headline).toContain("written today");
  await expect(page.getByTestId("today-story-text")).toHaveText(
    "Sample text: gold at its 1-year high while stocks also rose is not a classic flight to safety. Breadth of 7 of 13 up says the rally is narrow.",
  );
  // the Market read's item (headline 12), not the section's (headline 4)
  const picture = page.getByTestId("today-story-picture").locator("img");
  expect(decodeURIComponent((await picture.getAttribute("src"))!)).toContain(`/_next/image?url=${STORY_PICTURE}`);
  const credit = page.getByTestId("today-story-credit");
  await expect(credit).toContainText("Small caps lag as bond market volatility returns");
  await expect(credit).toContainText("Sample Daily");
  await expect(credit.locator("a")).toHaveAttribute("href", "https://example.test/news/12");
  await expect(credit.locator("a")).toHaveAttribute("target", "_blank");
  await expect(credit.locator("a")).toHaveAttribute("rel", "noopener noreferrer");
  // the same digest on its own page
  await story.getByRole("link", { name: "Full digest" }).click();
  await page.waitForURL((u) => u.pathname === "/markets/digest");
  await expect(page.locator('[data-testid="digest-full"] h2').first()).toHaveText(headline);
});

// review C3: the headline and the text do not wait for the read only the picture needs
test("the main story's headline and text are on the page while the picture's read is still under way, and nothing moves when it arrives", async ({ page }) => {
  test.setTimeout(120_000);
  // first the read fails, so the site keeps no answer for the cited item (a failed read is not kept, and the site may
  // serve a kept one once more while it reads afresh); then it turns slow without the site being told (`quiet`), so
  // the read of the page below is a real one that takes eight seconds
  await fake({ ...FULL, storyread: "fail" });
  await logIn(page);
  await expect(async () => {
    await openToday(page);
    await expect(page.getByTestId("today-story-picture").getByTestId("topic-photo")).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 40_000 });
  await fake({ storyread: "slow", quiet: 1 });
  await page.goto("/", { waitUntil: "commit" }); // not the whole answer: its last part comes only with the picture
  const headline = page.getByTestId("today-story-headline");
  const waiting = page.getByTestId("today-story-picture-waiting");
  await expect(headline).toBeVisible({ timeout: 6_000 }); // the picture's read takes eight seconds
  await expect(page.getByTestId("today-story-text")).toBeVisible();
  await expect(waiting, "a box stands where the picture will").toBeVisible();
  await expect(page.getByTestId("today-story-picture")).toHaveCount(0);
  const before = { headline: await headline.boundingBox(), box: await waiting.locator("> :first-child").boundingBox() };
  const picture = page.getByTestId("today-story-picture");
  await expect(picture).toBeVisible({ timeout: 20_000 });
  await expect(waiting).toHaveCount(0);
  const after = { headline: await headline.boundingBox(), box: await picture.locator("> :first-child").boundingBox() };
  for (const part of ["headline", "box"] as const) {
    for (const side of ["x", "y", "width", "height"] as const) expect(Math.abs(after[part]![side] - before[part]![side]), `${part} ${side}: ${before[part]![side]} then ${after[part]![side]}`).toBeLessThanOrEqual(1);
  }
});

test("when the picture's read fails the main story stands with its headline and text, and a photo for its topic", async ({ page }) => {
  await fake({ ...FULL, storyread: "fail" });
  await logIn(page);
  await openToday(page);
  await expect(page.getByTestId("today-story-headline")).toContainText("written today");
  await expect(page.getByTestId("today-story-text")).toBeVisible();
  await expect(page.getByTestId("today-story").locator("[data-testid=today-story-picture-waiting], [data-testid=today-story-credit]")).toHaveCount(0);
  await expect(page.getByTestId("today-story").locator("img")).toHaveAttribute("src", TOPIC_PHOTO);
  const html = await (await page.context().request.get("/")).text();
  expect(html).toContain('data-testid="today-story-headline"');
});

for (const [story, why] of [["nocause", "no cited item"], ["plain", "an item without a stored picture"], ["host", "a picture on a host that is not allowed"], ["logo", "a logo that three stories of its publisher carry"]] as const) {
  test(`the main story with ${why}: one of our own photos for its topic, large, hidden from a screen reader, and no item named under it`, async ({ page }) => {
    const asked: string[] = [];
    page.on("request", (r) => void (/pictures\.example|yimg|finnhub/.test(decodeURIComponent(r.url())) && asked.push(r.url())));
    if (story === "logo") await pictures(1); // the other stories that carry it
    await fake({ ...FULL, story });
    await logIn(page);
    await openToday(page);
    await expect(page.getByTestId("today-story-headline")).toBeVisible();
    await expect(page.getByTestId("today-story-credit")).toHaveCount(0);
    const img = page.getByTestId("today-story").locator("img");
    await expect(img).toHaveCount(1);
    await expect(img).toHaveAttribute("src", TOPIC_PHOTO);
    await expect(img).toHaveAttribute("alt", "");
    await expect(page.getByTestId("today-story-picture").locator("> [aria-hidden=true] img")).toHaveCount(1);
    await expect.poll(() => img.evaluate((i) => (i as HTMLImageElement).naturalWidth), "it loads, and is the large one").toBe(960);
    expect(asked).toEqual([]);
  });
}

test("text from other sites stays text: markup is shown as written, a link that is not https is no link", async ({ page }) => {
  let dialogs = 0;
  page.on("dialog", (d) => ((dialogs += 1), void d.dismiss()));
  await fake({ ...FULL, story: "unsafe" });
  const issue = { title: `${UNSAFE_TITLE} review`, period_start: "2026-11-01", period_end: "2026-11-30", body: { counts: { read: 0, not_read: 0 } } };
  await fetch(`${FAKE_URL}/__fake/issues`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(issue) });
  await logIn(page);
  await openToday(page);
  await fetch(`${FAKE_URL}/__fake/reset?quiet=1`, { method: "POST" }); // the page is read: the issue goes again
  const newsletter = page.getByTestId("today-newsletter");
  await expect(newsletter.getByRole("link", { name: `${UNSAFE_TITLE} review` })).toHaveCount(1);
  await expect(newsletter.locator("b, img")).toHaveCount(0);
  // the Radar's two newest have a plain http and a javascript: address: titles only; the third is whole https, a link
  const radar = page.locator('[data-testid="today-radar"] ul > li');
  await expect(radar).toHaveCount(3);
  for (const i of [0, 1]) {
    await expect(radar.nth(i)).toContainText(UNSAFE_TITLE);
    await expect(radar.nth(i).locator("a, b, img[src=x]")).toHaveCount(0);
  }
  await expect(radar.nth(2).getByRole("link")).toHaveAttribute("href", /^https:\/\//);
  const credit = page.getByTestId("today-story-credit");
  await expect(credit).toContainText(UNSAFE_TITLE);
  await expect(credit.locator("a, b, img")).toHaveCount(0);
  expect(await page.locator('main a[href^="javascript"]').count()).toBe(0);
  expect(dialogs).toBe(0);
});

test("with no digest today the block says so: the latest one with its date, or none at all", async ({ page }) => {
  await logIn(page);
  // the samples: the newest digest was written in November
  await openToday(page);
  await expect(page.getByTestId("today-story-stale")).toContainText("No digest yet today");
  await expect(page.getByTestId("today-story-headline")).toHaveText("Sample digest: stocks edge up while yields ease before payrolls");
  await expect(page.locator('[data-testid="today-story"] [data-testid="digest-dates"]')).toContainText("written Nov 30");
  // the four points are the same digest's, and say so too
  await expect(page.getByTestId("today-points-stale")).toContainText("No digest yet today");
  await expect(page.locator('[data-testid="today-points"] [data-testid="digest-dates"]')).toContainText("written Nov 30");
  // and nothing was published on the Radar today or yesterday: its three newest items stand there whatever their day
  await expect(page.locator('[data-testid="today-radar"] ul > li')).toHaveCount(3);
  await expect(page.locator('[data-testid="today-radar"] time').first()).toHaveAttribute("datetime", /^2026-11-/);

  await fake({ digest: "none" });
  await openToday(page);
  await expect(page.getByTestId("today-story")).toContainText("No digest yet today.");
  await expect(page.getByTestId("today-story-headline")).toHaveCount(0);
  await expect(page.getByTestId("today-story-link")).toHaveAttribute("href", "/markets/digest");
  // the other blocks are not held back by it
  expect(await order(page)).toEqual(BLOCKS.filter((b) => b !== "points"));
});

// ---------------------------------------------------------------- block 6, from the digest

test("from the digest: its four short points in its own words and order, the cited headline's tone, and Watch next", async ({ page }) => {
  await fake({ ...FULL });
  await logIn(page);
  await openToday(page);
  const points = page.getByTestId("digest-point");
  await expect(page.getByTestId("today-points-stale")).toHaveCount(0); // written today
  expect(await points.locator("h3").allInnerTexts()).toEqual(["Equities", "Rates & FX", "Commodities", "Macro"]);
  const words = await texts(points.locator("p"));
  // a tone only where the point cites a stored headline the digest judged: headline 4, under Commodities
  await expect(page.getByTestId("today-points").getByTestId("sentiment")).toHaveCount(1);
  await expect(points.nth(2).getByTestId("sentiment")).toHaveAccessibleName("Bearish: Rising inventories point to weaker oil demand (sample).");
  const next = squeeze(await page.getByTestId("today-points").getByTestId("watch-next").locator("p").innerText());
  expect(next).toBe("Sample text: Friday's payrolls report and whether the 10-year holds near 4.12%.");
  // word for word the short texts of the same digest's card on the Overview, and Watch next of the Digest page
  await page.goto("/markets");
  const card = page.getByTestId("digest-section");
  await expect(card).toHaveCount(4, { timeout: 20_000 });
  for (const [i, text] of words.entries()) await expect(card.nth(i).locator(":scope > p")).toHaveText(text);
  await page.goto("/markets/digest");
  await expect(page.getByTestId("watch-next").locator("p").first()).toHaveText(next);
});

// ---------------------------------------------------------------- block 5, Magnificent 7 (the owner's order of 2026-12-28)

const pctOf = (t: string) => Number(t.replace("−", "-").replace(/[^\d.-]/g, ""));

test("Magnificent 7: seven rows by the day's change, the Watchlist's own figures, each row one link, whatever the watchlists hold", async ({ page }) => {
  await logIn(page);
  await fetch(`${FAKE_URL}/__fake/counts`, { method: "POST" });
  await openToday(page);
  const counts = (await (await fetch(`${FAKE_URL}/__fake/counts`)).json()) as { yahoo: number };
  expect(counts.yahoo, "no price is asked from outside when the page opens").toBe(0);
  const rows = page.getByTestId("seven-row");
  await expect(rows).toHaveCount(7);
  const shown = await texts(rows);
  for (const name of ["Apple AAPL", "Microsoft MSFT", "Alphabet GOOGL", "Amazon AMZN", "Meta META", "Nvidia NVDA", "Tesla TSLA"]) expect(shown.filter((t) => t.includes(name)), name).toHaveLength(1);
  const moves = (await texts(rows.getByTestId("seven-pct"))).map(pctOf);
  expect(moves).toHaveLength(7);
  expect(moves, "the biggest rise on top").toEqual([...moves].sort((a, b) => b - a));
  for (const row of await rows.all()) await expect(row.getByRole("link")).toHaveAttribute("href", `/company/${await row.getAttribute("data-symbol")}`);
  // the day once, in the head, with the average of the seven
  expect(squeeze(await page.getByTestId("seven-head").innerText())).toMatch(/^Close of [A-Z][a-z]{2} \d{1,2}, \d{4} Average [+−]?\d+\.\d{2}%$/);
  expect(Math.abs(pctOf(await page.getByTestId("seven-average").innerText()) - moves.reduce((a, b) => a + b, 0) / 7)).toBeLessThan(0.011);
  await expect(page.getByTestId("today-seven").locator("time")).toHaveCount(1);

  // no ticker on any list: the same seven rows
  await fake({ watch: "none" });
  await openToday(page);
  await expect(page.getByTestId("today-seven")).toBeVisible();
  expect(await texts(rows)).toEqual(shown);
  await fake({ watch: "lists" });

  // the Watchlist's own close and percent of the one that stands there too
  const mine = page.locator('[data-testid="seven-row"][data-symbol="MSFT"]');
  const [close, pct] = [squeeze(await mine.getByTestId("seven-close").innerText()), squeeze(await mine.getByTestId("seven-pct").innerText())];
  await page.goto("/portfolio");
  const listed = page.locator('[data-testid="watchlist"] tbody tr').filter({ hasText: "MSFT" });
  await expect(listed).toContainText(close, { timeout: 20_000 });
  await expect(listed).toContainText(pct);
});

test("Magnificent 7: an older close says its day, a stale or missing price is a dash, and the average says of how many", async ({ page }) => {
  await fake({ ...FULL, seven: "gaps" });
  await logIn(page);
  await openToday(page);
  const row = (symbol: string) => page.locator(`[data-testid="seven-row"][data-symbol="${symbol}"]`);
  await expect(page.getByTestId("seven-row")).toHaveCount(7);
  await expect(page.getByTestId("seven-head")).toContainText(/Average of 4/);
  await expect(row("TSLA").getByTestId("seven-older")).toHaveText(/^close of [A-Z][a-z]{2} \d{1,2}, \d{4}$/);
  await expect(row("TSLA").getByTestId("seven-close")).toHaveText(/^\$/);
  await expect(row("NVDA").getByTestId("seven-older")).toHaveText(/^no close since /);
  for (const symbol of ["NVDA", "META"]) {
    await expect(row(symbol).getByTestId("seven-close")).toHaveText("—");
    await expect(row(symbol)).not.toContainText(/[$%]/);
  }
  // the day's changes first, then the older one, then those without a price
  expect((await page.getByTestId("seven-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-symbol")))).slice(4)).toEqual(["TSLA", "META", "NVDA"]);
  // not one close stored: no card, and the chart takes the row
  await fake({ seven: "none" });
  await openToday(page);
  expect(await order(page)).toEqual(BLOCKS.filter((b) => b !== "seven"));
});

for (const state of ["all", "gaps"] as const) {
  test(`Magnificent 7 (${state}) ends level with the chart beside it, its rows equal and the card full; on a phone the rows are compact`, async ({ page }) => {
    test.setTimeout(120_000);
    await fake({ ...FULL, seven: state });
    await logIn(page);
    for (const width of [1024, 1280, 1440, 375]) {
      await page.setViewportSize({ width, height: 900 });
      await openToday(page);
      await expect(page.locator('[data-testid="today-compare"] .recharts-line')).toHaveCount(4, { timeout: 20_000 });
      const at = await page.evaluate(() => {
        const box = (e: Element) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, height: r.height }; };
        const card = document.querySelector('[data-testid="today-seven"]')!;
        const chart = document.querySelector('[data-testid="today-compare"]')!;
        const cut = [...card.querySelectorAll("[data-testid=seven-row] a span, p, h2")].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline" && !e.querySelector("svg") && !e.closest('[aria-hidden="true"]')).map((e) => e.textContent);
        return { card: box(card), chart: box(chart), chartEnd: box(chart.lastElementChild!).bottom, pad: parseFloat(getComputedStyle(card).paddingBottom), rows: [...card.querySelectorAll('[data-testid="seven-row"]')].map(box), links: [...card.querySelectorAll('[data-testid="seven-row"] a')].map(box), cut };
      });
      expect(at.cut, `${width}: nothing is cut`).toEqual([]);
      const heights = at.rows.map((r) => r.height);
      for (const l of at.links) expect(l.height, `${width}: a row's link`).toBeGreaterThanOrEqual(44);
      expect(Math.abs(at.card.bottom - at.pad - 1 - at.rows.at(-1)!.bottom), `${width}: the rows end where the card's padding begins`).toBeLessThanOrEqual(1);
      if (width === 375) {
        if (state === "all") expect(Math.max(...heights), "compact on a phone").toBeLessThanOrEqual(56);
        continue;
      }
      expect(Math.abs(at.card.top - at.chart.top), `${width}: one row`).toBeLessThanOrEqual(1);
      expect(Math.abs(at.card.bottom - at.chart.bottom), `${width}: both cards end level`).toBeLessThanOrEqual(1);
      expect(Math.max(...heights) - Math.min(...heights), `${width}: equal rows, ${heights.join(" ")}`).toBeLessThanOrEqual(1.5);
      expect(at.chart.bottom - at.pad - 1 - at.chartEnd, `${width}: no empty space under the chart`).toBeLessThanOrEqual(8);
    }
  });
}

// ---------------------------------------------------------------- block 7, the chart

test("the comparison chart: three periods from one read, every line named with its fund", async ({ page }) => {
  await fake({ ...FULL });
  await logIn(page);
  await openToday(page);
  const block = page.getByTestId("today-compare");
  await block.scrollIntoViewIfNeeded();
  await expect(block.locator(".recharts-line")).toHaveCount(4, { timeout: 20_000 });
  await page.waitForLoadState("networkidle");
  await fetch(`${FAKE_URL}/__fake/counts`, { method: "POST" });
  await expect(block.getByRole("button", { name: "3M" })).toHaveAttribute("aria-pressed", "true"); // it opens on 3M
  const starts = new Set<string>();
  for (const period of ["1M", "3M", "1Y"]) {
    await block.getByRole("button", { name: period }).click();
    await expect(block.getByRole("button", { name: period })).toHaveAttribute("aria-pressed", "true");
    const note = squeeze(await block.getByTestId("compare-start").innerText());
    expect(note).toMatch(/^Every line starts at 100 on [A-Z][a-z]{2} \d{1,2}, \d{4}/);
    starts.add(note);
    const rows = await texts(block.locator("tbody tr"));
    expect(rows).toHaveLength(4);
    for (const [i, [word, fund]] of [["US stocks", "SPY"], ["Gold", "GLD"], ["Bonds", "TLT"], ["Oil", "BNO"]].entries()) {
      expect(rows[i]).toMatch(new RegExp(`^${word} .*${fund}.* \\d+\\.\\d$`));
    }
  }
  expect(starts.size, "each period starts on its own day").toBe(3);
  const counts = (await (await fetch(`${FAKE_URL}/__fake/counts`)).json()) as { rest: number };
  expect(counts.rest, "database calls made by switching the period").toBe(0);
});

test("a fund without closes is left out of the chart and named under it", async ({ page }) => {
  await fake({ nofund: 1 });
  await logIn(page);
  await openToday(page);
  const block = page.getByTestId("today-compare");
  await expect(block.locator(".recharts-line")).toHaveCount(3, { timeout: 20_000 });
  await expect(block.getByTestId("compare-missing")).toHaveText(/^Left out, no closes stored for this period: Bonds \(TLT/);
});

test("a fund whose closes stopped is marked stale with its last date; the others are not", async ({ page }) => {
  await fake({ latefund: 1 });
  await logIn(page);
  await openToday(page);
  const marks = page.getByTestId("compare-stale");
  await expect(marks).toHaveCount(1);
  await expect(marks).toHaveText(/^stale\s*TLT: last close [A-Z][a-z]{2} \d{1,2}, \d{4}$/);
  const shown = new Date(`${/close (.+)$/.exec(squeeze(await marks.innerText()))![1]} UTC`).toISOString().slice(0, 10);
  expect(shown < new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10)).toBe(true);
  await fake({ latefund: 0 });
  await openToday(page);
  await expect(page.getByTestId("today-compare")).toBeVisible();
  await expect(marks).toHaveCount(0);
});

// ---------------------------------------------------------------- block 8, policy rates and inflation

test("policy rates and inflation: every line named by its exact measure, the targets beside the measure they are set on", async ({ page }) => {
  test.setTimeout(120_000); // the page is opened in three states
  await fake({ ...FULL });
  await logIn(page);
  await openToday(page);
  const block = page.getByTestId("today-rates");
  const chart = (id: string) => block.locator(`[data-chart-of="${id}"]`);
  await expect(block.locator(".recharts-line")).toHaveCount(6, { timeout: 20_000 });
  await expect(chart("rates")).toContainText("Georgia: National Bank's policy rate");
  await expect(chart("rates")).toContainText("United States: federal funds target rate, upper limit");
  // drawn as steps: flat and upright pieces only, no slope between two decisions
  const paths = await chart("rates").locator("path.recharts-line-curve").evaluateAll((els) => els.map((e) => e.getAttribute("d") ?? ""));
  expect(paths).toHaveLength(2);
  for (const d of paths) {
    const xy = [...d.matchAll(/[ML]\s*([\d.]+)[ ,]([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    expect(xy.length, d).toBeGreaterThan(2);
    for (let i = 1; i < xy.length; i++) expect(Math.min(Math.abs(xy[i][0] - xy[i - 1][0]), Math.abs(xy[i][1] - xy[i - 1][1])), d).toBeLessThan(0.01);
  }
  await expect(chart("georgia")).toContainText("Consumer prices (CPI), year on year");
  await expect(chart("georgia")).toContainText("NBG's inflation target, 3 %");
  await expect(chart("us")).toContainText("PCE price index, year on year");
  await expect(chart("us")).toContainText("Federal Reserve's goal, 2 %");
  await expect(chart("us").getByTestId("rates-latest")).toContainText("3.0%");
  await expect(chart("us")).not.toContainText("CPI");
  await expect(chart("rates").getByTestId("rates-latest").first()).toContainText("8.00%, Oct 21, 2026"); // the sample's last decision
  await expect(page.getByTestId("today-footer")).toContainText("Sample: National Bank of Georgia");

  // only the CPI is stored: it is called CPI, no goal is drawn against it, and the note says why
  await fake({ rates: "cpi" });
  await openToday(page);
  await expect(block.locator(".recharts-line")).toHaveCount(5, { timeout: 20_000 });
  await expect(chart("rates")).toContainText("United States: effective federal funds rate");
  await expect(chart("us")).toContainText("Consumer prices, all items (CPI), year on year");
  await expect(chart("us").locator(".recharts-line")).toHaveCount(1);
  await expect(chart("us")).not.toContainText("goal, 2 %");
  await expect(chart("us").getByTestId("rates-note")).toHaveText("The Federal Reserve's 2 % goal is set on another measure, the PCE price index, so it is not drawn here.");

  // nothing of the United States stored: Georgia's lines stand alone
  await fake({ rates: "none" });
  await openToday(page);
  await expect(chart("us")).toHaveCount(0);
  await expect(chart("georgia")).toBeVisible();
});

// ---------------------------------------------------------------- block 9, the newsletter and the Radar

test("the newsletter card: the latest good issue's title, period and link, and no word of the issue; the owner's alone", async ({ page }) => {
  const store = async (row: Record<string, unknown>) => {
    const answer = await fetch(`${FAKE_URL}/__fake/issues`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(row) });
    return ((await answer.json()) as { id: number }).id;
  };
  const body = { in_short: ["Sample first line of the issue."], also_worth_knowing: [{ title: "Sample publication", link: "https://example.test/doc/1.pdf", summary: "Sample summary." }], counts: { read: 1, not_read: 0 } };
  try {
    await store({ title: "Sample Review — October 2026", period_start: "2026-10-01", period_end: "2026-10-31", created_at: "2026-11-01T06:00:00Z", body });
    const latest = await store({ title: "Sample Review — November 2026", period_start: "2026-11-01", period_end: "2026-11-30", created_at: "2026-12-01T06:00:00Z", body });
    await store({ title: "Sample refused run", status: "refused", period_start: "2026-12-01", period_end: "2026-12-10", created_at: "2026-12-11T06:00:00Z", body });
    await store({ title: "Sample weekly letter", kind: "weekly", period_start: "2026-12-07", period_end: "2026-12-11", created_at: "2026-12-12T06:00:00Z", body });
    await fake({ ...FULL });
    await logIn(page);
    await openToday(page);
    expect(await order(page)).toEqual([...BLOCKS, "newsletter"]);
    const card = page.getByTestId("today-newsletter");
    await expect(card.getByRole("link", { name: "Sample Review — November 2026" })).toHaveAttribute("href", `/regulatory/newsletter/${latest}`);
    await expect(card).toContainText("November 1, 2026 to November 30, 2026");
    const mine = await (await page.context().request.get("/")).text();
    for (const word of ["Sample first line", "Sample publication", "Sample summary", "October 2026 to", "Sample refused run", "Sample weekly letter"]) expect(mine, word).not.toContain(word);
    // anyone else: no card, no word of it, and the issues are not even asked for
    for (const role of ["viewer", "none"] as const) {
      await fake({ role });
      await fetch(`${FAKE_URL}/__fake/counts`, { method: "POST" });
      const html = (await (await page.context().request.get("/")).text()).toLowerCase();
      expect(html).toContain(">today</h1>");
      for (const word of ["newsletter", "sample review"]) expect(html, `${role}: ${word}`).not.toContain(word);
      const { detail } = (await (await fetch(`${FAKE_URL}/__fake/counts`)).json()) as { detail: Record<string, number> };
      expect(Object.keys(detail).filter((k) => k.includes("issues")), role).toEqual([]);
    }
  } finally {
    await fetch(`${FAKE_URL}/__fake/reset`, { method: "POST" });
  }
});

test("the Radar block holds the Radar page's three newest items", async ({ page }) => {
  await fake({ ...FULL });
  await logIn(page);
  await openToday(page);
  const shown = await texts(page.locator('[data-testid="today-radar"] ul[aria-label="New regulator publications"] > li a'));
  await page.goto("/regulatory/radar");
  const rows = page.locator('ul[aria-label="Regulator publications"] > li');
  await expect(rows.first()).toBeVisible({ timeout: 20_000 });
  const all = await rows.evaluateAll((els) => els.map((li) => ({ title: (li.querySelector("a")?.textContent ?? "").replace(/\s+/g, " ").trim(), at: li.querySelector("time")?.getAttribute("datetime") ?? "" })));
  expect(all.length).toBeGreaterThan(3);
  expect(shown).toEqual(all.slice(0, 3).map((r) => r.title));
  expect(all[0].at >= all[1].at && all[1].at >= all[2].at && all[2].at >= all[3].at, "newest first").toBe(true);
});

// ---------------------------------------------------------------- who sees what

test("a viewer sees no block of the owner's and nothing from a source that is not shared", async ({ page }) => {
  await fake({ role: "viewer", ...FULL, flag: DEMO });
  await logIn(page);
  await openToday(page);
  // the digest and the watchlist are the owner's; the National Bank, Yahoo, Finnhub and the Radar's sources are not shared
  // Geostat is: its inflation, which a viewer reads on the Georgia page too, is the one line of the one block left
  expect(await order(page)).toEqual(["rates"]);
  await expect(page.locator("[data-chart-of]")).toHaveCount(1);
  await expect(page.locator('[data-chart-of="georgia"]')).toContainText("Consumer prices (CPI), year on year");
  await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(1);
  const answer = await (await page.context().request.get("/")).text();
  expect(answer).toContain(">Today</h1>");
  expect(answer).toContain("Sample: Geostat");
  const html = answer.replaceAll("Sample: Geostat", ""); // the one sample credit a viewer may read
  const HIDDEN = [
    "policy rate", "federal funds", "PCE", "NBGPOLICYRATE", "DFEDTARU", "fred-third-party", "FRED", "St. Louis", "Finnhub",
    "Sample", "NBGGEL", "National Bank of Georgia", "lari-card", "US dollar", "MSFT", "BGEO", "VOO", "seven-", "Magnificent", "AAPL", "Nvidia", "TLT", "BNO", "Yahoo",
    "How the markets compare", "Demo portfolio", "Full digest", "Market mood", "Market read", "From the digest", "Watch next", "digest-point",
  ];
  for (const word of HIDDEN) expect(html, word).not.toContain(word);
  // PLAN-0006 T20: the owner's Newsletter tab is not in a viewer's Today — neither its address nor its name, in any letter case
  expect(html.toLowerCase(), "a viewer's Today names no newsletter").not.toContain("newsletter");

  // the same account as the owner, right after: the blocks are back. `quiet`: the site is not told to drop what it
  // keeps, so what the viewer's request left in the cache is still there — only the role in the key keeps them apart
  await fake({ role: "owner", quiet: 1 });
  await openToday(page);
  expect(await order(page)).toEqual(BLOCKS);
  const mine = await (await page.context().request.get("/")).text();
  for (const word of ["NBGGELUSD", "lari-card", "seven-", "Magnificent", "AAPL", "Nvidia", "Full digest"]) expect(mine, `the check itself: the owner's answer holds ${word}`).toContain(word);
  // and the other way round
  await fake({ role: "viewer", quiet: 1 });
  await openToday(page);
  expect(await order(page)).toEqual(["rates"]);
  await expect(page.locator("[data-chart-of]")).toHaveCount(1);
});

// Two of the block's four US series come from the shared FRED source, so row-level security alone would show them.
test("with every rate series stored a viewer still sees Georgia's inflation only; the owner sees all three charts", async ({ page }) => {
  await fake({ ...FULL, role: "viewer", rates: "all" });
  await logIn(page);
  await openToday(page);
  expect(await order(page)).toEqual(["rates"]);
  await expect(page.locator("[data-chart-of]")).toHaveCount(1);
  await expect(page.locator('[data-chart-of="georgia"]')).toContainText("Consumer prices (CPI), year on year");
  const answer = await (await page.context().request.get("/")).text();
  expect(answer).toContain("Consumer prices (CPI), year on year");
  const rest = answer.replaceAll("Consumer prices (CPI), year on year", ""); // Georgia's own line, the one "CPI" there
  for (const word of ["federal funds", "CPI", "PCE", "Federal Reserve", "United States:", "in the United States", "DFF", "Sample: fred", "Bureau of Labor"]) expect(rest, word).not.toContain(word);

  await fake({ role: "owner", quiet: 1 });
  await openToday(page);
  const charts = page.locator("[data-chart-of]");
  await expect(charts).toHaveCount(3);
  await expect(charts.nth(0)).toContainText("United States: federal funds target rate, upper limit"); // not the effective rate
  await expect(page.locator('[data-chart-of="us"]')).toContainText("PCE price index, year on year"); // not the CPI
  await expect(page.locator('[data-chart-of="us"]')).not.toContainText("CPI");
});

test("an account without a role sees the no-access sentence and no block", async ({ page }) => {
  await fake({ role: "none", ...FULL });
  await logIn(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Today", exact: true })).toBeVisible();
  await expect(page.getByText("Your account does not have access yet. Please ask the site owner.")).toBeVisible();
  await expect(page.getByTestId("skeleton")).toHaveCount(0);
  expect(await order(page)).toEqual([]);
  await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(1);
  // PLAN-0006 T20: nor does the answer name the owner's Newsletter tab, in any letter case
  const html = await (await page.context().request.get("/")).text();
  expect(html).toContain(">Today</h1>");
  for (const word of ["Sample", "NBGGEL", "MSFT"]) expect(html, word).not.toContain(word);
  expect(html.toLowerCase(), "Today without a role names no newsletter").not.toContain("newsletter");
});

// Until the page's script runs, a pressed form button makes the browser send the form the plain way, and Next.js answers
// that on a partly prerendered page without the page's beginning: saved, but a blank screen (PLAN-0005 T6).
test("pressing a form's button before the page's script is ready sends nothing and leaves the page standing", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page);
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route(/\/_next\/static\/.*\.js/, async (route) => {
    await held;
    await route.continue();
  });
  const posts: string[] = [];
  page.on("request", (r) => void (r.method() === "POST" && r.url().includes("/portfolio/") && posts.push(r.url())));

  await page.goto(`/portfolio/portfolios?p=${SELL_PORTFOLIO}`, { waitUntil: "commit" });
  const add = page.getByRole("button", { name: "Add lot" });
  await expect(add).toBeVisible({ timeout: 20_000 });
  await add.click({ force: true, noWaitAfter: true }); // as a person presses: whatever state the button is in
  await page.waitForTimeout(1500); // time for a wrongly sent form to be answered
  expect(posts, "nothing is sent before the script is ready").toEqual([]);
  await expect(page.getByRole("heading", { level: 1, name: "Portfolios", exact: true })).toBeVisible();
  // the same for every other button of the page that saves something
  const early = await page.locator('form:not([method="get"]) button[type="submit"]:enabled').allInnerTexts();
  expect(early, "buttons that could be pressed too early").toEqual([]);

  release();
  await expect(add).toBeEnabled({ timeout: 20_000 });
  // "Show on Today" is gone from this page with the block it fed (SPEC-0023 §10 A9)
  await expect(page.getByTestId("today-flag")).toHaveCount(0);
  await expect(page.getByText("Show on Today")).toHaveCount(0);
});

// ---------------------------------------------------------------- the look of the owner's order of 2026-12-26: two widths, two themes

for (const [width, height, mobile] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });
    test(`one main element, nothing past the screen, the accessibility scan clean at ${width} px, light and dark`, async ({ page }) => {
      test.setTimeout(120_000);
      const shots = "../docs/screens/new-look-2";
      if (process.env.TODAY_SHOTS) mkdirSync(shots, { recursive: true });
      await fake(FULL);
      // review C5: one stored issue, so the eighth card (the newsletter) is in every check below
      await fetch(`${FAKE_URL}/__fake/issues`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: "Sample Review — November 2026", period_start: "2026-11-01", period_end: "2026-11-30", created_at: "2026-12-01T06:00:00Z", body: { in_short: ["Sample line."], also_worth_knowing: [], counts: { read: 1, not_read: 0 } } }) });
      const ALL = [...BLOCKS, "newsletter"];
      try {
      await logIn(page);
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await openToday(page);
        await expect(page.locator('[data-testid="today-compare"] .recharts-line')).toHaveCount(4, { timeout: 20_000 });
        await expect(page.locator('[data-testid="today-rates"] .recharts-line')).toHaveCount(6, { timeout: 20_000 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "no sideways scroll").toBe(true);
        // the owner's order of 2026-12-28: the news' net score is shown on no page — Today names none, and the cited
        // headline keeps its label
        expect(await page.locator("main").innerText(), "no net score on Today").not.toMatch(/net (news )?sentiment|net score|bullish share minus|\bnet\s*[+−-]?\d/i);
        await expect(page.getByTestId("trend-net")).toHaveCount(0);
        await expect(page.getByTestId("today-points").getByTestId("sentiment")).toHaveCount(1);
        // the order: "Headline of Today's main story 34/700" at every width, and no other text of the page as large (AC-2302)
        const headline = await page.getByTestId("today-story-headline").evaluate((e) => ({ size: getComputedStyle(e).fontSize, weight: getComputedStyle(e).fontWeight }));
        expect(headline, "the main story's headline").toEqual({ size: "34px", weight: "700" });
        const others = await page.locator("main").evaluate((main) =>
          [...main.querySelectorAll("*")]
            .filter((e) => !e.closest("[data-testid=today-story-headline]") && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim()))
            .map((e) => ({ text: (e.textContent ?? "").trim().slice(0, 30), size: parseFloat(getComputedStyle(e).fontSize) })),
        );
        expect(others.length).toBeGreaterThan(40);
        expect(others.filter((o) => o.size >= 34), "no other text as large as the headline").toEqual([]);
        // the date is the title, 28/700, with the three cities' times; body text 14 px and meta text 12 px (AC-2323)
        expect(await page.getByTestId("today-date").evaluate((e) => [getComputedStyle(e).fontSize, getComputedStyle(e).fontWeight])).toEqual(["28px", "700"]);
        expect(await page.getByTestId("today-story-text").evaluate((e) => getComputedStyle(e).fontSize), "body text").toBe("14px");
        expect(await page.getByTestId("today-footer").evaluate((e) => getComputedStyle(e).fontSize), "meta text").toBe("12px");
        // the rows (AC-2301, AC-2302)
        const box = async (id: string) => (await page.getByTestId(id).boundingBox())!;
        expect(await order(page)).toEqual(ALL);
        const [story, lari, seven, compare, radar, points, rates, newsletter] = await Promise.all(ALL.map((id) => box(`today-${id}`)));
        const frame = (await page.locator("main").boundingBox())!;
        const near = (a: number, b: number, what: string) => expect(Math.abs(a - b), `${what}: ${a} against ${b}`).toBeLessThanOrEqual(6);
        if (width === 1440) {
          const third = (frame.width - 16) / 3;
          // row 1: the main story two thirds, the lari one third
          near(story.y, lari.y, "row 1 is one row");
          near(story.width, 2 * third, "the main story is two thirds");
          near(lari.width, third, "the lari is one third");
          expect(lari.x).toBeGreaterThan(story.x);
          near((await box("today-date")).y + (await box("today-date")).height / 2, (await box("today-times")).y + (await box("today-times")).height / 2, "the times stand in the title's row");
          expect((await box("today-times")).x, "the times on the right").toBeGreaterThan((await box("today-date")).x + (await box("today-date")).width);
          // row 2: Magnificent 7 one third, the chart two thirds
          near(seven.y, compare.y, "row 2 is one row");
          near(seven.width, third, "Magnificent 7 is one third");
          near(compare.width, 2 * third, "the chart is two thirds");
          expect(compare.x).toBeGreaterThan(seven.x);
          expect(seven.y).toBeGreaterThan(story.y + story.height);
          // row 3: new from regulators, the whole width, its items in two columns
          near(radar.width, frame.width, "row 3 takes the whole width");
          expect(radar.y).toBeGreaterThan(compare.y + compare.height - 1);
          const items = await page.locator('[data-testid="today-radar"] ul > li').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ x: r.x, y: r.y })));
          near(items[0].y, items[1].y, "two columns: the first two items stand side by side");
          expect(items[1].x).toBeGreaterThan(items[0].x + 200);
          expect(points.y).toBeGreaterThan(radar.y);
          expect(rates.y).toBeGreaterThan(points.y);
          expect(newsletter.y).toBeGreaterThan(rates.y);
          near(newsletter.width, frame.width, "the newsletter card takes the whole width");
        } else {
          // a phone: one column in the same order
          const boxes = [story, lari, seven, compare, radar, points, rates, newsletter];
          for (const [i, b] of boxes.entries()) {
            near(b.x, frame.x, `${ALL[i]} starts at the column's edge`);
            near(b.width, frame.width, `${ALL[i]} takes the column's width`);
            if (i) expect(b.y, `${ALL[i]} under ${ALL[i - 1]}`).toBeGreaterThanOrEqual(boxes[i - 1].y + boxes[i - 1].height);
          }
          // targets of at least 44 px to the finger (AC-2322), by the measure of e2e/nav-interaction.spec.ts: the control's
          // box or a larger absolutely placed ::before / ::after of its own; a text link inside a sentence is excepted
          const small = await page.locator('main a[href], main button, main select, main summary, main [role="button"]').evaluateAll((els) =>
            els.flatMap((el) => {
              const box = el.getBoundingClientRect();
              if (box.width <= 1 || box.height <= 1 || (el as HTMLButtonElement).disabled || el.closest('[aria-hidden="true"]')) return [];
              const around = [...(el.parentElement?.childNodes ?? [])].filter((n) => n.nodeType === 3).map((n) => n.textContent ?? "").join("");
              if (el.tagName === "A" && /[\p{L}\p{N}]{2,}/u.test(around)) return [];
              let { width, height } = box;
              for (const pseudo of ["::before", "::after"]) {
                const p = getComputedStyle(el, pseudo);
                if (p.content === "none" || p.position !== "absolute" || p.display === "none") continue;
                width = Math.max(width, Number.parseFloat(p.width) || 0);
                height = Math.max(height, Number.parseFloat(p.height) || 0);
              }
              return width < 43.5 || height < 43.5 ? [`${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40)} ${Math.round(width)}×${Math.round(height)}`] : [];
            }),
          );
          expect(small, "targets under 44 px").toEqual([]);
        }
        // every block is a card: 1 px line on all four sides, radius 14, padding 20 to 22 px, no shadow, 16 px between cards
        const cards = await page.locator('main section[data-testid^="today-"]').evaluateAll((els) =>
          els.map((e) => {
            const s = getComputedStyle(e);
            // "no shadow": none at all, or only layers that draw nothing (the shared card's reset: transparent, zero size)
            const shadow = s.boxShadow === "none" || s.boxShadow.split(/,(?![^(]*\))/).every((layer) => /^\s*rgba\(0, 0, 0, 0\) 0px 0px 0px 0px\s*$/.test(layer)) ? "none" : s.boxShadow;
            return { id: e.getAttribute("data-testid"), borders: [s.borderTopWidth, s.borderRightWidth, s.borderBottomWidth, s.borderLeftWidth].join(" "), radius: s.borderTopLeftRadius, shadow, pad: parseFloat(s.paddingTop) };
          }),
        );
        expect(cards.length).toBe(ALL.length);
        expect(cards.map((c) => c.id)).toContain("today-newsletter");
        for (const c of cards) {
          expect({ id: c.id, borders: c.borders, radius: c.radius, shadow: c.shadow }).toEqual({ id: c.id, borders: "1px 1px 1px 1px", radius: "14px", shadow: "none" });
          expect(c.pad, `${c.id}: padding`).toBeGreaterThanOrEqual(20);
          expect(c.pad, `${c.id}: padding`).toBeLessThanOrEqual(22);
        }
        near(points.y - (radar.y + radar.height), 16, "16 px between cards");
        near(rates.y - (points.y + points.height), 16, "16 px between cards");
        near(newsletter.y - (rates.y + rates.height), 16, "16 px between cards");
        // the order: the lari "as three rows (name, change in words, small line, rate)" — the four parts of every
        // row, in that order in the markup and on the screen
        const rows = await page.getByTestId("lari-card").evaluateAll((els) =>
          els.map((li) => {
            const parts = [li.querySelector("h3"), li.querySelector('[data-testid="lari-change"]'), li.querySelector("svg"), li.querySelector('[data-testid="lari-rate"]')];
            if (parts.some((p) => !p)) return { missing: true, inMarkup: false, name: null, change: null, line: null, rate: null };
            const [name, change, line, rate] = parts.map((p) => p!.getBoundingClientRect()).map((r) => ({ x: r.x, y: r.y, right: r.right, bottom: r.bottom }));
            const inMarkup = parts.every((p, i) => i === 0 || Boolean(parts[i - 1]!.compareDocumentPosition(p!) & Node.DOCUMENT_POSITION_FOLLOWING));
            return { missing: false, inMarkup, name, change, line, rate };
          }),
        );
        expect(rows.length).toBe(3);
        for (const [i, r] of rows.entries()) {
          expect(r.missing, `lari row ${i + 1} has its four parts`).toBe(false);
          expect(r.inMarkup, `lari row ${i + 1}: name, change, small line, rate in the markup`).toBe(true);
          expect(r.change!.y, `lari row ${i + 1}: the change in words under the name`).toBeGreaterThanOrEqual(r.name!.bottom - 1);
          expect(r.line!.x, `lari row ${i + 1}: the small line after the name and the change`).toBeGreaterThanOrEqual(Math.max(r.name!.x, r.change!.x) + 1);
          expect(r.rate!.x, `lari row ${i + 1}: the rate after the small line`).toBeGreaterThanOrEqual(r.line!.right - 1);
        }
        if (width === 1440) near(lari.x - (story.x + story.width), 16, "16 px between the cards of a row");
        // the colour of a change: none on the lari rows and on rates and inflation; green or red on the seven
        const colours = await page.locator("main").evaluate((main) => {
          const probe = document.createElement("i");
          main.append(probe);
          const signs = ["--up", "--down", "--down-text", "--up-fill", "--down-fill"].map((v) => ((probe.style.color = `var(${v})`), getComputedStyle(probe).color));
          probe.remove();
          const hits = (id: string) =>
            [...main.querySelectorAll(`[data-testid="${id}"] *`)].flatMap((e) => { const s = getComputedStyle(e); return [s.color, s.backgroundColor, s.fill, s.stroke].filter((c) => signs.includes(c)).map((c) => `${e.tagName} ${c}`); });
          return { lari: hits("today-lari"), rates: hits("today-rates"), newsletter: hits("today-newsletter"), seven: hits("today-seven").length, seen: main.querySelectorAll('[data-testid="today-rates"] *').length };
        });
        expect(colours.seen).toBeGreaterThan(40);
        expect(colours.lari, `${scheme}: the lari rows`).toEqual([]);
        expect(colours.rates, `${scheme}: policy rates and inflation`).toEqual([]);
        expect(colours.newsletter, `${scheme}: the newsletter card`).toEqual([]);
        expect(colours.seven, `${scheme}: the seven keep their green or red`).toBeGreaterThan(0);
        // the sources: one small line, the page's last part
        expect(await page.locator("main > :last-child").getAttribute("data-testid")).toBe("today-footer");
        const scan = await new AxeBuilder({ page }).include("main").analyze();
        expect(scan.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), scheme).toEqual([]);
        if (process.env.TODAY_SHOTS) await page.screenshot({ path: `${shots}/today-${width}-${scheme}.png`, fullPage: true });
      }
      } finally {
        await fetch(`${FAKE_URL}/__fake/reset`, { method: "POST" });
      }
    });
  });
}

test("Today opens with few database reads and no outside call", async ({ page }) => {
  await fake(FULL);
  await logIn(page);
  // login lands on Today: let that render read to its end, or its last reads would be counted below
  await expect(page.getByTestId("today-footer")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("skeleton")).toHaveCount(0, { timeout: 20_000 });
  await page.goto("about:blank"); // nothing prefetches while the request below is counted
  await fake({}); // tells the site its data changed: the request below reads everything afresh
  await fetch(`${FAKE_URL}/__fake/counts`, { method: "POST" });
  const answer = await page.context().request.get("/");
  expect(answer.status()).toBe(200);
  const html = await answer.text();
  for (const id of BLOCKS) expect(html, id).toContain(`data-testid="today-${id}"`);
  const counts = (await (await fetch(`${FAKE_URL}/__fake/counts`)).json()) as { rest: number; yahoo: number; nbg: number; french: number; detail: Record<string, number> };
  console.log(`Today: ${counts.rest} database calls for one request of /\n${Object.entries(counts.detail).map(([k, n]) => `  ${n} × ${k}`).join("\n")}`);
  expect(counts.yahoo + counts.nbg + counts.french, "outside calls").toBe(0);
  expect(counts.rest).toBeGreaterThan(5);
  expect(counts.rest, "database calls for one request of /").toBeLessThanOrEqual(20);
});
