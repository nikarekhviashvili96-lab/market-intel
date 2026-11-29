"use client";

// Two-level navigation (owner, 2026-11-29). The header's nav lists the site's sections — today only Markets (later
// Portfolio and Companies, shown once they are built); a section's own sub-tabs sit under the header (MarketsTabs).
// Both stay on one line at every width and scroll sideways on a phone. Hidden on the login and password-setting pages.
import Link from "next/link";
import { usePathname } from "next/navigation";
import SignOutButton from "./SignOutButton";

/** [href, label, the paths that belong to the section] */
export const SECTIONS: readonly (readonly [string, string, readonly string[]])[] = [
  ["/markets", "Markets", ["/markets", "/series"]],
];

/** Markets' sub-tabs: each its own route, loading only its own data. */
export const MARKETS_TABS = [
  ["/markets", "Overview"],
  ["/markets/us-economy", "US Economy"],
  ["/markets/georgia", "Georgia"],
  ["/markets/news", "News"],
  ["/markets/radar", "Radar"],
] as const;

const WITHOUT_NAV = ["/login", "/auth"];

const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

export default function AppNav() {
  const path = usePathname() ?? "/";
  if (WITHOUT_NAV.some((p) => under(path, p))) return null;
  return <NavList path={path} />;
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
  return (
    <nav aria-label="Markets" className="no-scrollbar -mx-4 overflow-x-auto border-b px-4 sm:mx-0 sm:px-0">
      <ul className="flex min-w-max gap-1">
        {MARKETS_TABS.map(([href, label]) => (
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
      </ul>
    </nav>
  );
}

export function AccountLinks() {
  return (
    <nav aria-label="Account" className="flex items-center gap-2 text-sm">
      <Link
        href="/account/password"
        className="inline-flex min-h-11 items-center rounded-md px-3 text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        Change password
      </Link>
      <SignOutButton />
    </nav>
  );
}
