"use client";

// View "Money flow" (SPEC-0028 REQ-2850; D-774 point 3): the cash river of the company's page for the ten forecast years of the case on
// the screen. Every amount is the engine's own text, operating costs among them; this view writes no number of its own. lib/companies/cash-river.ts draws a year only when the engine's own
// figures add up: operating profit less tax less reinvestment is its free cash flow.
import { SectionCard } from "@/app/components/SectionCard";
import { forecastYears } from "@/lib/companies/cash-river";
import { PAPER } from "@/lib/companies/lab-words";
import type { Case, LabViews } from "@/lib/companies/valuation";
import { CASE_NAMES } from "@/lib/companies/valuation-words";
import { cn } from "@/lib/utils";
import CashRiver from "../CashRiver";

/** The names of the five lines, as the table of Forecast writes them. */
const NAMES = { revenue: "Revenue", profit: "Operating profit", tax: "Tax", reinvestment: "Reinvestment", free: "Free cash flow" };

/** Whether a year of this case can be drawn. */
export const hasFlow = (views: LabViews, which: Case): boolean => forecastYears(views.cases[which]?.forecast?.years ?? [], NAMES).some((year) => year.picture);

export default function MoneyFlow({ views, which, old, only }: { views: LabViews; which: Case; old: boolean; /** On paper: the one year it stands still on; null: the first that has a picture. */ only?: string | null }) {
  const all = forecastYears(views.cases[which]?.forecast?.years ?? [], NAMES);
  const one = all.find((year) => year.key === only) ?? all.find((year) => year.picture);
  const years = only === undefined || !one ? all : [one];
  return (
    <SectionCard label="Money flow" title="Money flow, the forecast" caption={`From revenue to lenders and shareholders, in ${CASE_NAMES[which]}`}>
      {years.length ? (
        // while a new answer is on its way the lab says above that the values are from before the change; the block is marked as the other views are
        <div className={cn(old && "text-ink-3")} data-old={old ? "" : undefined}>
          {/* the case is the key: another case starts again at its own first year */}
          <CashRiver key={which} years={years} what="Forecast year" unit="Amounts as in the table of Forecast." testid="money-flow" first paper={only !== undefined} />
          {only === null && one ? <p className="type-meta mt-2 text-ink-2">{PAPER.noYear(one.name)}</p> : null}
        </div>
      ) : (
        <p className="type-body text-ink-2 max-sm:px-3" data-testid="money-flow-none">No forecast years for this case, so there is no picture.</p>
      )}
    </SectionCard>
  );
}
