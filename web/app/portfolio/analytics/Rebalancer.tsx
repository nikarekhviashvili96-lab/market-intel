"use client";

// SPEC-0007 panel 4: asset classes now vs the owner's targets — an editable target column, the drift, a flag when the
// targets do not add up to 100 %, and two donuts (current, target). Targets are saved per portfolio.
import { useActionState, useState } from "react";
import Donut from "@/app/components/Donut";
import { weightPct } from "@/lib/money-format";
import type { AssetClass } from "@/lib/wm/classes";
import { driftTable, targetsOff, targetsTotal } from "@/lib/wm/targets";
import { saveTargets, type ActionState } from "../actions";
import PendingButton from "@/app/components/PendingButton";
import { ActionMessage, buttonClass, inputClass } from "../ui";
import { colorAt } from "../portfolios/colors";
import { cn } from "@/lib/utils";

type Current = { assetClass: AssetClass; label: string; weight: number };

export default function Rebalancer({ portfolioId, current, saved }: { portfolioId: string; current: Current[]; saved: Record<string, number> }) {
  const [state, save, saving] = useActionState<ActionState, FormData>(saveTargets, null);
  const [draft, setDraft] = useState<Record<string, string>>(() =>
    Object.fromEntries(current.map((c) => [c.assetClass, c.assetClass in saved ? String(saved[c.assetClass]) : ""])),
  );
  const typed = new Map(Object.entries(draft).filter(([, v]) => v.trim() !== "").map(([k, v]) => [k, Number(v.replace("%", ""))]));
  const anyTarget = typed.size > 0;
  const rows = driftTable(current, anyTarget ? new Map(current.map((c) => [c.assetClass, typed.get(c.assetClass) ?? 0])) : new Map());
  const total = targetsTotal(typed);
  const off = anyTarget && targetsOff(typed);
  const colour = (k: AssetClass) => colorAt(current.findIndex((c) => c.assetClass === k));
  const slices = (pick: (r: (typeof rows)[number]) => number) =>
    rows.filter((r) => pick(r) > 0).map((r) => ({ name: r.label, color: colour(r.assetClass), count: Math.round(pick(r) * 100) / 100 }));

  return (
    <form action={save} className="flex flex-col gap-4" data-testid="rebalancer">
      <input type="hidden" name="portfolioId" value={portfolioId} />
      <div className="overflow-x-auto">
        <table className="w-full text-xs tabular-nums sm:text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b">
              <th scope="col" className="py-2 text-left font-medium">Asset class</th>
              <th scope="col" className="py-2 text-right font-medium">Current</th>
              <th scope="col" className="py-2 text-right font-medium">Target %</th>
              <th scope="col" className="py-2 text-right font-medium">Drift</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.assetClass} className="border-b last:border-0">
                <th scope="row" className="py-1.5 text-left font-normal">
                  <span className="flex items-center gap-2">
                    <span aria-hidden="true" className="size-2.5 shrink-0 rounded-sm" style={{ background: colour(r.assetClass) }} />
                    {r.label}
                  </span>
                </th>
                <td className="py-1.5 text-right">{weightPct(r.current)}</td>
                <td className="py-1.5 pl-2 text-right">
                  <input
                    name={r.assetClass}
                    inputMode="decimal"
                    aria-label={`Target for ${r.label}, %`}
                    className={cn(inputClass, "ml-auto h-9 w-16 px-2 text-right sm:w-20")}
                    value={draft[r.assetClass] ?? ""}
                    placeholder="0"
                    onChange={(e) => setDraft({ ...draft, [r.assetClass]: e.target.value })}
                  />
                </td>
                <td className={`py-1.5 text-right ${r.drift !== null && Math.abs(r.drift) >= 5 ? "font-semibold text-[var(--warn)]" : ""}`}>
                  {r.drift === null ? "—" : `${r.drift > 0 ? "+" : r.drift < 0 ? "−" : ""}${Math.abs(r.drift).toFixed(2)} pp`}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="text-xs">
              <td className="pt-2 text-muted-foreground">Total</td>
              <td className="pt-2 text-right">100.00%</td>
              <td className={`pt-2 text-right ${off ? "font-semibold text-[var(--down-text)]" : ""}`} data-testid="targets-total">
                {anyTarget ? `${total.toFixed(2)}%` : "—"}
              </td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      {off ? (
        <p role="alert" className="text-sm text-[var(--down-text)]">
          ⚠ The targets add up to {total.toFixed(2)}%, not 100%.
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <PendingButton pending={saving} pendingText="Saving…" className={buttonClass("primary")}>
          Save targets
        </PendingButton>
        <ActionMessage state={state} />
      </div>
      <div className="grid gap-6 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <h3 className="text-xs font-semibold text-muted-foreground uppercase">Current</h3>
          <Donut slices={slices((r) => r.current)} label="Current allocation by asset class" shares />
        </div>
        <div className="flex flex-col gap-2">
          <h3 className="text-xs font-semibold text-muted-foreground uppercase">Target</h3>
          {anyTarget ? <Donut slices={slices((r) => r.target ?? 0)} label="Target allocation by asset class" shares /> : <p className="text-sm text-muted-foreground">No targets yet.</p>}
        </div>
      </div>
    </form>
  );
}
