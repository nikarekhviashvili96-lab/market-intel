// The Radar's institutions (SPEC-0013 REQ-1302): the source id each one's items are stored under (ingest/feeds.py), the
// short name its button shows, its group, and its official web domain. The logo comes through the site's existing logo
// pipeline (lib/logos.ts): the saved file in web/public/logos when there is one, else Hunter's logo of the official
// domain through the site's image route (the browser never calls an outside site, ADR-0102). The Watchlist's ticker
// logos are not touched by this file.
export type InstitutionGroup = "Standard setters" | "Central banks & supervisors" | "Resolution & deposit insurance" | "IFIs" | "Other";

export type Institution = {
  id: string;
  short: string;
  name: string;
  group: InstitutionGroup;
  domain: string;
  /** False: on the owner's list, but no feed or API a script can read (docs/domain/radar-sources.md) — not shown. */
  live: boolean;
};

export const INSTITUTIONS: readonly Institution[] = [
  // BCBS publishes through the BIS's feeds, so it is under BIS, with no button of its own
  { id: "bis", short: "BIS", name: "Bank for International Settlements", group: "Standard setters", domain: "bis.org", live: true },
  { id: "fsb", short: "FSB", name: "Financial Stability Board", group: "Standard setters", domain: "fsb.org", live: true },
  { id: "iadi", short: "IADI", name: "International Association of Deposit Insurers", group: "Standard setters", domain: "iadi.org", live: false },
  { id: "fed", short: "Fed", name: "Federal Reserve Board", group: "Central banks & supervisors", domain: "federalreserve.gov", live: true },
  { id: "ecb", short: "ECB", name: "European Central Bank", group: "Central banks & supervisors", domain: "ecb.europa.eu", live: true },
  { id: "boe", short: "BoE", name: "Bank of England", group: "Central banks & supervisors", domain: "bankofengland.co.uk", live: true },
  { id: "eba", short: "EBA", name: "European Banking Authority", group: "Central banks & supervisors", domain: "eba.europa.eu", live: true },
  // owner, 2026-12-22 (docs/domain/radar-sources.md)
  { id: "esrb", short: "ESRB", name: "European Systemic Risk Board", group: "Central banks & supervisors", domain: "esrb.europa.eu", live: true },
  { id: "finma", short: "FINMA", name: "Swiss Financial Market Supervisory Authority", group: "Central banks & supervisors", domain: "finma.ch", live: true },
  { id: "srb", short: "SRB", name: "Single Resolution Board", group: "Resolution & deposit insurance", domain: "srb.europa.eu", live: true },
  { id: "fdic", short: "FDIC", name: "Federal Deposit Insurance Corporation", group: "Resolution & deposit insurance", domain: "fdic.gov", live: true },
  { id: "imf", short: "IMF", name: "International Monetary Fund", group: "IFIs", domain: "imf.org", live: false },
  { id: "worldbank", short: "World Bank", name: "World Bank", group: "IFIs", domain: "worldbank.org", live: true },
  { id: "ebrd", short: "EBRD", name: "European Bank for Reconstruction and Development", group: "Other", domain: "ebrd.com", live: false },
  { id: "adb", short: "ADB", name: "Asian Development Bank", group: "Other", domain: "adb.org", live: true },
  { id: "eib", short: "EIB", name: "European Investment Bank", group: "Other", domain: "eib.org", live: true },
  { id: "aiib", short: "AIIB", name: "Asian Infrastructure Investment Bank", group: "Other", domain: "aiib.org", live: true },
];

export const GROUPS: readonly InstitutionGroup[] = [
  "Standard setters",
  "Central banks & supervisors",
  "Resolution & deposit insurance",
  "IFIs",
  "Other",
];

/** The institutions the Radar reads (those with a feed or API). */
export const RADAR_INSTITUTIONS = INSTITUTIONS.filter((i) => i.live);
export const RADAR_IDS = RADAR_INSTITUTIONS.map((i) => i.id);

export function institution(id: string): Institution | undefined {
  return INSTITUTIONS.find((i) => i.id === id);
}

// News → AI's sources (ingest/feeds.py AI_FEEDS): publisher name → official domain, for their logos the same way.
const AI_DOMAINS: Record<string, string> = {
  OpenAI: "openai.com",
  "Google DeepMind": "deepmind.google",
  Google: "blog.google",
  Mistral: "mistral.ai",
  NVIDIA: "nvidia.com",
  "MIT Technology Review": "technologyreview.com",
  "Ars Technica": "arstechnica.com",
  "The Verge": "theverge.com",
};

/** The official domain whose logo stands for a publisher shown on a card, when the site has no saved file for it. */
export function publisherDomain(publisher: string): string | null {
  return INSTITUTIONS.find((i) => i.short === publisher || i.name === publisher)?.domain ?? AI_DOMAINS[publisher] ?? null;
}

/** The institutions with no feed a script can read, in the order the Radar lists them (REQ-1644). */
export const NO_FEED_ORDER = ["imf", "iadi", "ebrd"] as const;

/** What sits under "More" (REQ-1644): the institutions with a feed that belong to no named group, then, last, the ones
 *  with no feed — each of those is marked "no feed" on its card. */
export const MORE_INSTITUTIONS: readonly Institution[] = [
  ...INSTITUTIONS.filter((i) => i.live && i.group === "Other"),
  ...NO_FEED_ORDER.map((id) => INSTITUTIONS.find((i) => i.id === id)!),
];
