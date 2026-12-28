// SPEC-0021 REQ-2102, REQ-2105, REQ-2106: the one rule that sends a stored headline to News → Global, News →
// Investing, the AI tab, or to none of them ("left out": advice, events, notices). Plain keyword rules on the title, no
// model; the words are in lib/investing-news.json (one list for the site and its tests). The split is made when the
// page is drawn: nothing stored is changed. The steps are tried in the spec's order and the first match decides.
import { isAiHeadline } from "./ai-news";
import words from "./investing-news.json";
import { KINDS, NO_TOPIC } from "./news-category";
import { newsTopic, type NewsTopic } from "./news-topic";
import { plainText, shownTitle } from "./shown-title";

export type InvestingKind = (typeof KINDS)[number]["name"];
/** What Global shows of a headline: the topic its words show (lib/news-topic.ts), or none. */
export type GlobalTopic = NewsTopic | typeof NO_TOPIC.name;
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
// The three topics of News before SPEC-0021, in their fixed order. They say only WHERE a headline stands; the topic Global
// shows is lib/news-topic.ts's.
const ECONOMY =
  /\b(?:fed|fomc|powell|central bank|ecb|boj|bank of (?:england|japan|canada)|rate (?:cut|hike|decision)s?|interest rates?|inflation|cpi|pce|jobs report|payrolls?|unemployment|jobless|gdp|recession|economy|economic|tariffs?|trade (?:war|deal)|treasury secretary|deficit|debt ceiling|white house|congress|budget)\b/i;
const MARKETS =
  /\b(?:stocks?|shares|equit(?:y|ies)|s&p|nasdaq|dow|russell|index|indices|futures|yields?|treasur(?:y|ies)|bonds?|dollar|currenc(?:y|ies)|forex|yen|euro|oil|crude|brent|gold|silver|copper|commodit(?:y|ies)|bitcoin|crypto|ether|rally|sell-?off|wall street|investors?|traders?|market)\b/i;
const COMPANIES =
  /\b(?:earnings|revenue|profit|quarter(?:ly)?|guidance|ceo|ipo|merger|acquisition|acquires?|deal|buyout|layoffs?|apple|microsoft|nvidia|amazon|alphabet|google|meta|tesla|netflix|openai|boeing|intel|amd|walmart|jpmorgan|goldman|startup|company|companies|inc\.?|corp\.?)\b/i;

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
    return { tab: "global", topic: newsTopic(title) ?? NO_TOPIC.name };
  }
  return LEFT_OUT.test(title) ? { tab: "left-out" } : { tab: "investing", kind: found };
}

type Titled = { title: string; source_id: string; published_at: string };
type Item = Titled & { link: string; publisher: string };

/** The form two titles are compared in: lower case, without punctuation or a trailing "- Publisher". */
export function titleKey(title: string, publisher: string): string {
  return plainText(shownTitle(title, publisher));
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
