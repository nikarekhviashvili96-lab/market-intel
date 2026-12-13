"use client";

// D-065 (owner's Batch 2) item 8: the owner's IPS limits for a portfolio — max volatility, max drawdown and a range per
// asset class — saved per portfolio (portfolio.ips, portfolio.ips_ranges). Blank = no limit.
import { useActionState } from "react";
import { ASSET_CLASSES } from "@/lib/wm/classes";
import PendingButton from "@/app/components/PendingButton";
import { saveIps, type ActionState } from "../actions";
import { ActionMessage, buttonClass, inputClass } from "../ui";
import { cn } from "@/lib/utils";

export type IpsSaved = { maxVolatility: number | null; maxDrawdown: number | null; ranges: Record<string, { min: number; max: number }> };

const pctText = (v: number | null) => (v === null ? "" : String(Math.round(v * 10000) / 100));

export default function IpsForm({ portfolioId, saved }: { portfolioId: string; saved: IpsSaved }) {
  const [state, save, saving] = useActionState<ActionState, FormData>(saveIps, null);
  const small = cn(inputClass, "h-9 w-16 px-2 text-right sm:w-20");
  return (
    <form action={save} className="flex flex-col gap-4" data-testid="ips-form">
      <input type="hidden" name="portfolioId" value={portfolioId} />
      <div className="flex flex-wrap gap-4">
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          Max volatility, % a year
          <input name="maxVolatility" inputMode="decimal" defaultValue={pctText(saved.maxVolatility)} placeholder="none" className={cn(inputClass, "w-32")} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          Max drawdown, % fall
          <input name="maxDrawdown" inputMode="decimal" defaultValue={pctText(saved.maxDrawdown)} placeholder="none" className={cn(inputClass, "w-32")} />
        </label>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs sm:text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b">
              <th scope="col" className="py-2 text-left font-medium">Asset class range</th>
              <th scope="col" className="py-2 text-right font-medium">Min %</th>
              <th scope="col" className="py-2 text-right font-medium">Max %</th>
            </tr>
          </thead>
          <tbody>
            {ASSET_CLASSES.map((c) => (
              <tr key={c.key} className="border-b last:border-0">
                <th scope="row" className="py-1 text-left font-normal">{c.label}</th>
                <td className="py-1 text-right">
                  <input name={`${c.key}_min`} inputMode="decimal" aria-label={`${c.label} minimum, %`} defaultValue={saved.ranges[c.key]?.min ?? ""} className={cn(small, "ml-auto")} />
                </td>
                <td className="py-1 pl-2 text-right">
                  <input name={`${c.key}_max`} inputMode="decimal" aria-label={`${c.label} maximum, %`} defaultValue={saved.ranges[c.key]?.max ?? ""} className={cn(small, "ml-auto")} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <PendingButton pending={saving} pendingText="Saving…" className={buttonClass("primary")}>
          Save limits
        </PendingButton>
        <ActionMessage state={state} />
      </div>
    </form>
  );
}
