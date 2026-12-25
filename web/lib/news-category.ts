// News categories (D-040, owner 2026-12-08): each headline gets one topic from plain keyword rules, no model. The
// rules are tried in order and the first match wins; a headline that matches none is "Other". Finnhub's own category
// ("top news", "business") says almost nothing, so the page shows this one instead. Each topic keeps its colour
// whatever the counts (a colour follows the topic, never its rank); the three hues passed the dataviz palette check in
// both themes on 2026-12-08, and "Other" is grey.

import { AI_TOPICS } from "./ai-news";

export const CATEGORIES = [
  {
    name: "Economy & policy",
    color: "var(--chart-2)",
    rule: /\b(?:fed|fomc|powell|central bank|ecb|boj|bank of (?:england|japan|canada)|rate (?:cut|hike|decision)s?|interest rates?|inflation|cpi|pce|jobs report|payrolls?|unemployment|jobless|gdp|recession|economy|economic|tariffs?|trade (?:war|deal)|treasury secretary|deficit|debt ceiling|white house|congress|budget)\b/i,
  },
  {
    name: "Markets",
    color: "var(--chart-1)",
    rule: /\b(?:stocks?|shares|equit(?:y|ies)|s&p|nasdaq|dow|russell|index|indices|futures|yields?|treasur(?:y|ies)|bonds?|dollar|currenc(?:y|ies)|forex|yen|euro|oil|crude|brent|gold|silver|copper|commodit(?:y|ies)|bitcoin|crypto|ether|rally|sell-?off|wall street|investors?|traders?|market)\b/i,
  },
  {
    name: "Companies",
    color: "var(--chart-3)",
    rule: /\b(?:earnings|revenue|profit|quarter(?:ly)?|guidance|ceo|ipo|merger|acquisition|acquires?|deal|buyout|layoffs?|apple|microsoft|nvidia|amazon|alphabet|google|meta|tesla|netflix|openai|boeing|intel|amd|walmart|jpmorgan|goldman|startup|company|companies|inc\.?|corp\.?)\b/i,
  },
] as const;

export const OTHER = { name: "Other", color: "var(--cat-other)" } as const;

// SPEC-0012 REQ-1206: Georgia's headlines (English and Georgian) get one of four topics by the same kind of rule. A
// Georgian word carries its case as a suffix and JavaScript's \b sees no word edge beside a Georgian letter, so each
// Georgian stem must start a word (no letter before it) and may end anywhere. Economy & finance is tried first so the
// National Bank of Georgia counts as policy, not banking. Colours: the first four DESIGN.md allocation slots (--chart-1…4 = --cat-1…4; SPEC-0016 REQ-1618: five at most, then Other in grey),
// each named in the donut's legend, so no colour is the only cue.
const ka = (stems: string[]) => new RegExp(`(?<!\\p{L})(?:${stems.join("|")})`, "u");

export const GEORGIA_CATEGORIES = [
  {
    name: "Economy & finance",
    color: "var(--chart-2)",
    rules: [
      /\b(?:econom(?:y|ic|ics|ies|ists?)|inflation(?:ary)?|gdp|budget(?:s|ary)?|tax(?:es|ation|payers?)?|lari|gel|exchange rate|national bank|nbg|central bank|imf|world bank|export(?:s|ed|ers?)?|import(?:s|ed|ers?)?|trad(?:e|ers?|ing)|tariffs?|investments?|investors?|crypto|bonds?|stock exchange|financ(?:e|es|ial|ing)|pensions?|pensioners?|tourism|tourists?|passengers)\b/i,
      ka(["ეკონომიკ", "ინფლაცი", "მშპ", "ბიუჯეტ", "გადასახად", "ლარის", "ლარი", "ეროვნულ(?:ი|მა)? ბანკ", "ექსპორტ",
        "იმპორტ", "ინვესტიცი", "ინვესტორ", "ფინანს", "კრიპტო", "საპენსიო", "ტურიზმ", "ტურისტ", "ვალუტ"]),
    ],
  },
  {
    name: "Banking",
    color: "var(--chart-3)",
    rules: [
      /\b(?:banks?|banking|tbc|lion finance|liberty bank|basisbank|credo|loans?|mortgages?|deposits?|microfinance)\b/i,
      ka(["ბანკ", "თიბისი", "სესხ", "იპოთეკ", "დეპოზიტ", "მიკროსაფინანსო"]),
    ],
  },
  {
    name: "Politics",
    color: "var(--chart-1)",
    rules: [
      /\b(?:parliament(?:ary)?|government|minist(?:er|ry)|prime minister|pm|president|georgian dream|gd|opposition|elections?|protests?|protesters|courts?|eu|european union|nato|sanctions?|sanctioned|laws?|bills?|police|arrest(?:ed|s)?|detain(?:ed|s)?|politic(?:s|al)|party|speaker|fm|kremlin|russia|occupation|human rights|constitutional|diplomat(?:s|ic)?|ambassador)\b/i,
      ka(["პარლამენტ", "მთავრობ", "მინისტრ", "პრემიერ", "პრეზიდენტ", "ოცნებ", "ოპოზიცი", "არჩევნ", "პროტესტ",
        "სასამართლ", "ევროკავშირ", "ნატო", "სანქცი", "კანონ", "პოლიცი", "დააკავ", "დაკავ", "პოლიტიკ", "პარტი",
        "სპიკერ", "რუსეთ", "ელჩ", "პროკურორ", "ბრალდებ"]),
    ],
  },
  {
    name: "Business",
    color: "var(--cat-4)",
    rules: [
      /\b(?:compan(?:y|ies)|business(?:es)?|ceo|startups?|profits?|revenues?|airlines?|airways|cargo|retail(?:er)?|brands?|mergers?|acquisitions?|deals?|markets?|telecom|hotels?|awards?|ai)\b/i,
      ka(["კომპანი", "ბიზნეს", "სტარტაპ", "მოგებ", "შემოსავალ", "ბრენდ", "სასტუმრო", "ავიაკომპანი", "ბაზარ"]),
    ],
  },
] as const;

