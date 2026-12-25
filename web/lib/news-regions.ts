// The News page's regions (SPEC-0012 REQ-1207): which stored News a region shows, the toggle's label, the page's
// description and the credit line. One entry per region, in the toggle's order: Global | Investing | AI | Georgia (SPEC-0021).
import { GEORGIA_TOPICS_NOTE, type Region } from "./news-category";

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
    description: "The world economy, central banks, trade and geopolitics, newest first. Headlines open on the publisher's site.",
    credit: "Source: Finnhub (finnhub.io); each headline belongs to its publisher",
  },
  {
    id: "investing",
    label: "Investing",
    // ingest/feeds.py INVESTING_FEEDS (docs/domain/investing-news-sources.md), plus Finnhub's headlines that the rule
    // sends here (lib/news-investing.ts; SPEC-0021 REQ-2102)
    sources: ["semafor", "pewire", "hedgeweek", "altcredit"],
    description:
      "Deals and IPOs, banks and funds, markets and why they move, and large companies, newest first. Headlines open on the publisher's site.",
    credit:
      "Sources: Semafor, Private Equity Wire, Hedgeweek and Alternative Credit Investor (RSS), and Finnhub's headlines on markets and companies; each headline belongs to its publisher",
  },
  {
    id: "ai",
    label: "AI",
    // ingest/feeds.py AI_FEEDS (docs/domain/ai-news-sources.md), plus Finnhub's headlines that the shared AI keyword
    // rule matches (lib/ai-news.ts; SPEC-0013 REQ-1308)
    sources: ["openai", "deepmind", "googleai", "mistral", "nvidia", "mittr", "arstechnica", "theverge"],
    description:
      "AI news: five AI companies' own posts, the AI sections of three outlets, and the market headlines about AI, newest first.",
    credit:
      "Sources: OpenAI, Google DeepMind, Google, Mistral, NVIDIA (its posts about AI), MIT Technology Review, Ars Technica and The Verge (RSS), and Finnhub's headlines about AI; each headline belongs to its publisher",
  },
  {
    id: "georgia",
    label: "Georgia",
    // ingest/feeds.py GEORGIA_FEEDS — outlets with different editorial lines (docs/domain/georgia-sources.md)
    // … and Google News' search for the country (SPEC-0016 REQ-1651): each of its items carries its own publisher
    sources: ["ocmedia", "jamnews", "netgazeti", "forbesge", "googlenews"],
    description: `Georgia's news from four outlets with different editorial lines and from Google News' search for the country, newest first. ${GEORGIA_TOPICS_NOTE} Each headline names its publisher and opens on the publisher's site.`,
    credit:
      "Sources: OC Media, JAMnews, Netgazeti and Forbes Georgia (RSS), and Google News (search for Georgia the country); each headline belongs to its publisher",
  },
];

/** The region a `?region=` value names; anything else (missing, unknown, repeated) is the first, Global. */
export function regionOf(asked: string | string[] | undefined): RegionDef {
  return REGIONS.find((r) => r.id === asked) ?? REGIONS[0];
}

/** The News page's address for a region, a category, a donut mode and a page (SPEC-0013: 10 a page): each region has
 *  its own, /news/<region> (SPEC-0018 REQ-1817). */
export function newsHref(region: Region, category: string | null, mode: "category" | "sentiment", page = 1): string {
  const q = new URLSearchParams();
  if (category) q.set("c", category);
  if (mode === "sentiment") q.set("d", "sentiment");
  if (page > 1) q.set("page", String(page));
  const s = q.toString();
  return s ? `/news/${region}?${s}` : `/news/${region}`;
}
