"use client";

// SPEC-0007: the Analytics tab's portfolio picker and window switch (both kept in the address: ?p=…&w=…, with the open tab), and the
// per-ticker asset class choice that saves at once.
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { Portfolio } from "@/lib/load-portfolio";
import { ASSET_CLASSES, classInfo, type AssetClass } from "@/lib/wm/classes";
import { WINDOWS, type Window } from "@/lib/wm/series";
import { analyticsHref, isTab, type Tab } from "./Tabs";
import { setAssetClass } from "../actions";
import { inputClass } from "../ui";
import PillRow from "@/app/components/PillRow";
import { useBusyStart } from "@/lib/busy";
import { cn } from "@/lib/utils";


/** With `selected` null (no ?p=) the list starts on "Choose a portfolio to analyse" and the window switch is hidden. */
export function Picker({ portfolios, selected, window }: { portfolios: Portfolio[]; selected: Portfolio | null; window: Window }) {
  // the open tab is read from the address: the tabs switch in the browser (TabPanels.tsx), so the server's value can be old
  const t = useSearchParams().get("tab");
  const tab: Tab = isTab(t) ? t : "overview";
  const href = (p: string, w: Window) => analyticsHref(p, w, tab);
  const router = useRouter();
  const go = useBusyStart(); // the header's mark runs while the chosen portfolio is on its way
  const open = (id: string) => go(() => router.push(href(id, window)));
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs font-medium text-muted-foreground sm:max-w-xs sm:flex-none">
        Portfolio
        <select className={inputClass} value={selected?.id ?? ""} onChange={(e) => e.target.value && open(e.target.value)}>
          {selected ? null : (
            <option value="" disabled>
              Choose a portfolio to analyse
            </option>
          )}
          {portfolios.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      {selected ? (
        <nav aria-label="Window" className="min-w-0 max-w-full">
          <PillRow as="div" tone="muted" className="w-fit rounded-panel bg-muted p-1" listClassName="gap-1">
          {WINDOWS.map((w) => (
            <Link
              key={w}
              href={href(selected.id, w)}
              // no fetch ahead: these addresses change with every tab switch, and a switch must not ask the server
              prefetch={false}
              aria-current={w === window ? "page" : undefined}
              className="inline-flex min-h-11 min-w-12 shrink-0 items-center justify-center rounded-ctl px-3 text-sm font-medium text-muted-foreground hover:text-foreground aria-[current=page]:bg-accent aria-[current=page]:text-accent-on sm:min-h-9"
            >
              {w}
            </Link>
          ))}
          </PillRow>
        </nav>
      ) : null}
    </div>
  );
}

export type ClassRow = { symbol: string; assetClass: AssetClass; defaultClass: AssetClass; overridden: boolean; guessed: boolean };

export function ClassTable({ rows }: { rows: ClassRow[] }) {
  return (
    <ul className="flex flex-col divide-y text-sm" data-testid="asset-classes">
      {rows.map((r) => (
        <li key={r.symbol} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <span className="min-w-0">
            <span className="font-semibold">{r.symbol}</span>{" "}
            <span className="text-xs text-muted-foreground">
              → {classInfo(r.assetClass).etf}
              {r.overridden ? " · your choice" : r.guessed ? " · a guess — choose one" : " · from Yahoo"}
            </span>
          </span>
          <form action={setAssetClass} className="flex items-center gap-2">
            <input type="hidden" name="symbol" value={r.symbol} />
            <select
              name="assetClass"
              aria-label={`Asset class of ${r.symbol}`}
              className={cn(inputClass, "h-9 w-52")}
              defaultValue={r.overridden ? r.assetClass : ""}
              onChange={(e) => e.currentTarget.form?.requestSubmit()}
            >
              <option value="">Default ({classInfo(r.defaultClass).label})</option>
              {ASSET_CLASSES.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label} ({c.etf})
                </option>
              ))}
            </select>
          </form>
        </li>
      ))}
    </ul>
  );
}
