// The News page's regions (SPEC-0012 REQ-1207): which stored News a region shows, the toggle's label, the page's
// description and the credit line. One entry per region, in the toggle's order: Global | AI | Georgia (SPEC-0013).
import type { Region } from "./news-category";

export type RegionDef = {
  id: Region;
  label: string;
  /** core.sources ids whose News items belong to the region (ingest/feeds.py). */
  sources: readonly string[];
  description: string;
  credit: string;
};

export const REGIONS: readonly RegionDef[] = [
  {
    id: "global",
    label: "Global",
    sources: ["finnhub"],
    description: "General market news, newest first. Headlines open on the publisher's site.",
    credit: "Source: Finnhub (finnhub.io); each headline belongs to its publisher",
  },
  {
    id: "ai",
    label: "AI",
    // ingest/feeds.py AI_FEEDS (docs/domain/ai-news-sources.md), plus Finnhub's headlines that the shared AI keyword
    // rule matches (lib/ai-news.ts; SPEC-0013 REQ-1308)
    sources: ["openai", "deepmind", "mittr", "arstechnica", "theverge"],
    description:
      "AI news: the AI labs' own posts, the AI sections of three outlets, and the market headlines about AI, newest first.",
    credit:
      "Sources: OpenAI, Google DeepMind, MIT Technology Review, Ars Technica and The Verge (RSS), and Finnhub's headlines about AI; each headline belongs to its publisher",
  },
  {
    id: "georgia",
    label: "Georgia",
    // ingest/feeds.py GEORGIA_FEEDS — outlets with different editorial lines (docs/domain/georgia-sources.md)
    sources: ["1tv", "ocmedia", "jamnews", "netgazeti", "forbesge", "alia"],
    description:
      "Georgia's news from six outlets with different editorial lines, newest first. Headlines open on the outlet's site.",
    credit: "Sources: 1TV, OC Media, JAMnews, Netgazeti and Forbes Georgia (RSS); each headline belongs to its outlet",
  },
];

/** The region a `?region=` value names; anything else (missing, unknown, repeated) is the first, Global. */
export function regionOf(asked: string | string[] | undefined): RegionDef {
  return REGIONS.find((r) => r.id === asked) ?? REGIONS[0];
}

/** The News page's address for a region, a category, a donut mode and a page (SPEC-0013: 10 a page); Global's first
 *  page is the bare /markets/news. */
export function newsHref(region: Region, category: string | null, mode: "category" | "sentiment", page = 1): string {
  const q = new URLSearchParams();
  if (region !== REGIONS[0].id) q.set("region", region);
  if (category) q.set("c", category);
  if (mode === "sentiment") q.set("d", "sentiment");
  if (page > 1) q.set("page", String(page));
  const s = q.toString();
  return s ? `/markets/news?${s}` : "/markets/news";
}
