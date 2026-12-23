// The menu (SPEC-0018 REQ-1815, REQ-1818): one list, lib/menu.json — a section is an entry with its name, its address,
// the addresses that belong to it and its tabs; a tab says who sees it ("everyone" or "owner"), why ("page": the page
// is the owner's alone; "sources": no source it reads is shareable) and which sources (core.sources ids) its page
// reads. The list is JSON because the database test that compares the marks with the sharing flags is Python
// (tests/db/test_menu_marks.py). Adding a section or a tab is one entry there. Hiding an entry protects nothing: what
// a reader may read is decided by the database (ADR-0101).
import list from "./menu.json";

export type MenuTab = { href: string; name: string; sees: "everyone" | "owner"; why: "page" | "sources"; sources: readonly string[] };
export type MenuSection = { name: string; href: string; owns: readonly string[]; tabs: readonly MenuTab[] };
/** A section as one reader sees it: its visible tabs as [address, name], without marks or sources. */
export type SeenSection = { name: string; href: string; owns: readonly string[]; tabs: readonly (readonly [string, string])[] };

export const MENU = list.sections as readonly MenuSection[];

/** The menu a role sees; a section with no visible tab is dropped, and an account without a role has no menu. */
export function menuOf(role: unknown, menu: readonly MenuSection[] = MENU): SeenSection[] {
  if (role !== "owner" && role !== "viewer") return [];
  return menu
    .map(({ name, href, owns, tabs }) => ({
      name,
      href,
      owns,
      tabs: tabs.filter((t) => role === "owner" || t.sees === "everyone").map((t) => [t.href, t.name] as const),
    }))
    .filter((s) => s.tabs.length > 0);
}

/** Whether an address is a prefix's own or lies below it. */
export const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

/** The section an address belongs to; the home page belongs to none. */
export function sectionAt<T extends { owns: readonly string[] }>(path: string, menu: readonly T[]): T | null {
  return menu.find((s) => s.owns.some((p) => under(path, p))) ?? null;
}

/** Where a section's bare address leads a reader: its first visible tab, or null when the reader sees none. */
export function firstTab(section: string, role: unknown, menu: readonly MenuSection[] = MENU): string | null {
  return menuOf(role, menu).find((s) => s.href === section)?.tabs[0][0] ?? null;
}

/** The tabs of a section's row; a section with one visible tab has no row. */
export function tabRow(section: SeenSection): SeenSection["tabs"] {
  return section.tabs.length > 1 ? section.tabs : [];
}

// What the header, the tab rows (app/components/AppNav.tsx) and the home page's quick links (app/page.tsx) draw until
// PLAN-0005 T4a–T4c move them to the list above.

/** [href, label, the paths that belong to the section]. Today is the home page alone (SPEC-0017 REQ-1701): it is
 *  current on exactly "/". Economy opens at /economy, which leads to its first country; a series page stays under
 *  Markets, also when it was opened from a country page. */
export const SECTIONS: readonly (readonly [string, string, readonly string[]])[] = [
  ["/", "Today", []],
  ["/markets", "Markets", ["/markets", "/series", "/news", "/regulatory"]],
  ["/economy", "Economy", ["/economy"]],
  ["/portfolio", "Portfolio", ["/portfolio", "/company"]],
];

/** Markets' sub-tabs: each its own route, loading only its own data. The countries' pages are the Economy section's
 *  tabs, made from the list of countries (lib/economy/countries.ts COUNTRY_TABS). */
export const MARKETS_TABS = [
  ["/markets", "Overview"],
  ["/news/global", "News"],
  ["/regulatory/radar", "Radar"],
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

/** The sections in the header: separate buttons, 38 px high from Tailwind's `sm` (44 px on a phone, with less room
 *  at the sides so the names fit — SPEC-0017 REQ-1701), radius 8; the open section is filled with the accent, the
 *  others have a border. */
export const SECTION_BUTTON =
  "inline-flex min-h-11 items-center rounded-[8px] border border-input bg-ctl px-2 text-sm sm:px-3.5 font-medium whitespace-nowrap text-foreground transition-colors hover:bg-ctl-hover sm:h-[38px] sm:min-h-0 aria-[current=page]:border-accent aria-[current=page]:bg-accent aria-[current=page]:text-accent-on aria-[current=page]:hover:bg-accent-hover";

/** A row of section tabs is one joined segmented control: this is its track (PillRow's wrapper, with tone "track"). */
export const SEGMENT_TRACK = "w-fit rounded-[10px] bg-[var(--seg-track)] p-1";

/** One segment; the open one is raised (white with a light shadow in light, a lighter grey in dark) and weight 600. */
export const SEGMENT =
  "inline-flex min-h-11 items-center rounded-[7px] px-3.5 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground sm:min-h-9 aria-[current=page]:bg-[var(--seg-on)] aria-[current=page]:font-semibold aria-[current=page]:text-foreground aria-[current=page]:shadow-[var(--seg-shadow)]";
