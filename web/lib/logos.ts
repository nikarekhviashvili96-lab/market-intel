// Where logos and pictures come from (owner, 2026-12-08). The browser never calls an outside site (ADR-0102): ticker
// logos and News pictures go through the site's own image route (next/image, cached 30 days, next.config.ts), and
// the logos of news publishers and regulators are files in web/public/logos, saved once.

/** FMP's free logo endpoint, no key needed (checked 2026-12-08: 200 for AAPL, MSFT, SPY, GLD, BRK-B; 404 for an unknown
 *  ticker, which leaves the letter circle). */
export function tickerLogoUrl(ticker: string): string {
  return `https://financialmodelingprep.com/image-stock/${encodeURIComponent(ticker)}.png`;
}

// The hosts whose pictures the image route fetches. A News picture from any other host is not shown (the publisher's
// logo stands in): an open image route would let anyone spend the Hobby plan's 5,000 monthly transformations.
export const IMAGE_HOSTS = [
  "financialmodelingprep.com",
  "static2.finnhub.io",
  "static.finnhub.io",
  "image.cnbcfm.com",
  "static.reuters.com",
  "www.reuters.com",
  "s.yimg.com",
  "media.zenfs.com",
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
  const slug = SOURCE_LOGOS[name.toLowerCase().replace(/[^a-z0-9]/g, "")];
  return slug ? `/logos/${slug}.png` : null;
}
