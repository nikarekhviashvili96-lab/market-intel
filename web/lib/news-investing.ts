// SPEC-0021 REQ-2102, REQ-2105, REQ-2106: the one rule that sends a stored headline to News → Global, News →
// Investing, the AI tab, or to none of them ("left out": advice, events, notices). Plain keyword rules on the title, no
// model; the words are in lib/investing-news.json (one list for the site and its tests). The split is made when the
// page is drawn: nothing stored is changed. The steps are tried in the spec's order and the first match decides.
import { isAiHeadline } from "./ai-news";
import words from "./investing-news.json";
import { CATEGORIES } from "./news-category";

/** The four kinds of story, in the owner's order, in the colours Georgia's four topics use (design/DESIGN.md). */
export const KINDS = [
  { name: "Deals & IPOs", color: "var(--chart-1)" },
  { name: "Banks & funds", color: "var(--chart-2)" },
  { name: "Markets", color: "var(--chart-3)" },
  { name: "Company news", color: "var(--cat-4)" },
] as const;

export type InvestingKind = (typeof KINDS)[number]["name"];
export type GlobalTopic = "Economy & policy" | "Other";
export type Place =
  | { tab: "global"; topic: GlobalTopic }
  | { tab: "investing"; kind: InvestingKind }
  | { tab: "ai" }
  | { tab: "left-out" }
  | { tab: "none" };

const FINNHUB = "finnhub";
const anyOf = (list: readonly string[], flags = "i") => new RegExp(`\\b(?:${list.join("|")})\\b`, flags);
const DEAL = anyOf(words.deal);
const NOT_DEAL = anyOf(words.not_deal, "gi");
const BANK = anyOf(words.bank);
const NOT_BANK = anyOf(words.not_bank, "gi");
const MARKET = anyOf(words.market);
const MOVE = anyOf(words.move);
const LEFT_OUT = anyOf([...words.left_out, ...words.lifestyle]);
const FEEDS = new Map<string, string>(Object.entries(words.feeds));
const topic = (name: (typeof CATEGORIES)[number]["name"]) => CATEGORIES.find((c) => c.name === name)!.rule;
const ECONOMY = topic("Economy & policy");
const MARKETS = topic("Markets");
const COMPANIES = topic("Companies");

/** Steps 1–7: the kind of story, "economy" for step 5, or null for step 8. */
function step(title: string, specialist: boolean): InvestingKind | "economy" | null {
  if (DEAL.test(title.replace(NOT_DEAL, " "))) return "Deals & IPOs";
  if (BANK.test(title.replace(NOT_BANK, " "))) return "Banks & funds";
  if (specialist) return MARKETS.test(title) ? "Markets" : "Banks & funds";
  if (MARKET.test(title) && MOVE.test(title)) return "Markets";
  if (ECONOMY.test(title)) return "economy";
  if (MARKETS.test(title)) return "Markets";
  if (COMPANIES.test(title)) return "Company news";
  return null;
}

/** Where a headline is shown. Global holds Finnhub's headlines only (SPEC-0021 §3): a new feed's title about the
 *  economy, or one that matches nothing, is shown nowhere. */
export function placeOf(title: string, sourceId: string): Place {
  const feed = FEEDS.get(sourceId);
  if (!feed) return { tab: "none" };
  const finnhub = sourceId === FINNHUB;
  if (finnhub && isAiHeadline(title)) return { tab: "ai" };
  const found = step(title, feed === "specialist");
  if (found === "economy" || found === null) {
    if (!finnhub) return { tab: "none" };
    return { tab: "global", topic: found === "economy" ? "Economy & policy" : "Other" };
  }
  return LEFT_OUT.test(title) ? { tab: "left-out" } : { tab: "investing", kind: found };
}

type Titled = { title: string; source_id: string; published_at: string };
type Item = Titled & { link: string; publisher: string };

/** The form two titles are compared in: lower case, without punctuation or a trailing "- Publisher". */
export function titleKey(title: string, publisher: string): string {
  const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
  const own = /^(.*\S)\s+[-–—|]\s+(.+)$/u.exec(title.trim());
  return plain(own && plain(own[2]) === plain(publisher) ? own[1] : title);
}

/** REQ-2106: of two items with the same title only the older stays, in the place it has in the list. */
export function oneCardPerTitle<T extends Item>(items: readonly T[]): T[] {
  const oldest = new Map<string, T>();
  for (const it of items) {
    const same = titleKey(it.title, it.publisher);
    const kept = oldest.get(same);
    if (same && (!kept || it.published_at < kept.published_at)) oldest.set(same, it);
  }
  return items.filter((it) => {
    const same = titleKey(it.title, it.publisher);
    return !same || oldest.get(same) === it;
  });
}

const WEEK = 7 * 86_400_000;

/** REQ-2105: how many of these headlines were left out in the 7 days before `now`. */
export function countLeftOut(items: readonly Titled[], now: Date): number {
  return items.filter((it) => now.getTime() - Date.parse(it.published_at) <= WEEK && placeOf(it.title, it.source_id).tab === "left-out").length;
}

export type Split<T> = {
  global: (T & { label: GlobalTopic })[];
  investing: (T & { label: InvestingKind })[];
  /** The same number for both tabs: every headline left out in the last 7 days. */
  leftOut: number;
};

/** The stored items split between the two tabs, newest first. `finnhub`: Finnhub's headlines; `feeds`: the items of
 *  Investing's own feeds. One card per link; under Investing also one per title, and no title that Global or the AI tab
 *  already shows. */
export function splitNews<T extends Item>(finnhub: readonly T[], feeds: readonly T[], now: Date): Split<T> {
  const links = new Set<string>();
  const all = [...finnhub, ...feeds]
    .filter((it) => !links.has(it.link) && links.add(it.link))
    .sort((a, b) => b.published_at.localeCompare(a.published_at));
  const elsewhere = new Set<string>();
  const global: Split<T>["global"] = [];
  const investing: Split<T>["investing"] = [];
  for (const it of all) {
    const place = placeOf(it.title, it.source_id);
    if (place.tab === "global") global.push({ ...it, label: place.topic });
    if (place.tab === "investing") investing.push({ ...it, label: place.kind });
    if (place.tab === "global" || place.tab === "ai") elsewhere.add(titleKey(it.title, it.publisher));
  }
  return {
    global,
    investing: oneCardPerTitle(investing).filter((it) => !elsewhere.has(titleKey(it.title, it.publisher))),
    leftOut: countLeftOut(all, now),
  };
}
