// SPEC-0017 AC-1703, AC-1704 — what a country page shows, read from the page itself: every figure (label, value,
// note, badge, link), every chart (title, caption, plotted series), every headline with its topic, every credit line,
// every link, and every piece of text. PLAN-0004 T1 read the two OLD pages with it and wrote the committed record
// (tests/fixtures/economy-before.json — a historical record, never written again); e2e/economy.spec.ts reads the new
// pages with it and compares them with that record.
//
// The sample data moves with the calendar (e2e/fake-supabase.ts builds its series back from today), so a figure's
// digits and its month differ from one day to the next. The committed record therefore holds each text's SHAPE —
// `shape()` below: digits, signs and month names replaced by marks — and the exact values are compared side by side,
// old page against new page in the same run, for as long as the old pages existed (economy.spec.ts, until PLAN-0004 T5).
import { expect, type Page } from "@playwright/test";
import { FAKE_URL } from "./fake-supabase";

export type Figure = { group: string; label: string; href: string; value: string | null; stale: boolean; text: string };
export type Chart = { label: string; title: string; caption: string; series: string[]; empty: string | null };
export type Headline = { title: string; href: string; publisher: string; topic: string; published: string };
export type List = { label: string; heading: string; links: { text: string; href: string }[]; empty: string | null; headlines: Headline[] };
export type PageRecord = {
  header: { title: string; description: string };
  figures: Figure[];
  charts: Chart[];
  lists: List[];
  credits: string[];
  seriesLinks: string[];
  links: string[];
  texts: string[];
};

/** The four states of the record: who reads, and whether it is a late day (the fake's `/__fake/economy?late=1`: a
 *  stale Pension Fund tile and no stored Georgia headline). A viewer always meets the tiles hidden from viewers. */
export const STATES = {
  owner: { role: "owner", late: false },
  viewer: { role: "viewer", late: false },
  "owner-late": { role: "owner", late: true },
  "viewer-late": { role: "viewer", late: true },
} as const;
export type StateName = keyof typeof STATES;
export const STATE_NAMES = Object.keys(STATES) as StateName[];

/** The old pages, as the record names them: its keys are the addresses the pages had before the move. */
export const OLD_PAGES = ["/markets/us-economy", "/markets/georgia"] as const;
export type OldPage = (typeof OLD_PAGES)[number];

const post = (path: string) => fetch(`${FAKE_URL}${path}`, { method: "POST" });

/** Puts the fake into a state (and tells the site, so nothing kept from another state is shown). */
export async function enter(state: StateName): Promise<void> {
  await post(`/__fake/economy?late=${STATES[state].late ? 1 : 0}&quiet=1`);
  await post(`/__fake/today?role=${STATES[state].role}`);
}

/** Back to the sample data every other check expects. */
export async function leave(): Promise<void> {
  await post("/__fake/economy?late=0&quiet=1");
  await post("/__fake/today?role=owner");
}

/** Opens a page and waits until its data is in and has stopped changing. */
export async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page.locator("main footer")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("skeleton")).toHaveCount(0, { timeout: 30_000 });
  await page.waitForLoadState("networkidle");
}

