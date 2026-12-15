// D-064 item 1, D-065: the Analytics tab's own tabs — Overview | Performance | Risk | Exposures | Scenarios | Planning — kept in the address
// (?tab=…) with the portfolio and the window, so a tab can be linked and the back button returns to it.
import PillRow from "@/app/components/PillRow";
import { SEGMENT, SEGMENT_TRACK } from "@/lib/nav";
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

/**
 * The row of tabs. Each is a real link to the tab's address (open in a new tab, copy the link); a plain click is
 * handed to `onPick`, which shows the tab in the browser and puts its address in the address bar (TabPanels.tsx).
 */
export default function Tabs({ tab, hrefOf, onPick }: { tab: Tab; hrefOf: (tab: Tab) => string; onPick: (tab: Tab, href: string) => void }) {
  return (
    <nav aria-label="Analytics view">
      <PillRow tone="track" className={SEGMENT_TRACK} listClassName="gap-1">
        {TABS.map((t) => {
          const href = hrefOf(t.key);
          return (
            <li key={t.key} className="flex shrink-0">
              <a
                href={href}
                aria-current={t.key === tab ? "page" : undefined}
                className={SEGMENT}
                onClick={(e) => {
                  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                  e.preventDefault();
                  onPick(t.key, href);
                }}
              >
                {t.label}
              </a>
            </li>
          );
        })}
      </PillRow>
    </nav>
  );
}
