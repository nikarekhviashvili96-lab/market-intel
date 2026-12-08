// News categories (D-040, owner 2026-12-08): each headline gets one topic from plain keyword rules, no model. The
// rules are tried in order and the first match wins; a headline that matches none is "Other". Finnhub's own category
// ("top news", "business") says almost nothing, so the page shows this one instead. Each topic keeps its colour
// whatever the counts (a colour follows the topic, never its rank); the three hues passed the dataviz palette check in
// both themes on 2026-12-08, and "Other" is grey.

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

export const OTHER = { name: "Other", color: "var(--muted-foreground)" } as const;

export type CategoryName = (typeof CATEGORIES)[number]["name"] | typeof OTHER.name;

export function categorize(headline: string): CategoryName {
  return CATEGORIES.find((c) => c.rule.test(headline))?.name ?? OTHER.name;
}

/** How many headlines fall in each category, in the fixed category order, "Other" last; empty ones left out. */
export function categoryCounts(headlines: string[]): { name: CategoryName; color: string; count: number }[] {
  const counts = new Map<CategoryName, number>();
  for (const h of headlines) {
    const c = categorize(h);
    counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  return [...CATEGORIES, OTHER]
    .map((c) => ({ name: c.name, color: c.color, count: counts.get(c.name) ?? 0 }))
    .filter((c) => c.count > 0);
}