/** Everything the open page's <main> shows. */
export async function collect(page: Page): Promise<PageRecord> {
  return page.locator("main").first().evaluate((main) => {
    const sq = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
    // what a reader sees of an element: the text the browser draws. Nothing is folded away on a country page (the owner,
    // 2026-12-25), so an element that is not drawn has no text for a reader, and reads as empty here too.
    const text = (el: Element | null | undefined) => (el ? sq((el as HTMLElement).innerText) : "");
    const all = (root: Element, selector: string) => [...root.querySelectorAll(selector)];
    // the section's row of countries is the menu's, not the page's: it stood above <main> when the record was written
    // and stands in the page title's row since the owner's order of 2026-12-26 ("Economy's countries stand in one row
    // to the right of the page title"). It is read by the menu's own checks, and is no part of this record.
    // Nor is the owner's block "What is happening" (SPEC-0018 step D, PLAN-0014 T7): the old pages had none, a viewer
    // has none, and its words depend on what is stored and on the Generate control's state. It is read by its own
    // checks (e2e/economy.spec.ts "who sees the analysis" and the two after it); everything outside it is still
    // compared whole.
    // Nor are the credits of the pictures (the owner's orders of 2026-12-28: topic photos, D-739, and the photo at the top,
    // D-742): the old pages had no picture of ours, so the record cannot know them; they have checks of their own.
    const PICTURE_CREDITS = '[data-testid="photo-credits"], [data-testid="band-credit"]';
    const inMenu = (el: Element) => el.closest("header nav") !== null || el.closest(`[data-block="analysis"], ${PICTURE_CREDITS}`) !== null;
    // The source a figure of the key line or of the exchange-rate card names. Until 2026-12-26 it was the caption a
    // reader saw beside the tile (an attribute a reader cannot see did not count). Since the owner's order of 2026-12-26 ("sources go in one small line at the end of the page") no caption stands
    // beside such a figure: the group is read from the figure's own mark, and it counts only when a reader can still
    // read that name on the page — in the sources' line, or as a heading — or when, as in the record, the group was
    // never named in words (a group without a visible heading, named only as a part of the page).
    const shownSource = (tile: Element) => {
      const group = tile.getAttribute("data-group") ?? "";
      const readable = sq((main as HTMLElement).innerText).includes(group) || main.querySelector(`section[aria-label="${CSS.escape(group)}"]`) !== null;
      return group && readable ? group : "";
    };

    const figures = all(main, '[data-testid="tile"], [data-testid="key-figure"]').map((el) => {
      const link = el.matches("a") ? el : el.querySelector("a");
      const value = el.querySelector('[data-testid="tile-value"], [data-testid="key-value"]');
      const keyTile = el.closest("[data-group]");
      return {
        // a figure of the key line names the group it comes from itself (SPEC-0018 REQ-1801: the line mixes groups),
        // in words on the page
        group: keyTile ? shownSource(keyTile) : (el.closest("section[aria-label], ul[aria-label]")?.getAttribute("aria-label") ?? ""),
        label: link?.getAttribute("title") ?? "",
        href: link?.getAttribute("href") ?? "",
        value: value ? sq(value.textContent) : null,
        stale: all(el, "*").some((e) => e.children.length === 0 && sq(e.textContent) === "stale"),
        text: text(el),
      };
    });

    const sections = all(main, "section[aria-label]").filter((s) => !inMenu(s));
    const isChart = (s: Element) => Boolean(s.querySelector('[data-slot="card-description"]'));
    const charts = sections.filter(isChart).map((s) => {
      const body = s.querySelector('[data-slot="card-content"]');
      const drawn = body?.querySelector("[data-testid]");
      return {
        label: s.getAttribute("aria-label") ?? "",
        title: text(s.querySelector("h2")),
        caption: text(s.querySelector('[data-slot="card-description"]')),
        // a lines chart names its series in a legend, a bars-and-line chart above each of its two halves
        series: drawn ? all(drawn, "ul li, :scope > p").map(text) : [],
        empty: drawn ? null : text(body),
      };
    });
    const lists = sections
      .filter((s) => !isChart(s) && !s.querySelector('[data-testid="tile"]'))
      .map((s) => ({
        label: s.getAttribute("aria-label") ?? "",
        heading: text(s.querySelector("h2")),
        links: all(s, 'a[href^="/"]').map((a) => ({ text: text(a), href: a.getAttribute("href") ?? "" })),
        empty: s.querySelector("li") ? null : text(s.querySelector(":scope > p")),
        headlines: all(s, "li").map((li) => {
          const a = li.querySelector("a");
          const time = li.querySelector("time");
          const meta = time?.parentElement;
          return {
            title: text(a),
            href: a?.getAttribute("href") ?? "",
            // since D-739 the photo has the place of the outlet's mark (its logo, or its initials), and the mark stands
            // before the outlet's name, in the same element: the mark alone (data-logo) is left out here — its initials
            // are still compared among the page's texts
            publisher: sq([...(meta?.children[0]?.childNodes ?? [])].filter((n) => !(n instanceof Element && n.matches("[data-logo]"))).map((n) => n.textContent).join("")),
            topic: text(meta?.children[1]),
            published: time?.getAttribute("datetime") ?? "",
          };
        }),
      }));

    // every piece of text on the page that is not drawn inside a chart or a sparkline: the text an element holds
    // directly, joined, so it does not matter how the page's code cut a sentence into parts
    const texts: string[] = [];
    for (const el of [main, ...all(main, "*")]) {
      if (el.closest("svg") || inMenu(el) || !(el as HTMLElement).checkVisibility()) continue;
      const own = sq([...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent).join(""));
      if (own) texts.push(own);
    }

    return {
      header: { title: text(main.querySelector("h1")), description: text(main.querySelector("header p")) },
      figures,
      charts,
      lists,
      credits: all(main, "footer p").filter((p) => !inMenu(p)).map(text),
      seriesLinks: [...new Set(all(main, 'a[href^="/series/"]').map((a) => a.getAttribute("href") ?? ""))].sort(),
      links: all(main, "a[href]").filter((a) => !inMenu(a)).map((a) => a.getAttribute("href") ?? "").sort(),
      texts,
    };
  });
}

