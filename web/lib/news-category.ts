// The topics of the News lists (D-040, owner 2026-12-08): each headline gets one from plain keyword rules, no model; the
// rules are tried in order and the first match wins. Finnhub's own category ("top news", "business") says almost nothing,
// so the page shows this one instead. Each topic keeps its colour whatever the counts (a colour follows the topic, never
// its rank). A headline that matches none has no topic (D-739, the owner's order of 2026-12-28: "Other says nothing"): no
// badge and no chip, and the donut's grey slice says so.
import { AI_TOPICS } from "./ai-news";
import { NEWS_TOPICS, newsTopic, type NewsTopic } from "./news-topic";

export const NO_TOPIC = { name: "No topic", color: "var(--cat-other)" } as const;

/** News → Global's topics (lib/news-topic.ts) in the owner's order. A chart holds five colours and grey (SPEC-0016
 *  REQ-1618), so the three that have a tab of their own, Investing, and are rare in Global have none: `donutSlices`
 *  puts them into the grey slice, by name. */
const GLOBAL_COLORS: Partial<Record<NewsTopic, string>> = {
  "Economy & policy": "var(--chart-2)",
  "Technology & AI": "var(--chart-3)",
  "Energy & commodities": "var(--cat-4)",
  "World & politics": "var(--chart-1)",
  "Conflict & security": "var(--cat-5)",
};

