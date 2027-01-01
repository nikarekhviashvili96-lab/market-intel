// The navigation's code that also runs in the browser: what a reader's menu says about an address, and its look. The
// menu itself is one list, lib/menu.json, read on the server by lib/menu-list.ts; this module must not import it (the list
// would go to every visitor's browser, the hidden entries too).

/** A tab as one reader sees it: its address, its name, and the other addresses on which it is open, if it has any. */
export type SeenTab = readonly [href: string, name: string, owns?: readonly string[]];

/** A section as one reader sees it: its visible tabs, without marks or sources (lib/menu-list.ts menuOf). */
export type SeenSection = { name: string; href: string; owns: readonly string[]; tabs: readonly SeenTab[] };

/** Whether an address is a prefix's own or lies below it. */
export const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

/** The section an address belongs to, the first of the menu that owns it; the home page belongs to none. */
export function sectionAt<T extends { owns: readonly string[] }>(path: string, menu: readonly T[]): T | null {
  return menu.find((s) => s.owns.some((p) => under(path, p))) ?? null;
}

/** The tabs of a section's row; a section with one visible tab has no row. */
export function tabRow(section: SeenSection): SeenSection["tabs"] {
  return section.tabs.length > 1 ? section.tabs : [];
}

/** Whether a tab's named address holds a page: the address itself and what lies below it; a part written "*" stands for any one part. */
const covers = (path: string, address: string): boolean => {
  if (!address.includes("*")) return under(path, address);
  const named = address.split("/");
  const parts = path.split("/");
  return parts.length >= named.length && named.every((part, i) => part === "*" || part === parts[i]);
};

/** The tab of a row that is open at an address: the tab whose address it is; else — a page below a tab, as one issue is
 *  below Regulatory → Newsletter — the tab with the longest address the page lies under. A tab whose address other tabs
 *  lie under (Markets → Overview is /markets itself) is open at its own address only. A tab that is several pages
 *  names them (`owns`) and is open on each; where two tabs name an address, the longer name wins. */
export function currentTab(path: string | null, tabs: SeenSection["tabs"]): string | null {
  if (path === null) return null;
  if (tabs.some(([href]) => href === path)) return path;
  // of several tabs that name the address, the one that names it most exactly: the lab of a company lies under Companies and is Valuation's
  const owners = tabs.flatMap(([href, , owns]) => (owns ?? []).filter((address) => covers(path, address)).map((address) => ({ href, length: address.length })));
  if (owners.length) return owners.reduce((best, one) => (one.length > best.length ? one : best)).href;
  const below = tabs
    .map(([href]) => href)
    .filter((href) => under(path, href) && !tabs.some(([other]) => other !== href && under(other, href)));
  return below.sort((a, b) => b.length - a.length)[0] ?? null;
}

// The look of the navigation (owner's decision, 2026-12-15; design/DESIGN.md section 5, "Navigation"). Plain strings in
// a plain module, so a server component (the Analytics tabs) and a client one (AppNav) read the same classes.

/** Where the sections stand (SPEC-0018 REQ-1816): in the header from Tailwind's `sm` up; below it in a bar fixed at the
 *  bottom of the screen, above the phone's own area (--safe-bottom, app/globals.css). Each place is drawn, one is shown. */
export type MenuPlace = "header" | "bar";

type PlaceLook = { nav: string; list: string; item: string; button: string };

const CURRENT = "aria-[current=page]:bg-accent aria-[current=page]:text-accent-on aria-[current=page]:hover:bg-accent-hover";

/** The sections are plain text items, radius 8; only the open one is filled with the accent (the owner's order of
 *  2026-12-26, design/OWNER-ORDER-2026-12-26.md: "Section items are plain text; the open one is filled with the accent").
 *  In the header 38 px high; in the bar 44 px high, in smaller type so that the longest name stays whole: of equal widths while
 *  every name fits its share, else (the owner's six on a phone) a longer name takes what the short ones leave; below 375 px
 *  the type is 11 px and the names share the room left over, so that six stand whole and apart at 320 px too.
 *  geometricPrecision: a letter keeps its true width on every system; rounded up to whole pixels, six names ran past the edge.
 *  Their colours change at once, with no fade (no `transition-colors`): half-way between the plain look and the filled
 *  one the name is unreadable, and the accessibility scan caught it there (PLAN-0005 T6; e2e/menu.spec.ts). */
export const SECTION_LOOK: Record<MenuPlace, PlaceLook> = {
  header: {
    nav: "no-scrollbar min-w-0 overflow-x-auto max-sm:hidden",
    list: "flex min-h-14 min-w-max items-center gap-1 lg:gap-2",
    item: "flex",
    button: `inline-flex h-[38px] items-center rounded-[8px] px-2 text-sm md:px-3 lg:px-3.5 font-medium whitespace-nowrap text-foreground hover:bg-hover ${CURRENT}`,
  },
  bar: {
    nav: "fixed inset-x-0 bottom-0 z-40 border-t bg-background pb-[var(--safe-bottom)] sm:hidden print:hidden",
    list: "grid h-14 auto-cols-[minmax(max-content,1fr)] grid-flow-col items-center gap-0.5 px-1.5 max-[375px]:auto-cols-auto max-[375px]:gap-0 max-[375px]:px-px",
    item: "flex min-w-0",
    button: `inline-flex h-11 min-w-11 flex-1 items-center justify-center rounded-[8px] px-[3px] text-xs [text-rendering:geometricPrecision] max-[375px]:px-[2.5px] max-[375px]:text-[11px] font-medium whitespace-nowrap text-foreground hover:bg-hover ${CURRENT}`,
  },
};

/** The room the bar takes, kept free after the page's content so that its last line can be scrolled clear of the bar. */
export const BAR_ROOM = "h-[calc(var(--menu-bar-h)+var(--safe-bottom))] sm:hidden print:hidden";

/** A row of section tabs is one joined segmented control: this is its track (PillRow's wrapper, with tone "track"). */
export const SEGMENT_TRACK = "w-fit rounded-[10px] bg-[var(--seg-track)] p-1";

/** The height of that row: a segment and the track's padding above and below it. */
export const SEGMENT_ROW_HEIGHT = "h-[52px] sm:h-[44px]";

/** One segment; the open one is raised (white with a light shadow in light, a lighter grey in dark) and weight 600.
 *  Like the section buttons, its colours change at once, with no fade (no `transition-colors`): when the theme is
 *  changed the open segment's fill and its name would cross half-way, and the name is unreadable there — the
 *  accessibility scan of the newsletter's pages, taken right after a change to dark, was red in CI for it (PLAN-0006
 *  T20; tests/issue-look.test.tsx, e2e/newsletters.spec.ts setTheme). */
export const SEGMENT =
  "inline-flex min-h-11 items-center gap-2 rounded-[7px] px-3.5 text-sm font-medium whitespace-nowrap text-muted-foreground hover:text-foreground sm:min-h-9 aria-[current=page]:bg-[var(--seg-on)] aria-[current=page]:font-semibold aria-[current=page]:text-foreground aria-[current=page]:shadow-[var(--seg-shadow)]";