/** SPEC-0021 REQ-2101: News → Investing's four kinds of story, in the owner's order, in the four colours of Georgia's
 *  topics. Which headline is which kind is decided by placeOf (lib/news-investing.ts), not by a rule of this file. */
export const KINDS = [
  { name: "Deals & IPOs", color: "var(--chart-2)" },
  { name: "Banks & funds", color: "var(--chart-3)" },
  { name: "Markets", color: "var(--chart-1)" },
  { name: "Company news", color: "var(--cat-4)" },
] as const;

export type Region = "global" | "investing" | "georgia" | "ai";
export type CategoryName =
  | (typeof CATEGORIES)[number]["name"]
  | (typeof GEORGIA_CATEGORIES)[number]["name"]
  | (typeof AI_TOPICS)[number]["name"]
  | (typeof KINDS)[number]["name"]
  | typeof OTHER.name;

type Topic = { name: CategoryName; color: string; test: (headline: string) => boolean };

// SPEC-0013: the AI tab's topics are matched in lib/ai-news.ts's order (policy first) but shown in the owner's order.
const AI_SHOWN = ["Models & labs", "AI stocks & capex", "AI in finance", "Policy & regulation"] as const;
const AI_MATCH: Topic[] = AI_TOPICS.map((c) => ({ name: c.name, color: c.color, test: (h: string) => c.rule.test(h) }));

const TOPICS: Record<Region, Topic[]> = {
  global: CATEGORIES.map((c) => ({ name: c.name, color: c.color, test: (h: string) => c.rule.test(h) })),
  investing: KINDS.map((k) => ({ name: k.name, color: k.color, test: () => false })), // the item brings its kind
  georgia: GEORGIA_CATEGORIES.map((c) => ({
    name: c.name,
    color: c.color,
    test: (h: string) => c.rules.some((r) => r.test(h)),
  })),
  ai: AI_SHOWN.map((name) => AI_MATCH.find((t) => t.name === name)!),
};

export function categorize(headline: string, region: Region = "global"): CategoryName {
  const order = region === "ai" ? AI_MATCH : TOPICS[region];
  return order.find((c) => c.test(headline))?.name ?? OTHER.name;
}

/** Owner, 2026-12-20: Georgia's pages show only the four topics of GEORGIA_CATEGORIES. An item whose headline matches
 *  none of them is left out of the list and of every count (the donut, the chips, the outlets). Display only: the
 *  item stays stored, and News → Global, AI and the Radar do not use this. */
export function onGeorgiaTopics<T extends { title: string }>(items: readonly T[]): T[] {
  return items.filter((it) => categorize(it.title, "georgia") !== OTHER.name);
}

/** The one line the Georgia pages' descriptions carry about it. */
export const GEORGIA_TOPICS_NOTE = `Shows four topics only: ${GEORGIA_CATEGORIES.map((c) => c.name).join(", ")}.`;

// SPEC-0013: an AI lab's own post that names no other topic is about its models and research.
const AI_LABS = new Set(["openai", "deepmind", "googleai", "mistral", "nvidia"]);

/** A stored item's topic: its headline's, and on the AI tab a lab's own post defaults to "Models & labs". */
export function categorizeItem(item: { title: string; source_id: string }, region: Region = "global"): CategoryName {
  const c = categorize(item.title, region);
  return region === "ai" && c === OTHER.name && AI_LABS.has(item.source_id) ? "Models & labs" : c;
}

/** How many headlines fall in each category, in the fixed category order, "Other" last; empty ones left out. */
export function categoryCounts(
  headlines: string[],
  region: Region = "global",
): { name: CategoryName; color: string; count: number }[] {
  return labelCounts(headlines.map((h) => categorize(h, region)), region);
}

/** The same counts from topics already given (categorizeItem). */
export function labelCounts(labels: CategoryName[], region: Region = "global"): { name: CategoryName; color: string; count: number }[] {
  const counts = new Map<CategoryName, number>();
  for (const c of labels) counts.set(c, (counts.get(c) ?? 0) + 1);
  return [...TOPICS[region], OTHER]
    .map((c) => ({ name: c.name, color: c.color, count: counts.get(c.name) ?? 0 }))
    .filter((c) => c.count > 0);
}
