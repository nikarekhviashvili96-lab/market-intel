"use client";

// Two-level navigation (owner, 2026-11-29). The header's nav lists the site's sections — Today, Markets, Economy and
// Portfolio (SPEC-0017 REQ-1701); a section's own sub-tabs sit under the header (SectionTabs).
// Their look (owner, 2026-12-15): the sections are separate buttons, a section's tabs one segmented control (lib/nav.ts).
// Both stay on one line at every width and scroll sideways on a phone. Hidden on the login and password-setting pages.
import Link from "next/link";
import { usePathname } from "next/navigation";
import PillRow from "./PillRow";
import { MARKETS_TABS, PORTFOLIO_TABS, SECTION_BUTTON, SECTIONS, SEGMENT, SEGMENT_TRACK, under } from "@/lib/nav";
import SignOutButton from "./SignOutButton";

type Tabs = readonly (readonly [string, string])[];

const WITHOUT_NAV = ["/login", "/auth"];

export default function AppNav() {
  const path = usePathname() ?? "/";
  if (WITHOUT_NAV.some((p) => under(path, p))) return null;
  return <NavList path={path} />;
}

export const HOME_MARK = "flex min-h-14 min-w-11 shrink-0 items-center justify-center gap-2 font-serif text-lg font-semibold tracking-tight";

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

/** The item "Today" at phone width (SPEC-0017 §9, measured 2026-12-21): with the spacing tightened the four names
 *  need 295 px and a 375 px header has 239 px for them, so there the logo alone stands for Today — it already leads
 *  there — and Markets, Economy and Portfolio stay whole. From Tailwind's `sm` all four are shown. */
const TODAY_ITEM = "hidden sm:flex";

/** The section links; `path` null (while the page streams in) marks none as current. */
export function NavList({ path }: { path: string | null }) {
  return (
    <nav aria-label="Sections" className="no-scrollbar min-w-0 overflow-x-auto">
      <ul className="flex min-h-14 min-w-max items-center gap-1 sm:gap-2">
        {SECTIONS.map(([href, label, owns]) => (
          <li key={href} className={href === "/" ? TODAY_ITEM : "flex"}>
            <Link
              href={href}
              aria-current={path !== null && (href === "/" ? path === "/" : owns.some((p) => under(path, p))) ? "page" : undefined}
              className={SECTION_BUTTON}
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Markets' sub-tab bar: the current tab is the one whose route matches exactly (Overview is /markets itself); the one
 *  tab News is current on every region's page. Until PLAN-0005 T4b gives News and Regulatory rows of their own, their
 *  pages keep this one. */
export function MarketsTabs() {
  const path = usePathname() ?? "";
  return <TabList path={under(path, "/news") ? "/news/global" : path} />;
}

export function TabList({ path }: { path: string | null }) {
  return <SectionTabList path={path} label="Markets" tabs={MARKETS_TABS} />;
}

/** The Economy section's tab bar: one tab per country, handed over by the section's layout (app/economy/layout.tsx),
 *  which makes them from the list of countries — the list itself stays out of the browser's code. */
export function EconomyTabs({ tabs }: { tabs: Tabs }) {
  const path = usePathname() ?? "";
  return <SectionTabList path={path} label="Economy" tabs={tabs} />;
}

/** Portfolio's sub-tab bar, the same as Markets'. */
export function PortfolioTabs() {
  const path = usePathname() ?? "";
  return <SectionTabList path={path} label="Portfolio" tabs={PORTFOLIO_TABS} />;
}

export function SectionTabList({ path, label, tabs }: { path: string | null; label: string; tabs: Tabs }) {
  return (
    <nav aria-label={label}>
      <PillRow tone="track" className={SEGMENT_TRACK} listClassName="gap-1">
        {tabs.map(([href, label]) => (
          <li key={href} className="flex shrink-0">
            <Link href={href} aria-current={path === href ? "page" : undefined} className={SEGMENT}>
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
