// A Performance or Exposures block on its own (night N2, 2026-12-15): what the Analytics page shows inside that tab,
// read and computed for that tab only. The page uses it when the address opens Performance directly; the server
// action of block-action.ts uses it when the tab is first opened in the browser. Read as the signed-in account through
// row-level security, with the same role check as the page (loadPortfolios → gate): a viewer, a signed-out request or
// an unknown portfolio gets nothing.
import { cachedPortfolios as loadPortfolios } from "@/lib/cached";
import { createClient } from "@/lib/supabase/server";
import { isWindow } from "@/lib/wm/series";
import { type Bench, ExposuresTab, isBench, PerformanceTab } from "./Batch2";
import { buildCtx, sinceOf } from "./context";
import { analyticsHref } from "./Tabs";

export type BlockTab = "performance" | "exposures";
export const isBlockTab = (v: unknown): v is BlockTab => v === "performance" || v === "exposures";

/** The tab's block, or null when there is nothing this request may see. Every argument comes from a browser: checked here. */
export async function tabBlock(tab: unknown, p: unknown, w: unknown, b: unknown): Promise<React.ReactNode> {
  if (!isBlockTab(tab) || typeof p !== "string" || !isWindow(w)) return null;
  const bench = isBench(b) ? b : undefined;
  const supabase = await createClient();
  const now = new Date();
  const since = sinceOf(now, tab === "performance");
  const data = await loadPortfolios(supabase, p, since, { autoSelect: false });
  if (data.kind !== "ok" || !data.selected || !data.lots.length) return null;
  const { ctx } = await buildCtx(supabase, data.selected, data.lots, data.instruments, w, since, now, data);
  if (tab === "exposures") return <ExposuresTab ctx={ctx} />;
  const id = data.selected.id;
  return <PerformanceTab ctx={ctx} bench={bench} href={(x: Bench) => `${analyticsHref(id, w, "performance")}&bench=${x}`} />;
}

/** A block the page started reading beside its own data, shown when it is there (the tab's area holds a skeleton until then). */
export async function StartedBlock({ block }: { block: Promise<React.ReactNode> }) {
  return (await block) ?? <p className="rounded-panel border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">Nothing to show here.</p>;
}
