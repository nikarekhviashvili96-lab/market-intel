// The News page's regions (SPEC-0012 REQ-1207): which stored News a region shows, the toggle's label, the page's
// description and the credit line. One entry per region, in the toggle's order; a later region (Phase 4: "ai") is one
// more entry here and one more allowed value of the database's region word — the page itself needs no change.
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
    id: "georgia",
    label: "Georgia",
    // ingest/feeds.py GEORGIA_FEEDS — outlets with different editorial lines (docs/domain/georgia-sources.md)
    sources: ["1tv", "ocmedia", "jamnews", "netgazeti", "forbesge"],
    description:
      "Georgia's news from five outlets with different editorial lines, newest first. Headlines open on the outlet's site.",
    credit: "Sources: 1TV, OC Media, JAMnews, Netgazeti and Forbes Georgia (RSS); each headline belongs to its outlet",
  },
];

/** The region a `?region=` value names; anything else (missing, unknown, repeated) is the first, Global. */
export function regionOf(asked: string | string[] | undefined): RegionDef {
  return REGIONS.find((r) => r.id === asked) ?? REGIONS[0];
}

/** The News page's address for a region, a category and a donut mode; Global is the bare /markets/news. */
export function newsHref(region: Region, category: string | null, mode: "category" | "sentiment"): string {
  const q = new URLSearchParams();
  if (region !== REGIONS[0].id) q.set("region", region);
  if (category) q.set("c", category);
  if (mode === "sentiment") q.set("d", "sentiment");
  const s = q.toString();
  return s ? `/markets/news?${s}` : "/markets/news";
}
