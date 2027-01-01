"use client";

// The views of the lab as tabs (D-772 point 3), in the form of the site's rows of sections (D-792): PillRow's track, which on a phone
// scrolls and shows that more follows, and its segments. A grey one can be opened all the same: it says why it is empty; Monte Carlo, which
// is not there yet, looks as if it could not be pressed. The arrows, Home and End move along the row, as in every list of tabs.
import { useId, useRef } from "react";
import PillRow from "@/app/components/PillRow";
import { TAB_NAMES, TABS, type Tab } from "@/lib/companies/lab-words";
import { SEGMENT, SEGMENT_TRACK } from "@/lib/nav";
import { cn } from "@/lib/utils";

/** The site's segment, for a tab: the open one filled as the open section is, the others with an edge, and a ground under the mouse. */
const OPEN = "aria-selected:bg-[var(--seg-on)] aria-selected:font-semibold aria-selected:text-foreground aria-selected:shadow-[var(--seg-shadow)]";
const EDGE = "border border-ctl-border hover:border-ctl-border-hover hover:bg-[var(--seg-on)] aria-selected:border-primary";

const TO: Record<string, (now: number) => number> = { ArrowRight: (now) => (now + 1) % TABS.length, ArrowLeft: (now) => (now + TABS.length - 1) % TABS.length, Home: () => 0, End: () => TABS.length - 1 };

export default function Tabs({ tab, onTab, multiples, children }: { tab: Tab; onTab: (tab: Tab) => void; /** The answer has figures of the peers. */ multiples: boolean; children: React.ReactNode }) {
  const id = useId();
  const row = useRef<HTMLDivElement | null>(null);
  const grey: Partial<Record<Tab, string>> = { "monte-carlo": "later", ...(multiples ? {} : { multiples: "no figures" }) };
  const go = (to: Tab) => {
    onTab(to);
    const box = row.current?.querySelector<HTMLElement>("[role=tablist]");
    const one = box?.querySelector<HTMLElement>(`[data-tab="${to}"]`);
    one?.focus({ preventScroll: true });
    if (box && one) box.scrollLeft = one.offsetLeft - (box.clientWidth - one.offsetWidth) / 2;
  };
  return (
    <>
      <div
        ref={row}
        onKeyDown={(event) => {
          const step = TO[event.key];
          if (!step || (event.target as HTMLElement).getAttribute("role") !== "tab") return; // the row's own two arrows are buttons
          event.preventDefault();
          go(TABS[step(TABS.indexOf(tab))]);
        }}
        data-testid="lab-tabs"
      >
        <PillRow as="div" role="tablist" label="Views of the valuation" tone="track" className={SEGMENT_TRACK} listClassName="gap-1">
        {TABS.map((one) => (
          <button
            key={one}
            type="button"
            role="tab"
            id={`${id}${one}`}
            aria-selected={tab === one}
            aria-controls={`${id}panel`}
            tabIndex={tab === one ? 0 : -1}
            onClick={() => go(one)}
            data-tab={one}
            className={cn(SEGMENT, "min-w-11 shrink-0 gap-1", OPEN, one === "monte-carlo" ? "cursor-default border border-transparent text-ink-3 hover:text-ink-3" : cn(EDGE, grey[one] && "text-ink-3"))}
          >
            {TAB_NAMES[one]}
            {grey[one] ? (
              <span className="type-meta font-normal text-ink-3">
                {"\u00b7"} {grey[one]}
              </span>
            ) : null}
          </button>
        ))}
        </PillRow>
      </div>
      <div role="tabpanel" id={`${id}panel`} aria-labelledby={`${id}${tab}`} className="flex min-w-0 flex-col gap-[var(--card-gap)]" data-testid={`lab-${tab}`}>
        {children}
      </div>
    </>
  );
}