const MONTHS = /\b(January|February|March|April|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\b/g;
/** A text with what moves with the calendar taken out: "₾10.36bn" → "₾#bn", "▲ +0.45%" → "#%", "Nov 2026" → "Mon #".
 *  A change in points is "#" whether it is "+0.3 pp", "−25 bp" or "n/a": the sample data's yearly series has fixed
 *  years, so its change on the year before turns into "n/a" when the page's window has moved past them. */
export function shapeOf(text: string): string {
  return text
    .replace(MONTHS, "Mon")
    .replace(/[▲▼]\s*/g, "")
    .replace(/[+\-−](?=[$₾]?\d)/g, "")
    .replace(/\d[\d,.]*\d|\d/g, "#")
    .replace(/# ?(pp|bp)\b|\bn\/a(?![\w/])/g, "#")
    .replace(/\s+/g, " ")
    .trim();
}

/** Addresses and a headline's stored time are kept as they are; every other text is reduced to its shape. */
const EXACT = new Set(["href", "published", "seriesLinks", "links"]);
export function shape<T>(value: T, key = ""): T {
  if (EXACT.has(key)) return value;
  if (typeof value === "string") return shapeOf(value) as T;
  if (Array.isArray(value)) return value.map((v) => shape(v, key)) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shape(v, k)])) as T;
  return value;
}

/** A record as a list of items, each one line: what "nothing lost" and "nothing added" count. */
export function items(r: PageRecord): string[] {
  const j = JSON.stringify;
  return [
    `title: ${r.header.title}`,
    `description: ${r.header.description}`,
    `figures in order: ${j(r.figures.map((f) => f.label))}`,
    ...r.figures.map((f) => `figure: ${j(f)}`),
    `charts in order: ${j(r.charts.map((c) => c.title))}`,
    ...r.charts.map((c) => `chart: ${j(c)}`),
    ...r.lists.flatMap((l) => [
      `list: ${j({ label: l.label, heading: l.heading, empty: l.empty })}`,
      ...l.links.map((a) => `list link: ${j([l.label, a])}`),
      `headlines in order: ${j([l.label, l.headlines.map((h) => h.title)])}`,
      ...l.headlines.map((h) => `headline: ${j([l.label, h])}`),
    ]),
    ...r.credits.map((c) => `credit: ${c}`),
    ...r.seriesLinks.map((h) => `series link: ${h}`),
    ...r.links.map((h) => `link: ${h}`),
    ...r.texts.map((t) => `text: ${t}`),
  ];
}

/** The items of `a` that `b` does not hold (an item shown twice must be there twice). */
export function missing(a: string[], b: string[]): string[] {
  const left = new Map<string, number>();
  for (const x of b) left.set(x, (left.get(x) ?? 0) + 1);
  const out: string[] = [];
  for (const x of a) {
    const n = left.get(x) ?? 0;
    if (n > 0) left.set(x, n - 1);
    else out.push(x);
  }
  return out;
}

/** The figures of the key line, in order: the titles of what stands in the page's first block. */
export function keyLine(page: Page): Promise<string[]> {
  return page.locator('main [data-block="key"]').locator('[data-testid="tile"], [data-testid="key-figure"] a').evaluateAll((els) => els.map((e) => e.getAttribute("title") ?? ""));
}

