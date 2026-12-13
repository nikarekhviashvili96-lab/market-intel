// The site's sections and their sub-tabs, in one place: the header's navigation and the tab bars
// (app/components/AppNav.tsx) and the home page's quick links (app/page.tsx, SPEC-0016 REQ-1631) read the same lists.

/** [href, label, the paths that belong to the section] */
export const SECTIONS: readonly (readonly [string, string, readonly string[]])[] = [
  ["/markets", "Markets", ["/markets", "/series"]],
  ["/portfolio", "Portfolio", ["/portfolio", "/company"]],
];

/** Markets' sub-tabs: each its own route, loading only its own data. */
export const MARKETS_TABS = [
  ["/markets", "Overview"],
  ["/markets/us-economy", "US Economy"],
  ["/markets/georgia", "Georgia"],
  ["/markets/news", "News"],
  ["/markets/radar", "Radar"],
  ["/markets/digest", "Digest"],
] as const;

/** Portfolio's sub-tabs (SPEC-0005 REQ-500). */
export const PORTFOLIO_TABS = [
  ["/portfolio", "Watchlist"],
  ["/portfolio/portfolios", "Portfolios"],
  ["/portfolio/analytics", "Analytics"],
] as const;
