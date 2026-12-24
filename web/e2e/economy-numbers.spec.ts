// D-102 — checks that catch a WRONG NUMBER on the Economy section's country pages (/economy/<country>).
// e2e/economy.spec.ts compares each page with the "before" record, which holds every text's shape with digits and
// signs masked (e2e/economy-record.ts): a wrong value or a flipped sign passes it. Here the figures are compared
// exactly, with values worked out by hand from the sample data in e2e/fake-supabase.ts — never copied from the page:
//   (a) "exact figures": the latest value, its period and each change with its sign and arrow, for the United States
//       (the five US series are in the sample data only while a test switches them on: /__fake/economy?us=1, fixed
//       dates) and for Georgia (the series whose sample values do not move with the calendar);
//   (b) "a viewer's raw answer": the page as it left the server for a viewer — the HTML and the data stream in it,
//       not the drawn tiles — holds nothing of a source that is not shareable (the National Bank of Georgia in the
//       sample data): no value, no series id and no credit line beyond the places the record gives them.
import { expect, test, type Page } from "@playwright/test";
import { collect, leave, open, type Figure, type PageRecord } from "./economy-record";
import { FAKE_URL, NOT_SHAREABLE_GEORGIA, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const US = "/economy/united-states";
const GEORGIA = "/economy/georgia";

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

const post = (p: string) => fetch(`${FAKE_URL}${p}`, { method: "POST" });
const figure = (r: PageRecord, id: string): Figure | undefined => r.figures.find((f) => f.href === `/series/${id}`);

test.afterEach(leave);

/** One figure as the page shows it: the value, and the tile's text from the value on (period, changes). */
type Expected = { id: string; value: string; text: string };

function expectFigures(r: PageRecord, expected: Expected[], when: string) {
  for (const e of expected) {
    const f = figure(r, e.id);
    expect.soft(f?.value ?? "(no value)", `${when}: ${e.id}, the value`).toBe(e.value);
    expect.soft(f?.text ?? "(no tile)", `${when}: ${e.id}, the tile's text`).toContain(e.text);
  }
}

// ---- (a) the United States: fixed dates, so every figure below is the same on every day ----
// Worked out from the numbers in e2e/fake-supabase.ts (US_CPI, US_UNRATE, US_JOBS and the DFF line):
//   CPI, year on year   Nov 2026: 319.300 / 310.000 − 1 = 3.0 %;  Oct 2026: 318.888 / 309.000 − 1 = 3.2 %
//                       → 3.0 − 3.2 = −0.2 percentage points on the month
//   Fed funds           4.08 on Nov 30, 2026 after 4.33 the day before → −0.25 = −25 basis points on the day
//   Unemployment        4.1 in Nov 2026 after 3.9 in Oct 2026 → +0.2 percentage points
//   Payrolls            the month's change: −70 thousand in Nov 2026 after +150 in Oct 2026 → −70 − 150 = −220 thousand
const US_FIGURES: Expected[] = [
  { id: "CPIAUCSL", value: "3.0%", text: "US CPI, YoY 3.0% Nov 2026 1M ▼ −0.2 pp" },
  { id: "DFF", value: "4.08%", text: "Fed Funds Rate 4.08% Nov 30, 2026 1D ▼ −25 bp" },
  { id: "UNRATE", value: "4.1%", text: "US Unemployment Rate 4.1% Nov 2026 1M ▲ +0.2 pp" },
  { id: "PAYEMS", value: "−70K", text: "US Nonfarm Payrolls, monthly change −70K Nov 2026 1M ▼ −220K" },
];
// the newest period each chart's caption names: the newest month with a year-on-year CPI, the newest Fed funds day,
// the newest payrolls month
const US_CAPTIONS = [
  "US CPI and US Core CPI, year-on-year %; Fed Funds Rate, monthly average. 10 years. Latest: CPI Nov 2026, Fed funds Nov 30, 2026.",
  "US Nonfarm Payrolls, change on the month in thousands; US Unemployment Rate, %. 5 years. Latest: Nov 2026.",
];

test("exact figures, United States: each key figure's value, period and signed change are the ones worked out from the sample data", async ({ page }) => {
  test.setTimeout(180_000);
  await logIn(page);
  // FRED is shareable: the owner and a viewer read the same figures
  for (const role of ["owner", "viewer"] as const) {
    await post("/__fake/economy?late=0&us=1&quiet=1");
    await post(`/__fake/today?role=${role}`);
    await open(page, US);
    const r = await collect(page);
    expect(r.figures.map((f) => f.href), `${role}: the four key figures`).toEqual(US_FIGURES.map((e) => `/series/${e.id}`));
    expectFigures(r, US_FIGURES, role);
    expect.soft(r.charts.map((c) => c.caption), `${role}: the charts' captions`).toEqual(US_CAPTIONS);
  }
});

// ---- (a) Georgia: the sample series whose newest values do not move with the calendar ----
// Geostat's CPI is 130 monthly values ending last month, value i = 3 + 4·sin(i / 14) rounded to 2 decimals
// (e2e/fake-supabase.ts GEORGIA_OBSERVATIONS), so the newest three that matter are always the same numbers:
//   newest (i = 129) 3.84 → shown 3.8 %;  the month before (i = 128) 4.11 → 3.84 − 4.11 = −0.27 → −0.3 pp;
//   a year before (i = 117) 6.50 → 3.84 − 6.50 = −2.66 → −2.7 pp.
// Real GDP has fixed quarters, value = 7 + 2·cos(i / 2) for month i from January 2024:
//   Q4 2026 (i = 33) 5.60 → 5.6 %;  Q3 2026 (i = 30) 5.48 → 5.60 − 5.48 = +0.12 → +0.1 pp.
// The policy rate (the owner only — its source is not shareable) has fixed decisions: 8 % on Oct 21, 2026, 8 % before
// it and 8 % a year earlier → both changes are 0 bp, with no sign and no arrow.
const lastMonth = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
};
const georgiaFigures = (): Expected[] => [
  { id: "GEOSTATCPIYOY", value: "3.8%", text: `Georgia CPI, YoY 3.8% ${lastMonth()} 1M ▼ −0.3 pp 1Y ▼ −2.7 pp` },
  { id: "GEOSTATGDPYOY", value: "5.6%", text: "Georgia Real GDP, YoY 5.6% Q4 2026 1Q ▲ +0.1 pp" },
];
const GEORGIA_OWNER_ONLY: Expected[] = [{ id: "NBGPOLICYRATE", value: "8.00%", text: "Georgia Policy Rate 8.00% Oct 21, 2026 vs prior: 0 bp 1Y 0 bp" }];

