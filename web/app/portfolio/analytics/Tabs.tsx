// D-064 item 1, D-065: the Analytics tab's own tabs — Overview | Performance | Risk | Exposures | Scenarios | Planning — kept in the address
// (?tab=…) with the portfolio and the window, so a tab can be linked and the back button returns to it.
import Link from "next/link";
import PillRow from "@/app/components/PillRow";
import type { Window } from "@/lib/wm/series";

export const TABS = [
  { key: "overview", label: "Overview" },
  { key: "performance", label: "Performance" },
  { key: "risk", label: "Risk" },
  { key: "exposures", label: "Exposures" },
  { key: "scenarios", label: "Scenarios" },
  { key: "planning", label: "Planning" },
] as const;
export type Tab = (typeof TABS)[number]["key"];
export const isTab = (v: unknown): v is Tab => typeof v === "string" && TABS.some((t) => t.key === v);

export const analyticsHref = (p: string, w: Window, tab: Tab) => `/portfolio/analytics?p=${p}&w=${w}${tab === "overview" ? "" : `&tab=${tab}`}`;

export default function Tabs({ portfolio, window, tab }: { portfolio: string; window: Window; tab: Tab }) {
  return (
    <nav aria-label="Analytics view" className="border-b">
      <PillRow listClassName="gap-1">
        {TABS.map((t) => (
          <li key={t.key} className="shrink-0">
            <Link
              href={analyticsHref(portfolio, window, t.key)}
              aria-current={t.key === tab ? "page" : undefined}
              className="-mb-px inline-flex min-h-11 items-center border-b-2 border-transparent px-3 text-sm font-medium text-muted-foreground hover:text-foreground aria-[current=page]:border-foreground aria-[current=page]:text-foreground"
            >
              {t.label}
            </Link>
          </li>
        ))}
      </PillRow>
    </nav>
  );
}
