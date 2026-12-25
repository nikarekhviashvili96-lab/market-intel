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
 *  stale Pension Fund tile — gone from the page since D-096, see REMOVED_SINCE — and no stored Georgia headline). A
 *  viewer always meets the tiles hidden from viewers. */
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
    // what a reader sees of an element; of one inside the closed "More data" (SPEC-0018 REQ-1801), which the browser
    // does not draw and so gives no drawn text for, the text it holds — so a page is read whole, open or closed
    // Only there: an element that is not drawn for another reason (hidden by a style, say) has no text for a reader,
    // and reads as empty here too.
    const text = (el: Element | null | undefined) => (el ? sq((el as HTMLElement).innerText || (el.closest("details:not([open])") ? el.textContent : "")) : "");
    const all = (root: Element, selector: string) => [...root.querySelectorAll(selector)];
    // the source a tile of the key line names: the caption a reader sees beside it, and nothing when no caption is
    // drawn — an attribute a reader cannot see does not count (the old page named the source in a visible heading)
    const shownSource = (tile: Element) => {
      const caption = tile.querySelector('[data-testid="tile-source"]') as HTMLElement | null;
      return caption && caption.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && caption.getClientRects().length > 0 ? sq(caption.innerText) : "";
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

    const sections = all(main, "section[aria-label]");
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
            publisher: text(meta?.children[0]),
            topic: text(meta?.children[1]),
            published: time?.getAttribute("datetime") ?? "",
          };
        }),
      }));

    // every piece of text on the page that is not drawn inside a chart or a sparkline: the text an element holds
    // directly, joined, so it does not matter how the page's code cut a sentence into parts
    const texts: string[] = [];
    for (const el of [main, ...all(main, "*")]) {
      if (el.closest("svg") || !(el as HTMLElement).checkVisibility()) continue;
      const own = sq([...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent).join(""));
      if (own) texts.push(own);
    }

    return {
      header: { title: text(main.querySelector("h1")), description: text(main.querySelector("header p")) },
      figures,
      charts,
      lists,
      credits: all(main, "footer p").map(text),
      seriesLinks: [...new Set(all(main, 'a[href^="/series/"]').map((a) => a.getAttribute("href") ?? ""))].sort(),
      links: all(main, "a[href]").map((a) => a.getAttribute("href") ?? "").sort(),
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

/** Opens "More data" as a reader does — one click on its line — so that everything the page holds is on screen
 *  (SPEC-0018 REQ-1801: it is closed when the page opens). */
export async function openMore(page: Page): Promise<void> {
  const more = page.locator('main details[data-block="more-data"]');
  await expect(more, '"More data" is closed on arrival').toHaveJSProperty("open", false);
  await more.locator("summary").click();
  await expect(more).toHaveJSProperty("open", true);
  await page.waitForLoadState("networkidle");
}

/** The figures of the key line, in order: the titles of what stands in the page's first block. */
export function keyLine(page: Page): Promise<string[]> {
  return page.locator('main [data-block="key"]').locator('[data-testid="tile"], [data-testid="key-figure"] a').evaluateAll((els) => els.map((e) => e.getAttribute("title") ?? ""));
}

/** The record with its figures in the new page order (SPEC-0018 REQ-1801): those of the key line first, in the key
 *  line's order, then the others in the order the record has them. Nothing else of the record is changed. */
export function keyFirst(r: PageRecord, key: string[]): PageRecord {
  const first = key.flatMap((label) => r.figures.filter((f) => f.label === label));
  return { ...r, figures: [...first, ...r.figures.filter((f) => !first.includes(f))] };
}

/** The only things a new page may hold that the old page did not (SPEC-0017 REQ-1704, REQ-1705; SPEC-0018 AC-1801):
 *  the "More data" line, the block headings, the two plain lines, and the one link of the empty news line — which
 *  reads "No country news in the last 30 days" and leads to News since PLAN-0005 T10 (it was "No country news yet",
 *  "Markets → News"): the one text AC-1801 names as changed. A viewer's page has the sentence without the link.
 *  "More for this country" is not among them since D-096: no country has anything under it, so the heading must not stand. */
export const ALLOWED_NEW = [
  "text: Important news",
  "text: More data",
  "text: Calendar",
  "text: No calendar yet",
  "text: No country news in the last # days", // as the comparison reads it: a number is "#" (shapeOf)
  "text: News",
  "link: /news/global",
];

/** Pages that moved after the record was written (SPEC-0018 REQ-1817): the record names the address the page had then. */
const MOVED_SINCE: Record<string, string> = {
  "/markets/news?region=georgia": "/news/georgia",
  // one heading renamed on the owner's word of 2026-12-25: under "Important news" the old one read as a double
  // heading. The record keeps the old words; the page must show the new ones exactly where the old ones stood.
  "Latest Georgia news": "More Georgia news",
};
/** The record with the addresses its links have today, and the one renamed heading; nothing else of it is changed. */
export function withTodaysAddresses<T>(value: T): T {
  if (typeof value === "string") return (MOVED_SINCE[value] ?? value) as T;
  if (Array.isArray(value)) return value.map((v) => withTodaysAddresses(v)) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withTodaysAddresses(v)])) as T;
  return value;
}