test("exact figures, Georgia: inflation, growth and the policy rate show the values, periods and signed changes worked out from the sample data", async ({ page }) => {
  test.setTimeout(180_000);
  await logIn(page);
  for (const role of ["owner", "viewer"] as const) {
    await post("/__fake/economy?late=0&quiet=1");
    await post(`/__fake/today?role=${role}`);
    await open(page, GEORGIA);
    const r = await collect(page);
    expectFigures(r, role === "owner" ? [...georgiaFigures(), ...GEORGIA_OWNER_ONLY] : georgiaFigures(), role);
  }
});

// ---- (b) a viewer's raw answer ----

/** The answer as it left the server, with the data stream's escaping taken off (`\"` → `"`), so a text is found
 *  whether it stands in the HTML or in the stream. */
const unescaped = (answer: string) => answer.replace(/\\/g, "");
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A figure standing alone: not a part of a longer number ("2.6544" is not found in "12.6544" or "2.65441"). */
const alone = (figureText: string) => new RegExp(`(?<![\\d.,])${escapeRe(figureText)}(?!\\d)`);

/** The group's own parts of the answer's HTML, as text: its <section>, and — since the page order of SPEC-0018
 *  REQ-1801 (PLAN-0005 T8) — each of its figures that stands in the key line, which names its group itself
 *  (`data-group`). Both places are read, so the check covers every tile of the group wherever it is drawn. */
const sectionText = (html: string, label: string) => {
  const parts = [
    ...html.matchAll(new RegExp(`<section aria-label="${escapeRe(label)}"[\\s\\S]*?</section>`, "g")),
    ...html.matchAll(new RegExp(`<div data-group="${escapeRe(label)}"[\\s\\S]*?</a></div>`, "g")),
  ].map((m) => m[0]);
  return parts.length ? parts.join(" ").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim() : "(no such section)";
};
/** The group's own parts of the data stream: from each place that names it — its label, or a key-line figure's
 *  `data-group` — to the next named place. */
const streamPart = (text: string, label: string) => {
  const NEXT = /"aria-label":|"data-group":/g;
  const parts: string[] = [];
  for (const mark of [`"aria-label":"${label}"`, `"data-group":"${label}"`]) {
    for (let from = text.indexOf(mark); from >= 0; from = text.indexOf(mark, from + mark.length)) {
      NEXT.lastIndex = from + mark.length;
      const next = NEXT.exec(text);
      parts.push(text.slice(from, next ? next.index : undefined));
    }
  }
  return parts.length ? parts.join(" ") : "(no such group)";
};
/** The texts of a part of the stream that hold a digit ("children":"8.00%"). */
const figuresIn = (part: string) => [...part.matchAll(/"children":"([^"]*\d[^"]*)"/g)].map((m) => m[1]);
/** The chart rows' policy-rate values that are not null (the Georgia chart's `rate` line). */
const rateValues = (text: string) => [...text.matchAll(/"rate":(?!null)([^,}]*)/g)].map((m) => m[1]);

/** Where the record gives a viewer the series id of a hidden tile: the empty tile's own link and its place in the list. */
const withoutTileLinks = (text: string, id: string) => text.replaceAll(`/series/${id}`, "").replaceAll(`"${id}-raw"`, "");
/** Where the record gives a viewer the credit line: the page's footer, one line. */
const withoutFooterLine = (text: string, credit: string) =>
  text.replaceAll(`<p>${credit}<!-- -->.</p>`, "").replaceAll(`"p","${credit}",{"children":["${credit}","."]}`, "");

