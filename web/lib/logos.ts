// Where logos and pictures come from (owner, 2026-12-08). The browser never calls an outside site (ADR-0102): ticker
// logos and News pictures go through the site's own image route (next/image, cached 30 days, next.config.ts), and
// the logos of news publishers and regulators are files in web/public/logos, saved once.

/** FMP's free logo endpoint, no key needed (checked 2026-12-08: 200 for AAPL, MSFT, SPY, GLD, BRK-B; 404 for an unknown
 *  ticker). Keyed by ticker alone, so it is wrong for some non-US listings (BGEO.L, 2026-12-11: a banner, not Lion
 *  Finance's logo) — used only for a US listing (no exchange suffix), see `logoSources`. */
export function tickerLogoUrl(ticker: string): string {
  return `https://financialmodelingprep.com/image-stock/${encodeURIComponent(ticker)}.png`;
}

/** The address of the site's image route for an outside logo, one width for every place and screen (the widest tile, 52 px, on a phone's
 *  screen): so each logo is made once, not once a size, out of the Hobby plan's monthly 5,000. */
export const routedLogo = (src: string): string => (src.startsWith("https://") ? `/_next/image?url=${encodeURIComponent(src)}&w=256&q=75` : src);

/** Hunter's free logo API: a logo by the company's own web domain, no key; 404 when it has none (docs/domain/logos.md). */
export function domainLogoUrl(domain: string): string {
  return `https://logos.hunter.io/${encodeURIComponent(domain)}`;
}

/** What ties a logo to the company: Yahoo's profile fields — read at Add (lib/yahoo-summary.ts) and kept on the
 *  ticker's registry row (core.series.website / fund_family), refreshed by the daily job. */
export type LogoProfile = { website?: string | null; fundFamily?: string | null };
export type LogoSource = "website" | "issuer" | "fmp";

/** The one place a page gets a ticker's logo profile (Watchlist, Portfolios, Overview, the company page): the registry
 *  row's, else the newest quote's (a ticker whose row the daily job has not filled yet), else none. */
export function logoProfileOf(
  series?: { website?: string | null; fund_family?: string | null } | null,
  quote?: { website?: string | null; fundFamily?: string | null } | null,
): LogoProfile {
  if (series?.website || series?.fund_family) return { website: series.website ?? null, fundFamily: series.fund_family ?? null };
  return { website: quote?.website ?? null, fundFamily: quote?.fundFamily ?? null };
}

/** "https://www.Microsoft.com/en-us" → "microsoft.com"; anything that is not an http(s) address with a dotted host → null. */
export function domainOf(website: string | null | undefined): string | null {
  if (!website) return null;
  try {
    const u = new URL(/^[a-z]+:\/\//i.test(website.trim()) ? website.trim() : `https://${website.trim()}`);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    const host = u.hostname.toLowerCase().replace(/^www\d?\./, "");
    return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) ? host : null;
  } catch {
    return null;
  }
}

// A fund's issuer (Yahoo's fundFamily, e.g. "Vanguard Group (Ireland) Limited", "iShares", "State Street Investment
// Management") → the issuer's own domain. The issuer is who the fund belongs to, so its logo is tied to the fund; a
// family not listed here gets no issuer logo. Checked 2026-12-11: each domain answers with the issuer's logo on Hunter.
const ISSUERS: [RegExp, string][] = [
  [/\bvanguard\b/i, "vanguard.com"],
  [/\bishares\b|\bblackrock\b/i, "ishares.com"],
  [/\bstate street\b|\bspdr\b|\bssga\b/i, "ssga.com"],
  [/\binvesco\b/i, "invesco.com"],
  [/\bschwab\b/i, "schwab.com"],
  [/\bfidelity\b/i, "fidelity.com"],
  [/\bxtrackers\b|\bdws\b/i, "dws.com"],
  [/\bamundi\b|\blyxor\b/i, "amundi.com"],
  [/\bwisdomtree\b/i, "wisdomtree.com"],
  [/\bvaneck\b/i, "vaneck.com"],
  [/\bglobal x\b/i, "globalxetfs.com"],
  [/\bjp ?morgan\b/i, "jpmorgan.com"],
  [/\bproshares\b/i, "proshares.com"],
  [/\bdirexion\b/i, "direxion.com"],
  [/\bfirst trust\b/i, "ftportfolios.com"],
  [/\bhsbc\b/i, "hsbc.com"],
  [/\bubs\b/i, "ubs.com"],
  [/\bfranklin\b/i, "franklintempleton.com"],
  [/\bpimco\b/i, "pimco.com"],
  [/\buscf\b/i, "uscfinvestments.com"],
];

export function issuerDomain(fundFamily: string | null | undefined): string | null {
  if (!fundFamily) return null;
  return ISSUERS.find(([re]) => re.test(fundFamily))?.[1] ?? null;
}

/** The widest (or tallest) a ticker picture may be and still count as a logo. Judged on the shape only: the image route
 *  resizes the picture, so its pixel size says nothing about the source. Measured 2026-12-12 (docs/domain/logos.md):
 *  marks are square or close to it (tbcbankgroup.com 512×460 = 1.11); Hunter answers some domains with the site's photo
 *  or banner — asml.com 1024×767 (1.34), jnj.com 1024×576, ssga.com 1024×557 — and FMP's BGEO.L is 128×67. */
export const MAX_LOGO_ASPECT = 1.25;

/** The smallest a ticker picture may be (either side, in pixels) and still count as a logo. Hunter answers a domain it
 *  has nothing for with a 16×16 blank placeholder, which is square and loads fine — GOOG's website abc.xyz (measured
 *  2026-12-13: 71 bytes, 16×16, all white) — so the shape rule let it through and the badge showed blank (D-066). Real marks
 *  are at least 32 px (the smallest measured: 128×128). */
