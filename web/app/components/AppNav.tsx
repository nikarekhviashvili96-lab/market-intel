"use client";

// The page navigation in the header (SPEC-0002 REQ-104, SPEC-0003 REQ-304), on every logged-in page; hidden on the
// login and password-setting pages. One line at every width: on a phone it scrolls sideways, so pages added later
// (News, Radar, Watchlist, Portfolio, Analytics) fit without wrapping. The "10Y chart" link was removed (owner,
// 2026-11-29): the 10-year tile on the Overview opens that chart.
import Link from "next/link";
import { usePathname } from "next/navigation";
import SignOutButton from "./SignOutButton";

export const PAGES = [
  ["/", "Overview"],
  ["/economy", "Economy (US)"],
  ["/georgia", "Economy (Georgia)"],
] as const;

const WITHOUT_NAV = ["/login", "/auth"];

export default function AppNav() {
  const path = usePathname() ?? "/";
  if (WITHOUT_NAV.some((p) => path === p || path.startsWith(`${p}/`))) return null;
  return <NavList path={path} />;
}

/** The links themselves; `path` null (while the page streams in) marks none as current. */
export function NavList({ path }: { path: string | null }) {
  return (
    <nav aria-label="Pages" className="no-scrollbar overflow-x-auto">
      <ul className="flex min-w-max items-stretch gap-1 px-2 sm:px-4 md:px-0">
        {PAGES.map(([href, label]) => (
          <li key={href} className="flex">
            <Link
              href={href}
              aria-current={path === href ? "page" : undefined}
              className="relative inline-flex min-h-11 items-center px-2.5 text-sm whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:font-medium aria-[current=page]:text-foreground after:absolute after:inset-x-2.5 after:bottom-0 after:h-0.5 after:rounded-full aria-[current=page]:after:bg-primary md:min-h-14"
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