/** The record with its figures in the page's order: those of the key line first, in the key
 *  line's order, then the others in the order the record has them. Nothing else of the record is changed. */
export function keyFirst(r: PageRecord, key: string[]): PageRecord {
  const first = key.flatMap((label) => r.figures.filter((f) => f.label === label));
  return { ...r, figures: [...first, ...r.figures.filter((f) => !first.includes(f))] };
}

/** The only things a new page may hold that the old page did not (SPEC-0017 REQ-1704, REQ-1705; SPEC-0018 AC-1801):
 *  the block headings, the two plain lines, and the one link of the empty news line — which reads "No country news in
 *  the last 30 days" and leads to News since PLAN-0005 T10 (it was "No country news yet", "Markets → News"): the one
 *  text AC-1801 names as changed. A viewer's page has the sentence without the link. */
export const ALLOWED_NEW = [
  "text: Important news",
  "text: Calendar",
  "text: No calendar yet",
  "text: No country news in the last # days", // as the comparison reads it: a number is "#" (shapeOf)
  "text: News",
  "link: /news/global",
];

// ---- The owner's order of 2026-12-26, COUNTRY PAGES: "Nothing the pages show today may be lost: every figure, chart,
// date, "stale" mark, link to the series page and source stays." The record is still compared whole, item by item; the
// functions below are the ONLY differences allowed, each one named by SPEC-0018 AC-1801 as reopened or by a sentence of
// the order, and each as narrow as it can be made. The record itself is not edited. ----

/** The one figure the order adds: "exchange rates in one card one third (Georgia: dollar, euro, pound)" (AC-1801, 5). */
export const ADDED_RATE = "/series/NBGGELGBP";

/** What a new page may hold beyond ALLOWED_NEW: the heading of the exchange-rate card (AC-1801, 3). */
export const NEW_CARD_HEADINGS = ["text: Exchange rates"];

/** The page as read, without the added rate: its figure, its two links and the pieces of text of its row (`rateTexts`:
 *  read from that row on the page, as shapes). Whether the rate is there, and whose it is, is checked on its own. */
export function withoutAddedRate(now: PageRecord, rateTexts: string[]): PageRecord {
  return {
    ...now,
    figures: now.figures.filter((f) => f.href !== ADDED_RATE),
    seriesLinks: now.seriesLinks.filter((h) => h !== ADDED_RATE),
    links: missing(now.links, [ADDED_RATE]),
    texts: missing(now.texts, rateTexts),
  };
}

/** The record as the new template shows it. Two differences, and no other:
 *  (a) "No long description under a page title": the description line is gone.
 *  (b) "sources go in one small line at the end of the page": a heading that only named the source of a group
 *      ("Geostat") is gone where that group has no card left — its figures stand in the key line or the exchange-rate
 *      card — AND ONLY IF a credit line on the page still names that source; where none does, the heading stays in the
 *      record and is reported as lost.
 *  Every figure with its group, value, changes, date and "stale" mark, every link, chart, caption, headline and credit
 *  line of the record is compared as before. */
export function inTheNewTemplate(record: PageRecord, now: PageRecord): PageRecord {
  const groups = [...new Set(record.figures.map((f) => f.group))];
  const headingsGone = groups.filter((g) => record.texts.includes(g) && !now.texts.includes(g) && now.credits.some((c) => c.includes(g)));
  // the one fact the description alone held — which topics the page's news shows — must still be on the page: as the
  // small line under the news heading (review of the template, C5), so the record expects that line in its place
  const topics = /topics only/.test(record.header.description) ? [topicsLine()] : [];
  return {
    ...record,
    header: { ...record.header, description: "" },
    texts: [...missing(record.texts, [record.header.description, ...headingsGone]), ...topics],
  };
}
/** "Economy & finance and Banking only": the line under the news heading of a page that shows some topics only. */
export const topicsLine = (): string => `${TOPICS_SHOWN.join(" and ")} only`;

/** Headings that existed only for the fold, which the owner had taken away on 2026-12-25. The old page had neither:
 *  the record names no such text, and no country page may show one. */
export const GONE_WITH_THE_FOLD = ["More data", "More for this country"];

