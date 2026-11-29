// Navigation on every logged-in page (SPEC-0002 REQ-104), with the account links.
import Link from "next/link";
import SignOutButton from "./SignOutButton";

const PAGES = [
  ["/", "Overview"],
  ["/economy", "Economy (US)"],
  ["/georgia", "Economy (Georgia)"],
  ["/series/DGS10", "10Y chart"],
] as const;

export default function AppNav({ current }: { current: string }) {
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center gap-x-4 border-b border-line pb-2 text-sm">
      {PAGES.map(([href, label]) => (
        <Link
          key={href}
          href={href}
          aria-current={current === href ? "page" : undefined}
          className="inline-flex min-h-11 items-center aria-[current=page]:font-semibold aria-[current=page]:underline"
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}

export function AccountLinks() {
  return (
    <nav aria-label="Account" className="flex items-center gap-4 text-sm">
      <Link href="/account/password" className="inline-flex min-h-11 items-center underline">
        Change password
      </Link>
      <SignOutButton />
    </nav>
  );
}