// SPEC-0012 REQ-1206: Georgia's headlines (English and Georgian) get one of four topics by the same kind of rule. A
// Georgian word carries its case as a suffix and JavaScript's \b sees no word edge beside a Georgian letter, so each
// Georgian stem must start a word (no letter before it) and may end anywhere. Economy & finance is tried first so the
// National Bank of Georgia counts as policy, not banking. Colours: the first four DESIGN.md allocation slots (--chart-1…4 = --cat-1…4; SPEC-0016 REQ-1618: five at most, then grey),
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
      /\b(?:parliament(?:ary)?|government|minist(?:er|ry)|prime minister|pm|president|georgian dream|gd|opposition|elections?|protests?|protesters|courts?|eu|european union|nato|sanctions?|sanctioned|laws?|bills?|police|arrest(?:ed|s)?|detain(?:ed|s)?|politic(?:s|al)|party|speaker|fm|kremlin|russia|occupation|human rights|constitutional|diplomat(?:s|ic)?|diplomacy|ambassadors?|embass(?:y|ies)|osce|united nations|council of europe|venice commission|european (?:commission|parliament|council)|foreign (?:affairs|policy)|treat(?:y|ies)|peace (?:deals?|talks|agreements?|process))\b/i,
      /\bUN\b/, // written small it is a word of other languages
      // a summit of states; one of businesses or startups is business news
      /(?<!\b(?:business|startups?|tech|technology|ai|innovation|banking|hr|marketing) )\bsummits?\b/i,
      /(?<!(?:ბიზნეს|სტარტაპ|ტექნოლოგი|საბანკო|ინოვაცი)\p{L}*[ -])(?<!\p{L})სამიტ/u,
      ka(["პარლამენტ", "მთავრობ", "მინისტრ", "პრემიერ", "პრეზიდენტ", "ოცნებ", "ოპოზიცი", "არჩევნ", "პროტესტ",
        "სასამართლ", "ევროკავშირ", "ნატო", "სანქცი", "კანონ", "პოლიცი", "დააკავ", "დაკავ", "პოლიტიკ", "პარტი",
        "სპიკერ", "რუსეთ", "ელჩ", "პროკურორ", "ბრალდებ",
        "ეუთო", "გაერო", "ევროსაბჭო", "ევროკომისი", "ვენეციის კომისი", "საგარეო (?:საქმე|უწყებ|პოლიტიკ)", "საელჩო", "დიპლომატ", "სამშვიდობო"]),
    ],
  },
  {
    name: "Business",
    color: "var(--cat-4)",
    rules: [
      /\b(?:compan(?:y|ies)|business(?:es)?|ceo|startups?|profits?|revenues?|airlines?|airways|cargo|retail(?:er)?|brands?|mergers?|acquisitions?|markets?|telecom|hotels?|awards?|ai)\b/i,
      // "deal" alone is any agreement ("Georgia backs a four-year deal", 2026-12-28): it is business beside a sum or a
      // word of trade only
      /\b(?:(?:business|supply|sales?|licen[cs]ing|franchise|sponsorship|takeover|merger|property|distribution|investment) deals?|deals? (?:worth|valued)|(?:gel|million|billion|mln|bln)(?: \S+){0,3} deals?)\b/i,
      /[$€₾]\s?\d\S*(?: \S+){0,3} deals?\b/i, // no word edge stands before a sign of money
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
  | NewsTopic
  | (typeof GEORGIA_CATEGORIES)[number]["name"]
  | (typeof AI_TOPICS)[number]["name"]
  | (typeof KINDS)[number]["name"]
  | typeof NO_TOPIC.name;

type Topic = { name: CategoryName; color: string; test: (headline: string) => boolean };

// SPEC-0013: the AI tab's topics are matched in lib/ai-news.ts's order (policy first) but shown in the owner's order.
const AI_SHOWN = ["Models & labs", "AI stocks & capex", "AI in finance", "Policy & regulation"] as const;
const AI_MATCH: Topic[] = AI_TOPICS.map((c) => ({ name: c.name, color: c.color, test: (h: string) => c.rule.test(h) }));

const TOPICS: Record<Region, Topic[]> = {
  global: NEWS_TOPICS.map((name) => ({ name, color: GLOBAL_COLORS[name] ?? NO_TOPIC.color, test: (h: string) => newsTopic(h) === name })),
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
  return order.find((c) => c.test(headline))?.name ?? NO_TOPIC.name;
}

/** Owner, 2026-12-20: Georgia's pages show only the four topics of GEORGIA_CATEGORIES. An item whose headline matches
 *  none of them is left out of the list and of every count (the donut, the chips, the outlets). Display only: the
 *  item stays stored, and News → Global, AI and the Radar do not use this. */
export function onGeorgiaTopics<T extends { title: string }>(items: readonly T[]): T[] {
  return items.filter((it) => categorize(it.title, "georgia") !== NO_TOPIC.name);
}

/** The one line the Georgia pages' descriptions carry about it. */
export const GEORGIA_TOPICS_NOTE = `Shows four topics only: ${GEORGIA_CATEGORIES.map((c) => c.name).join(", ")}.`;

// SPEC-0013: an AI lab's own post that names no other topic is about its models and research.
const AI_LABS = new Set(["openai", "deepmind", "googleai", "mistral", "nvidia"]);

/** A stored item's topic: its headline's, and on the AI tab a lab's own post defaults to "Models & labs". */
export function categorizeItem(item: { title: string; source_id: string }, region: Region = "global"): CategoryName {
  const c = categorize(item.title, region);
  return region === "ai" && c === NO_TOPIC.name && AI_LABS.has(item.source_id) ? "Models & labs" : c;
}

/** How many headlines fall in each category, in the fixed category order, those of none last; empty ones left out. */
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
  return [...TOPICS[region], NO_TOPIC]
    .map((c) => ({ name: c.name, color: c.color, count: counts.get(c.name) ?? 0 }))
    .filter((c) => c.count > 0);
}

/** The chart's slices: every topic with a colour of its own, and the rest — topics without one, and no topic — as the one
 *  grey slice, called by what is in it, so the slices still add up to every headline. */
export function donutSlices<T extends { name: string; color: string; count: number }>(counts: readonly T[]): { name: string; color: string; count: number }[] {
  const grey = counts.filter((c) => c.color === NO_TOPIC.color);
  const named = counts.filter((c) => c.color !== NO_TOPIC.color);
  if (!grey.length) return named;
  const name = grey.map((c, i) => (i && c.name === NO_TOPIC.name ? "no topic" : c.name)).join(", ");
  return [...named, { name, color: NO_TOPIC.color, count: grey.reduce((sum, c) => sum + c.count, 0) }];
}
