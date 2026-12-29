"use client";

// Two-level navigation (owner, 2026-11-29). The sections this reader sees are handed over by the server (Menu.tsx;
// SPEC-0018 REQ-1815, REQ-1818) — this code knows none by name: buttons in the header, on a phone a bar at the bottom of
// the screen (REQ-1816). A section's own sub-tabs sit under the header at every width.
// Their look (owner, 2026-12-15): the sections are separate buttons, a section's tabs one segmented control (lib/nav.ts)
// that scrolls sideways inside itself on a phone. No sections on the login and password-setting pages.
import Link from "next/link";
import { usePathname } from "next/navigation";
import FlagMark from "./FlagMark";
import PillRow from "./PillRow";
import { BAR_ROOM, type MenuPlace, SECTION_LOOK, currentTab, sectionAt, SEGMENT, SEGMENT_TRACK, type SeenSection, type SeenTab, under } from "@/lib/nav";
import type { Flag } from "@/lib/country-faces";
import SignOutButton from "./SignOutButton";

type Tabs = readonly SeenTab[];
/** The flags that stand before a tab's name, by its address (a country's; lib/country-faces.ts flagsOf). */
type Flags = Readonly<Record<string, Flag>>;

const WITHOUT_NAV = ["/login", "/auth"];

export default function AppNav({ sections, place }: { sections: readonly SeenSection[]; place: MenuPlace }) {
  const path = usePathname() ?? "/";
  if (WITHOUT_NAV.some((p) => under(path, p))) return null;
  return <NavList sections={sections} path={path} place={place} />;
}

export const HOME_MARK = "flex min-h-14 min-w-11 shrink-0 items-center justify-center gap-2 font-sans text-lg font-semibold tracking-tight";

/** The header's mark and name as the link to the home page, Today (SPEC-0016 REQ-1631). On the login and
 *  password-setting pages it is no link: nobody is signed in there, and a link would fetch "/" ahead and keep the
 *  answer "go to the login" for the moment right after signing in. */
export function HomeLink({ label, children }: { label: string; children: React.ReactNode }) {
  const path = usePathname() ?? "/";
  if (WITHOUT_NAV.some((p) => under(path, p))) return <span className={HOME_MARK}>{children}</span>;
  return (
    <Link href="/" aria-label={label} className={HOME_MARK}>
      {children}
    </Link>
  );
}

/** The section links, each to the first tab this reader sees of it (where the section's bare address leads too, one
 *  redirect later); `path` null (while the page streams in) marks none as current. The home page is the logo's. */
export function NavList({ sections, path, place }: { sections: readonly SeenSection[]; path: string | null; place: MenuPlace }) {
  if (sections.length === 0) return null; // an account without a role has no menu
  const current = path === null ? null : sectionAt(path, sections);
  const look = SECTION_LOOK[place];
  const nav = (
    <nav aria-label="Sections" className={look.nav}>
      <ul className={look.list}>
        {sections.map((s) => (
          <li key={s.href} className={look.item}>
            <Link href={s.tabs[0][0]} aria-current={s === current ? "page" : undefined} className={look.button}>
              {s.name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
  // the bar's room comes and goes with the bar
  return place === "bar" ? <div className={BAR_ROOM}>{nav}</div> : nav;
}

/** A section's tab row, its tabs handed over by the server (Menu.tsx): the current tab is the one whose address is
 *  the page's (Overview is /markets itself), or the one the page lies below (lib/nav.ts currentTab). */
export function SectionTabs({ label, tabs, flags }: { label: string; tabs: Tabs; flags?: Flags }) {
  return <SectionTabList path={usePathname()} label={label} tabs={tabs} flags={flags} />;
}

export function SectionTabList({ path, label, tabs, flags = {} }: { path: string | null; label: string; tabs: Tabs; flags?: Flags }) {
  const current = currentTab(path, tabs);
  return (
    <nav aria-label={label}>
      <PillRow tone="track" className={SEGMENT_TRACK} listClassName="gap-1">
        {tabs.map(([href, label]) => (
          <li key={href} className="flex shrink-0">
            <Link href={href} aria-current={href === current ? "page" : undefined} className={SEGMENT}>
              {flags[href] ? <FlagMark flag={flags[href]} height={14} /> : null}
              {label}
            </Link>
          </li>
        ))}
      </PillRow>
    </nav>
  );
}

export function AccountLinks() {
  return (
    <nav aria-label="Account" className="flex items-center gap-2 text-sm">
      <Link
        href="/account/password"
        className="inline-flex min-h-11 items-center rounded-md px-3 text-muted-foreground hover:bg-hover hover:text-foreground"
      >
        Change password
      </Link>
      <SignOutButton />
    </nav>
  );
}
