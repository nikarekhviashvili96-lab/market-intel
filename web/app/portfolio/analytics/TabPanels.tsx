"use client";

// The Analytics tabs switch in the browser (night N2, 2026-12-15). Overview, Risk, Scenarios and Planning arrive with
// the page, already computed and drawn by the server (`panels`): a click shows another one and writes its address with
// the History API — the server is not asked. Performance and Exposures need data of their own: their block is asked
// for once, the first time the tab is opened (block-action.ts), and kept for this page view; only the tab's own area
// shows a skeleton meanwhile, and the header's mark runs (lib/busy.ts). The address stays the one truth: the open tab
// is read from ?tab=, so Back, a copied address and a refresh work as before. A tab that is not open is not mounted,
// so its charts' code is fetched only when it is first shown.
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, useTransition } from "react";
import { CardSkeleton } from "@/app/components/Skeleton";
import { useBusy } from "@/lib/busy";
import type { Window } from "@/lib/wm/series";
import { loadTabBlock } from "./block-action";
import Tabs, { analyticsHref, isTab, type Tab } from "./Tabs";

type BlockTab = "performance" | "exposures";
type PanelTab = Exclude<Tab, BlockTab>;
const isBlockTab = (t: Tab): t is BlockTab => t === "performance" || t === "exposures";
type Blocks = Partial<Record<BlockTab, React.ReactNode>>;

const FAILED = (
  <p className="rounded-panel border border-dashed px-4 py-10 text-center text-sm text-muted-foreground" data-testid="tab-failed">
    This tab could not be loaded just now — reload the page to try again.
  </p>
);

export default function TabPanels({
  portfolio,
  w,
  bench,
  planningQuery,
  panels,
  blocks,
  footers,
  toolbar,
}: {
  portfolio: string;
  w: Window;
  /** The benchmark choice the address carried, kept on the Performance tab's link. */
  bench?: string;
  /** The what-if and candidate choices the Planning panel was computed with ("&mix=…"), kept on its link. */
  planningQuery: string;
  /** The four tabs that come with the page. */
  panels: Record<PanelTab, React.ReactNode>;
  /** A Performance or Exposures block the server already put in this response (the address opened that tab). */
  blocks: Blocks;
  /** The sources line under the page; Performance and Exposures name one source more. */
  footers: { base: React.ReactNode } & Record<BlockTab, React.ReactNode>;
  /** The buttons beside the tab row (factsheet, methodology). */
  toolbar: React.ReactNode;
}) {
  const t = useSearchParams().get("tab");
  const tab: Tab = isTab(t) ? t : "overview";
  const hrefOf = (x: Tab) => `${analyticsHref(portfolio, w, x)}${x === "performance" && bench ? `&bench=${bench}` : x === "planning" ? planningQuery : ""}`;

  // what was loaded in this page view; a new answer from the server (another window, a saved target) starts it afresh
  const [kept, setKept] = useState<{ of: unknown; blocks: Blocks }>({ of: panels, blocks });
  if (kept.of !== panels) setKept({ of: panels, blocks });
  const have = kept.of === panels ? kept.blocks : blocks;

  const [pending, start] = useTransition();
  useBusy(pending); // the header's mark runs while a block is on its way — never for a tab that is already here
  const asked = useRef<{ of: unknown; tabs: Set<BlockTab> }>({ of: panels, tabs: new Set() });
  const missing = isBlockTab(tab) && !(tab in have) ? tab : null;
  useEffect(() => {
    if (!missing) return;
    if (asked.current.of !== panels) asked.current = { of: panels, tabs: new Set() };
    if (asked.current.tabs.has(missing)) return;
    asked.current.tabs.add(missing);
    start(async () => {
      let block: React.ReactNode;
      try {
        block = (await loadTabBlock(missing, portfolio, w, bench)) ?? FAILED;
      } catch {
        block = FAILED;
      }
      setKept((k) => (k.of === panels ? { of: k.of, blocks: { ...k.blocks, [missing]: block } } : k));
    });
  }, [missing, panels, portfolio, w, bench]);

  const skeleton = <CardSkeleton label={`the ${tab} tab`} />;
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        {/* a phone gives the tabs a line of their own: beside the buttons the row was squeezed to one tab's width */}
        <div className="min-w-0 flex-1 basis-full sm:basis-0">
          <Tabs
            tab={tab}
            hrefOf={hrefOf}
            onPick={(x, href) => {
              if (x !== tab) window.history.pushState(null, "", href);
            }}
          />
        </div>
        <div className="flex flex-wrap gap-2">{toolbar}</div>
      </div>
      <Suspense key={tab} fallback={skeleton}>
        {isBlockTab(tab) ? (tab in have ? have[tab] : skeleton) : panels[tab]}
      </Suspense>
      {isBlockTab(tab) ? footers[tab] : footers.base}
    </>
  );
}