test("a viewer's raw answer for Georgia holds nothing of a source that is not shareable: no value, no series id outside the empty tiles' links, no credit line outside the footer", async ({ page, context }) => {
  test.setTimeout(180_000);
  const GROUP = "National Bank of Georgia";
  const { ids, credits } = NOT_SHAREABLE_GEORGIA;
  expect(ids.length, "the sample data has series of a source that is not shareable").toBeGreaterThanOrEqual(3);
  expect(credits.length).toBeGreaterThan(0);

  const answer = async () => unescaped(await (await context.request.get(GEORGIA)).text());
  // who the database says the session is, without telling the site: the viewer's request meets whatever the owner's
  // request left behind (as in e2e/economy.spec.ts "who sees what")
  const be = (role: "owner" | "viewer") => post(`/__fake/today?role=${role}&quiet=1`);

  await logIn(page);
  await post("/__fake/economy?late=0&quiet=1");
  await post("/__fake/reset");

  // ---- the owner first: what there is to leak, and the check checking itself — every search below finds it ----
  await be("owner");
  await open(page, GEORGIA);
  const ownerPage = await collect(page);
  const hidden = ownerPage.figures.filter((f) => ids.some((id) => f.href === `/series/${id}`));
  expect(hidden.map((f) => f.href).sort(), "the owner's page has a tile for each of those series").toEqual(ids.map((id) => `/series/${id}`).sort());
  // the figures the owner reads on those tiles: the values and the changes ("8.00%", "2.6544", "−0.0766")
  const secrets = [...new Set(hidden.flatMap((f) => [f.value ?? "", ...(f.text.match(/[+−-]?\d+\.\d{2,}%?/g) ?? [])]))].filter((s) => (s.match(/\d/g) ?? []).length >= 3);
  expect(secrets.length, `figures to look for: ${JSON.stringify(secrets)}`).toBeGreaterThanOrEqual(3);
  const ownerAnswer = await answer();
  for (const s of secrets) expect(ownerAnswer, `the check itself: the owner's answer holds ${s}`).toMatch(alone(s));
  expect(sectionText(ownerAnswer, GROUP), "the check itself: the owner's section holds figures").toMatch(/\d/);
  expect(figuresIn(streamPart(ownerAnswer, GROUP)).length, "the check itself: the owner's stream holds the group's figures").toBeGreaterThan(0);
  expect(rateValues(ownerAnswer).length, "the check itself: the owner's chart rows hold the policy rate").toBeGreaterThan(0);

  // ---- then a viewer ----
  await be("viewer");
  await open(page, GEORGIA);
  const viewerPage = await collect(page);
  const viewerAnswer = await answer();
  expect(viewerAnswer, "the answer is the page").toContain(GROUP);

  // 1. no value. The group's own part of the answer holds no figure at all, in the HTML and in the stream;
  expect.soft(sectionText(viewerAnswer, GROUP), "a viewer's answer: the group's section holds a figure").not.toMatch(/\d/);
  expect.soft(figuresIn(streamPart(viewerAnswer, GROUP)), "a viewer's answer: the group's part of the stream holds a figure").toEqual([]);
  // the chart rows carry no policy rate;
  expect.soft(rateValues(viewerAnswer), "a viewer's answer: chart rows with a policy rate").toEqual([]);
  // and none of the figures the owner read stands anywhere in the answer (one that a shareable tile happens to show
  // too on this day is left out, and named)
  const shareableText = viewerPage.figures.filter((f) => !hidden.some((h) => h.href === f.href)).map((f) => f.text).join(" | ");
  for (const s of secrets) {
    if (alone(s).test(shareableText)) console.log(`D-102: ${s} is also a shareable tile's figure today; not searched for in the whole answer`);
    else expect.soft(viewerAnswer, `a viewer's answer holds the owner's figure ${s}`).not.toMatch(alone(s));
  }

  // 2. no series id but in the empty tile's own link (the record keeps the three tiles on a viewer's page)
  for (const id of ids) {
    expect(viewerAnswer, `the tile's link is there: ${id}`).toContain(`/series/${id}`);
    expect.soft(withoutTileLinks(viewerAnswer, id), `a viewer's answer names ${id} outside its tile's link`).not.toContain(id);
  }

  // 3. no credit line but the footer's one line (the record keeps it on a viewer's page), shown once
  for (const credit of credits) {
    expect.soft(viewerPage.credits.filter((c) => c === `${credit}.`).length, `the footer's line "${credit}."`).toBe(1);
    expect.soft(viewerPage.texts.filter((t) => t.includes(credit)).length, `"${credit}" on a viewer's page, times`).toBe(1);
    expect.soft(withoutFooterLine(viewerAnswer, credit), `a viewer's answer holds "${credit}" outside the footer`).not.toContain(credit);
  }
});