/** What the owner took out of Georgia's page on 2026-12-25 (D-096: "take the Pension Fund out completely"): the group
 *  with its heading, five figures and one chart, its credit line, its series' links and its words in the description —
 *  written out as the record has them (shapes: shapeOf). `texts`: what a figure's tile holds, piece by piece, beside
 *  its label. Nothing else may be missing from the page, and none of this may be on it. */
const PORTFOLIO_TILE = ["#%", "Mon #, #", "#M", "#%", "", "p.a.", "#%", "", "#Y"];
export const REMOVED_SINCE = {
  page: "/markets/georgia" as OldPage,
  group: "Pension Fund of Georgia",
  figures: [
    { label: "Pension Fund net assets", href: "/series/PFGNAV", texts: ["₾#bn", "Mon #, #", "#M", "#%", "", "#Y", "#%", "", "#Y"] },
    { label: "Conservative portfolio, YTD", href: "/series/PFGUNITCONS", texts: PORTFOLIO_TILE },
    { label: "Balanced portfolio, YTD", href: "/series/PFGUNITBAL", texts: PORTFOLIO_TILE },
    { label: "Dynamic portfolio, YTD", href: "/series/PFGUNITDYN", texts: PORTFOLIO_TILE },
    { label: "Pension participants", href: "/series/PFGPARTICIPANTS", texts: ["#M", "Mon #", "#M", "#K", "", "#Y", "#K", "", "#Y"] },
  ],
  chart: {
    label: "The three pension portfolios",
    title: "Unit price of each pension portfolio",
    caption:
      "Lari per unit, each portfolio starting at # (Conservative on Mon #, #; Balanced and Dynamic on Mon #, #); weekly, as the fund publishes it. Returns on the tiles are worked out here from these prices, so they can differ slightly from the fund's own monthly figures. Latest: Mon #, #.",
    series: ["Conservative", "Balanced", "Dynamic"],
    empty: null,
  } satisfies Chart,
  credit: "Sample: Pension Fund of Georgia.",
  description: { old: ", the Pension Fund of Georgia and the latest Georgia news.", now: " and the latest Georgia news." },
};

/** `all` without each of `gone`, once. Throws when one of them is not there: the list names only what the record holds. */
function without<T>(all: T[], gone: T[], what: string): T[] {
  const rest = [...all];
  for (const g of gone) {
    const at = rest.findIndex((x) => JSON.stringify(x) === JSON.stringify(g));
    if (at < 0) throw new Error(`REMOVED_SINCE names a ${what} that is not in the record: ${JSON.stringify(g)}`);
    rest.splice(at, 1);
  }
  return rest;
}

/** The record of the page REMOVED_SINCE names as it is expected today: without exactly the things listed there. */
export function withoutRemoved(r: PageRecord): PageRecord {
  const { group, figures, chart, credit, description } = REMOVED_SINCE;
  const gone = figures.map(({ label, href }) => {
    const f = r.figures.find((x) => x.group === group && x.label === label && x.href === href);
    if (!f) throw new Error(`REMOVED_SINCE names a figure that is not in the record: ${label}`);
    return f;
  });
  const words = r.header.description.replace(description.old, description.now);
  const hrefs = figures.map((f) => f.href);
  const texts = [
    r.header.description,
    group,
    // (the record's late day has one of these figures stale: its mark goes with its tile)
    ...figures.flatMap((f, i) => [f.label, ...(gone[i].stale ? ["stale"] : []), ...f.texts]),
    chart.title,
    chart.caption,
    ...chart.series,
    credit,
  ];
  return {
    ...r,
    header: { ...r.header, description: words },
    figures: without(r.figures, gone, "figure"),
    charts: without(r.charts, [chart], "chart"),
    credits: without(r.credits, [credit], "credit line"),
    seriesLinks: without(r.seriesLinks, hrefs, "series link"),
    links: without(r.links, hrefs, "link"),
    texts: [...without(r.texts, texts, "text"), words],
  };
}