export const MIN_LOGO_SIDE = 32;

/** A picture's natural size → whether it is shaped like a logo (unknown size: yes, it is judged when it loads). */
export function isLogoShape(width: number, height: number): boolean {
  if (!(width > 0 && height > 0)) return true;
  if (Math.max(width, height) < MIN_LOGO_SIDE) return false;
  return Math.max(width / height, height / width) <= MAX_LOGO_ASPECT;
}

/** A US listing: no exchange suffix (BGEO.L, SAP.DE have one), not an index (^GSPC) — where FMP's ticker key holds. */
export const isUsListing = (ticker: string) => /^[A-Z][A-Z0-9-]{0,9}$/.test(ticker);

/**
 * The pictures to try for a ticker, in order (owner, 2026-12-11): the logo of the company's own website domain, then a
 * fund's issuer's, then FMP's by ticker for a US listing only. Every one is tied to the company — by its domain, its
 * issuer or a US ticker FMP keys by; a non-US ticker with neither a website nor a known issuer gets none, and the
 * initials badge stays. The first picture that loads is shown; each failure tries the next.
 */
export function logoSources(ticker: string, profile: LogoProfile = {}): { src: string; source: LogoSource }[] {
  const out: { src: string; source: LogoSource }[] = [];
  const site = domainOf(profile.website);
  if (site) out.push({ src: domainLogoUrl(site), source: "website" });
  const issuer = issuerDomain(profile.fundFamily);
  if (issuer && issuer !== site) out.push({ src: domainLogoUrl(issuer), source: "issuer" });
  if (isUsListing(ticker)) out.push({ src: tickerLogoUrl(ticker), source: "fmp" });
  return out;
}

const LEGAL = /^(plc|inc|incorporated|corp|corporation|co|company|ltd|limited|group|holdings?|the|sa|se|ag|nv|ab|asa|spa|etf|ucits|fund|trust|class|shares?|of|and|&)$/i;

/** Two letters for the badge: the first two words of the name that are not legal words ("Lion Finance Group PLC" → "LF"),
 *  else the ticker without its suffix or caret ("BGEO.L" → "BG", "^FTSE" → "FT"). */
export function initialsOf(ticker: string, name?: string | null): string {
  const words = (name ?? "")
    .replace(/\(.*?\)/g, " ")
    .split(/[\s,.\-/]+/)
    .filter((w) => /^[A-Za-z0-9]/.test(w) && !LEGAL.test(w));
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  if (words.length === 1 && words[0].length >= 2 && name && name.toUpperCase() !== ticker) return words[0].slice(0, 2).toUpperCase();
  const root = ticker.replace(/^\^/, "").split(/[.=]/)[0];
  return (root.slice(0, 2) || "?").toUpperCase();
}

/** The two letters of a publisher's or institution's tile when it has no picture (REQ-1643): "SRB" → "SR", "FDIC" → "FD",
 *  "World Bank" → "WB", "Fed" → "FE". */
export function sourceInitials(name: string): string {
  const words = name.split(/[\s\-/&]+/).filter((w) => /^[A-Za-z0-9]/.test(w));
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return (words[0] ?? name).slice(0, 2).toUpperCase() || "?";
}

// The hosts whose pictures the image route fetches. A News picture from any other host is not shown (the publisher's
// logo stands in): an open image route would let anyone spend the Hobby plan's 5,000 monthly transformations.
export const IMAGE_HOSTS = [
  "financialmodelingprep.com",
  "logos.hunter.io",
  "static2.finnhub.io",
  "static.finnhub.io",
  "image.cnbcfm.com",
  "static.reuters.com",
  "www.reuters.com",
  "s.yimg.com",
  "media.zenfs.com",
  "edgecast-img.yahoo.net", // seen 2026-12-13 in Yahoo's search-news pictures (4 of ~60), next to s.yimg.com and media.zenfs.com
  "images.mktw.net",
  "s.wsj.net",
  "assets.bwbx.io",
  "i.insider.com",
  "g.foolcdn.com",
  "staticx-tuner.zacks.com",
  "imageio.forbes.com",
  "fortune.com",
  "static.seekingalpha.com",
] as const;

export function isAllowedImage(url: string | null | undefined): url is string {
  if (!url) return false;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && (IMAGE_HOSTS as readonly string[]).includes(u.hostname);
  } catch {
    return false;
  }
}

// Publisher or regulator name, reduced to letters and digits → the logo file in web/public/logos.
const SOURCE_LOGOS: Record<string, string> = {
  reuters: "reuters",
  cnbc: "cnbc",
  marketwatch: "marketwatch",
  bloomberg: "bloomberg",
  seekingalpha: "seekingalpha",
  businessinsider: "businessinsider",
  fool: "fool",
  motleyfool: "fool",
  themotleyfool: "fool",
  wsj: "wsj",
  wallstreetjournal: "wsj",
  thewallstreetjournal: "wsj",
  ft: "ft",
  financialtimes: "ft",
  forbes: "forbes",
  investingcom: "investing",
  investing: "investing",
  zacks: "zacks",
  fortune: "fortune",
  finnhub: "finnhub",
  bis: "bis",
  fsb: "fsb",
  ecb: "ecb",
  eba: "eba",
  fed: "fed",
  federalreserve: "fed",
  boe: "boe",
  bankofengland: "boe",
};

export function sourceLogoPath(name: string): string | null {
  // Only the list's own names: "constructor" or "toString" is on every object, and must not pass for a saved file.
  const key = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  return Object.prototype.hasOwnProperty.call(SOURCE_LOGOS, key) ? `/logos/${SOURCE_LOGOS[key]}.png` : null;
}
