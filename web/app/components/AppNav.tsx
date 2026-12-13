"use client";

// Two-level navigation (owner, 2026-11-29). The header's nav lists the site's sections — Markets and Portfolio
// (SPEC-0005; Companies later, shown once it is built); a section's own sub-tabs sit under the header (SectionTabs).
// Both stay on one line at every width and scroll sideways on a phone. Hidden on the login and password-setting pages.
import Link from "next/link";
import { usePathname } from "next/navigation";
import PillRow from "./PillRow";
import { MARKETS_TABS, PORTFOLIO_TABS, SECTIONS } from "@/lib/nav";
import SignOutButton from "./SignOutButton";

type Tabs = readonly (readonly [string, string])[];

const WITHOUT_NAV = ["/login", "/auth"];

const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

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

/** The section links; `path` null (while the page streams in) marks none as current. */
export function NavList({ path }: { path: string | null }) {
  return (
    <nav aria-label="Sections" className="no-scrollbar min-w-0 overflow-x-auto">
      <ul className="flex min-w-max items-stretch gap-1">
        {SECTIONS.map(([href, label, owns]) => (
          <li key={href} className="flex">
            <Link
              href={href}
              aria-current={path !== null && owns.some((p) => under(path, p)) ? "page" : undefined}
              className="relative inline-flex min-h-14 items-center px-2.5 text-sm whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:font-medium aria-[current=page]:text-foreground after:absolute after:inset-x-2.5 after:bottom-0 after:h-0.5 after:rounded-full aria-[current=page]:after:bg-primary"
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Markets' sub-tab bar: the current tab is the one whose route matches exactly (Overview is /markets itself). */
export function MarketsTabs() {
  const path = usePathname() ?? "";
  return <TabList path={path} />;
}

export function TabList({ path }: { path: string | null }) {
  return <SectionTabList path={path} label="Markets" tabs={MARKETS_TABS} />;
}

/** Portfolio's sub-tab bar, the same as Markets'. */
export function PortfolioTabs() {
  const path = usePathname() ?? "";
  return <SectionTabList path={path} label="Portfolio" tabs={PORTFOLIO_TABS} />;
}

export function SectionTabList({ path, label, tabs }: { path: string | null; label: string; tabs: Tabs }) {
  return (
    <nav aria-label={label} className="border-b">
      <PillRow listClassName="gap-1">
        {tabs.map(([href, label]) => (
          <li key={href} className="flex">
            <Link
              href={href}
              aria-current={path === href ? "page" : undefined}
              className="inline-flex min-h-11 items-center rounded-t-md px-3 text-sm whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:-mb-px aria-[current=page]:border-b-2 aria-[current=page]:border-primary aria-[current=page]:font-medium aria-[current=page]:text-foreground"
            >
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
