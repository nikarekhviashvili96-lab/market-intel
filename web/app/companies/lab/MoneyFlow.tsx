"use client";

// View "Money flow" (SPEC-0028 REQ-2850; D-774 point 3): the cash river of the company's page for the ten forecast years of the case on
// the screen. Every amount is the engine's own text; this view writes no number of its own, so operating costs, which the engine does
// not give, are drawn as what is left of revenue and named so. lib/companies/cash-river.ts draws a year only when the engine's own
// figures add up: operating profit less tax less reinvestment is its free cash flow.
import { SectionCard } from "@/app/components/SectionCard";
import { forecastYears } from "@/lib/companies/cash-river";
import type { Case, LabViews } from "@/lib/companies/valuation";
import { CASE_NAMES } from "@/lib/companies/valuation-words";
import CashRiver from "../CashRiver";

/** The names of the five lines, as the table of Forecast writes them. */
const NAMES = { revenue: "Revenue", profit: "Operating profit", tax: "Tax", reinvestment: "Reinvestment", free: "Free cash flow" };

/** Whether a year of this case can be drawn. */
export const hasFlow = (views: LabViews, which: Case): boolean => forecastYears(views.cases[which]?.forecast?.years ?? [], NAMES).some((year) => year.picture);

export default function MoneyFlow({ views, which, only }: { views: LabViews; which: Case; /** On paper: the one year it stands still on; null: the first that has a picture. */ only?: string | null }) {
  const all = forecastYears(views.cases[which]?.forecast?.years ?? [], NAMES);
  const one = all.find((year) => year.key === only) ?? all.find((year) => year.picture);
  const years = only === undefined || !one ? all : [one];
  return (
    <SectionCard label="Money flow" title="Money flow, the forecast" caption={`From revenue to lenders and shareholders, in ${CASE_NAMES[which]}`}>
      {years.length ? (
        <>
          {/* the case is the key: another case starts again at its own first year */}
          <CashRiver key={which} years={years} what="Forecast year" unit="Amounts as in the table of Forecast." testid="money-flow" first />
        </>
      ) : (
        <p className="type-body text-ink-2 max-sm:px-3" data-testid="money-flow-none">No forecast years for this case, so there is no picture.</p>
      )}
    </SectionCard>
  );
}
