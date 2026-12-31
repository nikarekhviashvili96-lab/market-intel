"use client";

// The views of the lab as tabs (D-772 point 3). A grey one can be opened all the same: it says why it is empty. The arrows, Home and End
// move along the row, as in every list of tabs; on a phone the row scrolls inside itself.
import { useId, useRef } from "react";
import { TAB_NAMES, TABS, type Tab } from "@/lib/companies/lab-words";
import { cn } from "@/lib/utils";

const TO: Record<string, (now: number) => number> = { ArrowRight: (now) => (now + 1) % TABS.length, ArrowLeft: (now) => (now + TABS.length - 1) % TABS.length, Home: () => 0, End: () => TABS.length - 1 };

export default function Tabs({ tab, onTab, multiples, children }: { tab: Tab; onTab: (tab: Tab) => void; /** The answer has figures of the peers. */ multiples: boolean; children: React.ReactNode }) {
  const id = useId();
  const row = useRef<HTMLDivElement | null>(null);
  const grey: Partial<Record<Tab, string>> = { "monte-carlo": "later", "money-flow": "later", ...(multiples ? {} : { multiples: "no figures" }) };
  const go = (to: Tab) => {
    onTab(to);
    const [box, one] = [row.current, row.current?.querySelector<HTMLElement>(`[data-tab="${to}"]`)];
    one?.focus({ preventScroll: true });
    if (box && one) box.scrollLeft = one.offsetLeft - (box.clientWidth - one.offsetWidth) / 2;
  };
  return (
    <>
      <div
        ref={row}
        role="tablist"
        aria-label="Views of the valuation"
        onKeyDown={(event) => {
          const step = TO[event.key];
          if (!step) return;
          event.preventDefault();
          go(TABS[step(TABS.indexOf(tab))]);
        }}
        className="relative flex overflow-x-auto border-b [scrollbar-width:none] max-sm:-mx-4 max-sm:px-2"
        data-testid="lab-tabs"
      >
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
            className={cn("relative inline-flex min-h-11 min-w-11 shrink-0 items-center gap-1 px-3 text-[14px] whitespace-nowrap hover:text-foreground", tab === one ? "font-semibold text-primary" : grey[one] ? "text-ink-3" : "text-ink-2")}
          >
            {TAB_NAMES[one]}
            {tab === one ? <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-primary" /> : null}
            {grey[one] ? (
              <span className="type-meta font-normal text-ink-3">
                {"\u00b7"} {grey[one]}
              </span>
            ) : null}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${id}panel`} aria-labelledby={`${id}${tab}`} className="flex min-w-0 flex-col gap-[var(--card-gap)]" data-testid={`lab-${tab}`}>
        {children}
      </div>
    </>
  );
}
