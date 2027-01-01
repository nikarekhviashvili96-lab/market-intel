"use client";

// View b (D-772): the reported years and ten of forecast in one table, on the same lines, with pictures of growth and margin and of the return
// on capital; and why each of the three drivers is what it is. A reported figure that is not there says why.
import { SectionCard } from "@/app/components/SectionCard";
import ScrollHint from "@/app/components/ScrollHint";
import type { LabValuation } from "@/lib/companies/lab-ask";
import { parts } from "@/lib/companies/lab-paper";
import { DRIVERS, type Case, type ForecastYear, type LabViews, type Num } from "@/lib/companies/valuation";
import { CASE_NAMES, FIELD_NAMES, reasonOf, SAY, unit } from "@/lib/companies/valuation-words";
import { cn } from "@/lib/utils";
import { YearLines } from "./Charts";
import { useOnPaper } from "./on-paper";
import { Returns } from "./Summary";

type Line = { id: string; name: string; unit: string; strong?: boolean };
const LINES: Line[] = [
  { id: "revenue", name: "Revenue", unit: "", strong: true },
  { id: "growth", name: "Growth", unit: "%" },
  { id: "margin", name: "Operating margin", unit: "%" },
  { id: "operating_profit", name: "Operating profit", unit: "" },
  { id: "tax_rate", name: "Tax rate", unit: "%" },
  { id: "tax", name: "Tax", unit: "" },
  { id: "nopat", name: "Operating profit after tax", unit: "" },
  { id: "sales_to_capital", name: "Sales to capital", unit: "\u00d7" },
  { id: "reinvestment", name: "Reinvestment", unit: "" },
  { id: "free_cash_flow", name: "Free cash flow", unit: "", strong: true },
  { id: "invested_capital", name: "Invested capital", unit: "" },
  { id: "return_on_capital", name: "Return on capital", unit: "%" },
];
const isNum = (raw: unknown): raw is Num => typeof raw === "object" && raw !== null && "text" in raw;

export default function Forecast({ valuation, views, which, old }: { valuation: LabValuation; views: LabViews; which: Case; old: boolean }) {
  const paper = useOnPaper();
  const past = views.history.years;
  const next = views.cases[which]?.forecast?.years ?? [];
  const cases = valuation.cases!;
  const years = [...past.map((year) => String(year.fiscal_year)), ...next.map((year) => `year ${year.year}`)];
  const all = (id: string): (Num | null)[] => [...past.map((year) => year[id]), ...next.map((year) => (year as unknown as Record<string, unknown>)[id])].map((one) => (isNum(one) ? one : null));
  const reasons = [...new Set(LINES.flatMap(({ id }) => past.flatMap((year) => (typeof year[`${id}_reason`] === "string" ? [String(year[`${id}_reason`])] : []))))];
  const own = (year: ForecastYear, id: string) => (year as unknown as Record<string, unknown>)[`${id}_origin`] === "mine";
  return (
    <>
      <div className="grid min-w-0 gap-[var(--card-gap)] xl:grid-cols-2">
        <SectionCard label="Growth and margin" title="Growth and margin" caption={`Reported years, and the forecast in ${CASE_NAMES[which]}`}>
          <YearLines label="Revenue growth and operating margin over the reported years and the forecast. Every figure stands in the table below." series={[{ name: "Margin", colour: "a", values: all("margin") }, { name: "Growth", colour: "b", values: all("growth") }]} years={years} history={past.length} unit="%" old={old} />
        </SectionCard>
        {/* the same picture stands under Summary, so the printed document holds it once */}
        {paper ? null : <Returns valuation={valuation} views={views} which={which} old={old} />}
      </div>
      <SectionCard label="Why these assumptions" title="Why these assumptions" caption={paper ? undefined : "Each can be moved under Assumptions"}>
        <ul className={cn("flex flex-col max-sm:px-3", old && "text-ink-3")}>
          {DRIVERS.map((driver) => {
            const { why, source } = reasonOf(driver, which, valuation);
            const { used, origin } = cases[which].inputs[driver];
            return (
              <li key={driver} className="flex items-start justify-between gap-4 border-t py-2.5">
                <span className="min-w-0">
                  <span className="type-body font-semibold">{FIELD_NAMES[driver].name}</span>
                  <span className="type-meta block break-words text-ink-2">
                    {origin === "mine" ? "Changed by me. " : ""}
                    {why} {source ? <span className="text-ink-3">{source}.</span> : null}
                  </span>
                </span>
                <span className="type-body font-semibold whitespace-nowrap">{used === null ? SAY.notSet : unit(used, FIELD_NAMES[driver].unit)}</span>
              </li>
            );
          })}
        </ul>
      </SectionCard>
      <SectionCard label="All years" title="All years" caption="Millions of dollars, and percent where it says so. The shaded years are the forecast.">
        {/* on paper the reported years stand apart from the forecast, five beside each other: no figure is made small */}
        {(paper ? parts(past.length, next.length, 5) : [[0, years.length]]).map(([from, to]) => (
        <ScrollHint key={from} className="relative max-sm:px-3">
          <table className={cn("w-full border-collapse", old && "text-ink-3")} data-testid="lab-years" data-old={old}>
            <thead>
              <tr>
                <th scope="col" className="type-meta sticky left-0 z-10 bg-card py-1.5 pr-3 text-left font-semibold text-ink-2">
                  Year
                </th>
                {years.slice(from, to).map((name, i) => (
                  <th key={name} scope="col" className={cn("type-meta px-2 py-1.5 text-right font-semibold whitespace-nowrap text-ink-2", from + i >= past.length && "bg-soft")}>
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {LINES.map(({ id, name, unit: of, strong }) => (
                <tr key={id} className="border-t" data-line={id}>
                  <th scope="row" className={cn("type-body sticky left-0 z-10 bg-card py-2 pr-3 text-left whitespace-nowrap max-sm:max-w-32 max-sm:whitespace-normal", strong ? "font-semibold" : "font-normal")}>
                    {name}
                  </th>
                  {all(id).slice(from, to).map((one, at) => {
                    const i = from + at;
                    const mine = i >= past.length && own(next[i - past.length], id);
                    return (
                      <td key={years[i]} className={cn("px-2 py-2 text-right text-[13px] whitespace-nowrap", i >= past.length && "bg-soft", (strong || mine) && "font-semibold")}>
                        {one ? `${one.text}${of}` : <span aria-label="No figure">{"\u2013"}</span>}
                        {mine ? <span className="sr-only">, changed by me</span> : null}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollHint>
        ))}
        <p className="type-meta mt-2 text-ink-2 max-sm:px-3">
          {views.return_on_capital_basis.said} Free cash flow of a reported year: {views.history.free_cash_flow_said.charAt(0).toLowerCase()}
          {views.history.free_cash_flow_said.slice(1)}
          {past.length ? " The tax of a reported year is not shown: only its rate is stored." : ""} {reasons.length ? `A dash: ${reasons.join(" ")}` : ""}
        </p>
      </SectionCard>
    </>
  );
}
