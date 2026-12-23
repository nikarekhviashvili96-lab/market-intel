"use client";

// The Radar's slim bar (SPEC-0013 REQ-1305): Type, Date range and Sort as three native selects (labelled, keyboard and
// screen-reader friendly, compact on a phone), and "Clear all". A change goes to the address at once — the filters live
// there (lib/radar-query.ts), and a changed filter starts again at page 1.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { useBusy } from "@/lib/busy";
import { RANGES, radarHref, TYPES, type ItemType, type RadarState, type RangeId } from "@/lib/radar-query";
import { cn } from "@/lib/utils";

type State = Omit<RadarState, "page">;

const SELECT =
  "min-h-11 w-full min-w-0 rounded-ctl border border-ctl-border bg-ctl px-2 text-sm text-foreground hover:border-[var(--ctl-border-hover)] hover:bg-ctl-hover sm:w-auto sm:min-h-[var(--ctl-h-sm)] focus-visible:border-accent focus-visible:shadow-[0_0_0_3px_var(--halo)] focus-visible:outline-none";

export default function RadarBar({ state, typeCounts, active }: { state: State; typeCounts: Record<string, number>; active: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  useBusy(pending); // the header's mark runs while the filtered page is on its way
  const go = (change: Partial<State>) => start(() => router.push(radarHref({ ...state, ...change, page: 1 }), { scroll: false }));
  // a sort replaces the current history entry (SPEC-0016 REQ-1621): Back leaves the page instead of undoing the sort
  const sortBy = (byInstitution: boolean) => start(() => router.replace(radarHref({ ...state, byInstitution, page: 1 }), { scroll: false }));
  return (
    <div
      role="group"
      aria-label="Filters"
      aria-busy={pending || undefined}
      className={cn("grid grid-cols-3 items-end gap-2 rounded-panel border bg-panel px-3 py-2 sm:flex sm:flex-wrap sm:items-center sm:gap-x-4", pending && "opacity-70")}
    >
      <label className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground sm:flex-row sm:items-center sm:gap-2">
        Type
        <select
          className={SELECT}
          value={state.type ?? ""}
          onChange={(e) => go({ type: (e.target.value || null) as ItemType | null })}
        >
          <option value="">All types</option>
          {TYPES.map((t) => (
            <option key={t} value={t} disabled={!typeCounts[t] && state.type !== t}>
              {t} ({typeCounts[t] ?? 0})
            </option>
          ))}
        </select>
      </label>
      <label className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground sm:flex-row sm:items-center sm:gap-2">
        Date
        <select className={SELECT} value={state.range} onChange={(e) => go({ range: e.target.value as RangeId })}>
          {RANGES.map((r) => (
            <option key={r.id} value={r.id}>
              {r.id === "all" ? "All dates" : `Last ${r.label}`}
            </option>
          ))}
        </select>
      </label>
      <label className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground sm:flex-row sm:items-center sm:gap-2">
        Sort
        <select className={SELECT} value={state.byInstitution ? "institution" : "newest"} onChange={(e) => sortBy(e.target.value === "institution")}>
          <option value="newest">Newest first</option>
          <option value="institution">By institution</option>
        </select>
      </label>
      {active ? (
        <Link href="/regulatory/radar" scroll={false} className="col-span-3 inline-flex min-h-11 items-center justify-end sm:ml-auto text-sm font-medium text-primary hover:underline sm:min-h-9">
          Clear all
        </Link>
      ) : null}
    </div>
  );
}
