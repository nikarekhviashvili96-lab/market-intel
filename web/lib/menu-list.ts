// The menu (SPEC-0018 REQ-1815, REQ-1818): one list, lib/menu.json — a section is an entry with its name, its address,
// the addresses that belong to it and its tabs; a tab says who sees it ("everyone" or "owner"), why ("page": the page
// is the owner's alone; "sources": no source it reads is shareable) and which sources (core.sources ids) its page
// reads. The list is JSON because the database test that compares the marks with the sharing flags is Python
// (tests/db/test_menu_marks.py). Adding a section or a tab is one entry there. Hiding an entry protects nothing: what
// a reader may read is decided by the database (ADR-0101).
//
// Read on the server only: a module that imports this one carries the whole list, the hidden entries too, so browser
// code never does (tests/menu-list.test.tsx checks it). It is handed menuOf()'s answer and reads that with lib/nav.ts.
import list from "./menu.json";
import type { SeenSection } from "./nav";

/** `owns`: the addresses beside its own on which the tab is open too, for a tab that is several pages. */
export type MenuTab = { href: string; name: string; owns?: readonly string[]; sees: "everyone" | "owner"; why: "page" | "sources"; sources: readonly string[] };
export type MenuSection = { name: string; href: string; owns: readonly string[]; tabs: readonly MenuTab[] };

export const MENU = list.sections as readonly MenuSection[];

/** The menu a role sees; a section with no visible tab is dropped, and an account without a role has no menu. */
export function menuOf(role: unknown, menu: readonly MenuSection[] = MENU): SeenSection[] {
  if (role !== "owner" && role !== "viewer") return [];
  return menu
    .map(({ name, href, owns, tabs }) => ({
      name,
      href,
      owns,
      tabs: tabs.filter((t) => role === "owner" || t.sees === "everyone").map((t) => (t.owns ? ([t.href, t.name, t.owns] as const) : ([t.href, t.name] as const))),
    }))
    .filter((s) => s.tabs.length > 0);
}

/** What both roles share of the menu — all a page may hold before the reader's role is known. The owner sees every entry,
 *  so it is what a viewer sees. */
export const SHARED_MENU: readonly SeenSection[] = menuOf("viewer");

/** Whether a tab is in the menu this role sees: a page's own link to it is drawn only then. */
export function seesTab(address: string, role: unknown, menu: readonly MenuSection[] = MENU): boolean {
  return menuOf(role, menu).some((s) => s.tabs.some(([href]) => href === address));
}

/** Where a section's bare address leads a reader: its first visible tab, or null when the reader sees none. */
export function firstTab(section: string, role: unknown, menu: readonly MenuSection[] = MENU): string | null {
  return menuOf(role, menu).find((s) => s.href === section)?.tabs[0][0] ?? null;
}
