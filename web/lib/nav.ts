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

// The look of the navigation (owner's decision, 2026-12-15; design/DESIGN.md section 5, "Navigation"). Plain strings in
// a plain module, so a server component (the Analytics tabs) and a client one (AppNav) read the same classes.

/** Markets / Portfolio in the header: two separate buttons, 38 px high from Tailwind's `sm` (44 px on a phone), radius 8;
 *  the open section is filled with the accent, the other has a border. */
export const SECTION_BUTTON =
  "inline-flex min-h-11 items-center rounded-[8px] border border-input bg-ctl px-3.5 text-sm font-medium whitespace-nowrap text-foreground transition-colors hover:bg-ctl-hover sm:h-[38px] sm:min-h-0 aria-[current=page]:border-accent aria-[current=page]:bg-accent aria-[current=page]:text-accent-on aria-[current=page]:hover:bg-accent-hover";

/** A row of section tabs is one joined segmented control: this is its track (PillRow's wrapper, with tone "track"). */
export const SEGMENT_TRACK = "w-fit rounded-[10px] bg-[var(--seg-track)] p-1";

/** One segment; the open one is raised (white with a light shadow in light, a lighter grey in dark) and weight 600. */
export const SEGMENT =
  "inline-flex min-h-11 items-center rounded-[7px] px-3.5 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground sm:min-h-9 aria-[current=page]:bg-[var(--seg-on)] aria-[current=page]:font-semibold aria-[current=page]:text-foreground aria-[current=page]:shadow-[var(--seg-shadow)]";
