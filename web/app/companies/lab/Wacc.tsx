"use client";

// View c (D-772): the cost of capital built up step by step. Each part with why, source and day; each step that is calculated opens its
// formula with the engine's figures in it.
import { SectionCard } from "@/app/components/SectionCard";
import type { LabValuation } from "@/lib/companies/lab-ask";
import type { Case, CostStep, Field, LabViews } from "@/lib/companies/valuation";
import { FIELD_NAMES, reasonOf, SAY, unit } from "@/lib/companies/valuation-words";
import { cn } from "@/lib/utils";
import { useOnPaper } from "./on-paper";
import { Figure, type Made } from "./Working";

const MADE: Record<string, { name: string; unit: string }> = {
  beta: { name: SAY.beta, unit: "" },
  cost_of_equity: { name: SAY.equity, unit: "%" },
  cost_of_debt_after_tax: { name: "Cost of debt after tax", unit: "%" },
  wacc_parts: { name: SAY.parts, unit: "%" },
  wacc: { name: SAY.used, unit: "%" },
};
const PARTS: { title: string; about: string; steps: string[] }[] = [
  { title: "1. Cost of equity", about: "What shareholders ask for: the risk-free rate, and the premium of the market for this company's risk.", steps: ["risk_free", "equity_premium", "beta_unlevered", "relever_debt_weight", "tax_capital", "beta", "cost_of_equity"] },
  { title: "2. Cost of debt", about: "What lenders ask for, less the tax the interest saves.", steps: ["debt_spread", "cost_of_debt", "cost_of_debt_after_tax"] },
  { title: "3. Together", about: "Each by its share of the capital, at market value.", steps: ["equity_weight", "debt_weight", "wacc_parts", "wacc"] },
];

export default function Wacc({ valuation, views, which, old }: { valuation: LabValuation; views: LabViews; which: Case; old: boolean }) {
  const paper = useOnPaper();
  const cost = views.cases[which]?.cost_of_capital;
  if (!cost)
    return (
      <SectionCard label="Cost of capital" title="Cost of capital">
        <p className="type-body text-ink-2 max-sm:px-3">There is no cost of capital to show: one of its parts is missing. The three cases on Summary say which.</p>
      </SectionCard>
    );
  const step = (id: string) => cost.steps.find((one) => one.id === id);
  const nameOf = (id: string) => MADE[id]?.name ?? (id in FIELD_NAMES ? FIELD_NAMES[id as Field].name : id);
  const worth = (id: string) => {
    const value = step(id)?.value ?? null;
    return value === null ? SAY.notSet : unit(value, MADE[id]?.unit ?? (id in FIELD_NAMES ? FIELD_NAMES[id as Field].unit : ""));
  };
  const made = (one: CostStep): Made | null => {
    const v = worth;
    const lines = one.operands.map((id): [string, string] => [nameOf(id), v(id)]);
    const said: Record<string, [words: string, figures: string]> = {
      beta: ["Beta without debt \u00d7 (1 + (100% \u2212 tax rate) \u00d7 debt \u00f7 equity). Debt \u00f7 equity is the debt weight over what it leaves of 100%.", `${v("beta_unlevered")} \u00d7 (1 + (100% \u2212 ${v("tax_capital")}) \u00d7 ${v("relever_debt_weight")} \u00f7 (100% \u2212 ${v("relever_debt_weight")})) = ${v("beta")}`],
      cost_of_equity: ["Risk-free rate + beta with debt \u00d7 equity risk premium.", `${v("risk_free")} + ${v("beta")} \u00d7 ${v("equity_premium")} = ${v("cost_of_equity")}`],
      cost_of_debt: ["Risk-free rate + spread.", `${v("risk_free")} + ${v("debt_spread")} = ${v("cost_of_debt")}`],
      cost_of_debt_after_tax: ["Cost of debt \u00d7 (100% \u2212 tax rate): interest lowers the tax.", `${v("cost_of_debt")} \u00d7 (100% \u2212 ${v("tax_capital")}) = ${v("cost_of_debt_after_tax")}`],
      wacc_parts: ["Weight of equity \u00d7 cost of equity + weight of debt \u00d7 cost of debt after tax.", `${v("equity_weight")} \u00d7 ${v("cost_of_equity")} + ${v("debt_weight")} \u00d7 ${v("cost_of_debt_after_tax")} = ${v("wacc_parts")}`],
      wacc: cost.direct ? [step("cost_of_equity")?.value == null ? "Set directly by me: the parts do not make it, and one of them is missing, so there is no cost of equity; the value is carried to the day of the price at this cost." : "Set directly by me: the parts do not make it. Their cost of equity still carries the value to the day of the price.", `${v("wacc_direct")}`] : ["What the parts give: no cost of capital is set directly.", `${v("wacc_parts")}`],
    };
    const its = said[one.id];
    return its && one.operands.length && one.value !== null ? { name: nameOf(one.id), value: v(one.id), words: its[0], figures: its[1], lines, notes: ["The engine calculates with every digit; the figures here are rounded for reading."] } : null;
  };
  return (
    <div className="grid min-w-0 gap-[var(--card-gap)] xl:grid-cols-2 xl:grid-rows-[auto_1fr] xl:[&>*:first-child]:row-span-2" data-testid="lab-cost" data-old={old}>
      {PARTS.map(({ title, about, steps }) => (
        <SectionCard key={title} label={title} title={title} caption={about}>
          <ul className={cn("flex flex-col max-sm:px-3", old && "text-ink-3")}>
            {title.startsWith("3") && cost.line ? <li className="type-body border-t py-2.5">{cost.line}</li> : null}
            {steps.map((id) => {
              const one = step(id);
              if (!one) return null;
              const formula = made(one);
              const { why, source } = id in FIELD_NAMES ? reasonOf(id as Field, which, valuation) : { why: "", source: "" };
              const result = id === steps.at(-1);
              return (
                <li key={id} className={cn("flex items-start justify-between gap-4 border-t py-2.5", result && "font-semibold")} data-step={id}>
                  <div className="min-w-0">
                    <span className={cn("type-body", formula ? "font-semibold" : "font-medium")}>{nameOf(id)}</span>
                    <span className="type-meta block font-normal break-words text-ink-2">
                      {one.origin === "mine" ? `${SAY.mine.charAt(0).toUpperCase()}${SAY.mine.slice(1)}. ` : ""}
                      {formula ? formula.words : why} {paper && formula?.figures?.includes("=") ? `${formula.figures}. ` : ""}
                      {source ? <span className="text-ink-3">{source}.</span> : null}
                    </span>
                  </div>
                  {formula ? <Figure made={formula} className={cn("type-body -my-1.5 font-semibold", result && "text-[19px]")} /> : <span className="type-body font-medium whitespace-nowrap">{worth(id)}</span>}
                </li>
              );
            })}
          </ul>
        </SectionCard>
      ))}
    </div>
  );
}