/** Pages that moved after the record was written (SPEC-0018 REQ-1817): the record names the address the page had then. */
const MOVED_SINCE: Record<string, string> = {
  "/markets/news?region=georgia": "/news/georgia",
  // one heading renamed on the owner's word of 2026-12-25: under "Important news" the old one read as a double
  // heading. The record keeps the old words; the page must show the new ones exactly where the old ones stood.
  "Latest Georgia news": "More Georgia news",
};
/** Georgia's page since step C (PLAN-0013 T7; AC-1810): its news shows two of the four topics, so of the record's five
 *  headlines the two of the other topics are gone and the next two of the stored ones (SAMPLE_GEORGIA of the fake: the
 *  sixth and the eighth, by hand here) stand after the rest; the description says two topics; and the empty line is the
 *  one every country has. The record itself is not edited, and nothing else of it is changed here. The two times are on
 *  the record's clock: its first headline is of 10:00 on 29 November, and each next one is 83 minutes older. */
const TOPICS_SHOWN = ["Economy & finance", "Banking"];
const NEXT_HEADLINES: Headline[] = [
  { title: "Sample: ინფლაცია ნოემბერში შემცირდა", href: "https://example.test/georgia/6", publisher: "Netgazeti", topic: "Economy & finance", published: "2026-11-29T03:05:00.000Z" },
  { title: "Sample: Tbilisi hosts a regional investment forum", href: "https://example.test/georgia/8", publisher: "Sample Agency", topic: "Economy & finance", published: "2026-11-29T00:19:00.000Z" },
];
const REWORDED: Record<string, string> = {
  "Georgia news is not available to viewers yet.": "No country news in the last # days",
  "No Georgia news has been loaded yet.": "No country news in the last # days",
};
const reworded = (s: string) => REWORDED[s] ?? s.replace("shows four topics only: Economy & finance, Banking, Politics, Business.", "shows two topics only: Economy & finance, Banking.");
/** The pieces of text one headline puts on the page: the outlet's initials, the title, the outlet, the topic, the date. */
const INITIALS: Record<string, string> = { Netgazeti: "NE", "Forbes Georgia": "FG", "Sample Agency": "SA" };
const textsOf = (h: Headline) => [INITIALS[h.publisher], h.title, h.publisher, h.topic, "Mon #, #"];
export function withTwoTopics(r: PageRecord): PageRecord {
  const all = r.lists.flatMap((l) => l.headlines);
  const gone = all.filter((h) => !TOPICS_SHOWN.includes(h.topic));
  const come = all.length ? NEXT_HEADLINES : [];
  return {
    ...r,
    header: { ...r.header, description: reworded(r.header.description) },
    lists: r.lists.map((l) => ({ ...l, empty: l.empty && reworded(l.empty), headlines: [...l.headlines.filter((h) => !gone.includes(h)), ...come] })),
    links: [...missing(r.links, gone.map((h) => h.href)), ...come.map((h) => h.href)],
    texts: [...missing(r.texts, gone.flatMap(textsOf)).map(reworded), ...come.flatMap(textsOf)],
  };
}
/** A page's headlines on the record's clock. The sample headlines move with the calendar since the page has a window, so
 *  all of them are moved by one step, the one that puts the page's first at the stored time of the record's first: each
 *  other's time is then compared with the record's own (to the minute). A page or a record without headlines stays. */
export function onRecordsClock(r: PageRecord, record: PageRecord): PageRecord {
  const first = (x: PageRecord) => Date.parse(x.lists.flatMap((l) => l.headlines)[0]?.published ?? "");
  const step = first(record) - first(r);
  if (Number.isNaN(step)) return r;
  const moved = (published: string) => (Number.isNaN(Date.parse(published)) ? published : new Date(Math.round((Date.parse(published) + step) / 60_000) * 60_000).toISOString());
  return { ...r, lists: r.lists.map((l) => ({ ...l, headlines: l.headlines.map((h) => ({ ...h, published: moved(h.published) })) })) };
}

/** The record with the addresses its links have today, and the one renamed heading; nothing else of it is changed. */
export function withTodaysAddresses<T>(value: T): T {
  if (typeof value === "string") return (MOVED_SINCE[value] ?? value) as T;
  if (Array.isArray(value)) return value.map((v) => withTodaysAddresses(v)) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withTodaysAddresses(v)])) as T;
  return value;
}
