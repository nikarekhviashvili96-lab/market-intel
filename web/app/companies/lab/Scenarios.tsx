"use client";

// View e (D-772): the football field with every method, and Bear, Base and Bull side by side with all assumptions and outcomes. What he
// changed stands in the cases themselves, marked, with the suggestion under it and the value at the suggestions beside it.
import { SectionCard } from "@/app/components/SectionCard";
import ScrollHint from "@/app/components/ScrollHint";
import type { LabValuation } from "@/lib/companies/lab-ask";
import { LAB, RAIL, TO_ONE_SHARE } from "@/lib/companies/lab-words";
import { CASES, type Bar, type Field as Id, type LabViews, type Num, type Scenario } from "@/lib/companies/valuation";
import { CASE_NAMES, dollars, FIELD_NAMES, SAY, unit, weakLines } from "@/lib/companies/valuation-words";
import { cn } from "@/lib/utils";
import Field from "./Field";
import { useOnPaper } from "./on-paper";

const GROUPS: { title: string; fields: Id[] }[] = [...RAIL.map(({ title, sliders, fields }) => ({ title, fields: [...sliders, ...fields] })), { title: LAB.toOneShare, fields: TO_ONE_SHARE }];
const MILLIONS = FIELD_NAMES.cash.unit;
const plain = (one: Num) => one.text; // the row says that it is in millions
const percent = (one: Num) => `${one.text}%`;
const OUTCOMES: { name: string; of: (one: Scenario) => Num | null; as: (one: Num) => string; strong?: boolean }[] = [
  { name: "Value of a share", of: (one) => one.value, as: dollars, strong: true },
  { name: "Difference from the price", of: (one) => one.difference, as: percent },
  { name: "Cost of capital in use", of: (one) => one.cost_of_capital, as: percent },
  { name: "Value of the operating assets, million dollars", of: (one) => one.operating_assets, as: plain },
  { name: "Value for the shareholders, million dollars", of: (one) => one.equity, as: plain },
  { name: "Terminal value, share of the value", of: (one) => one.terminal_share, as: percent },
];

export default function Scenarios({ valuation, views, bars, old }: { valuation: LabValuation; views: LabViews; bars: Bar[]; old: boolean }) {
  const paper = useOnPaper();
  const { cases } = views.scenarios;
  const mine = CASES.some((name) => Object.values(cases[name]?.assumptions ?? {}).some((one) => one?.origin === "mine"));
  const there = CASES.filter((name) => cases[name]);
  const words = (id: Id, one: Num | string | null) => (one === null ? SAY.notSet : one === "middle" || one === "end" ? SAY.timings[one] : FIELD_NAMES[id].unit === MILLIONS && typeof one !== "string" ? one.text : unit(one, FIELD_NAMES[id].unit));
  const row = "border-t align-top";
  const head = "type-body normal-nums bg-card py-2 pr-3 text-left font-normal max-sm:max-w-32 max-sm:text-[13px]";
  const figure = "type-body py-2 pl-4 text-right whitespace-nowrap max-sm:pl-2 max-sm:text-[13px]";
  return (
    <>
      <Field title={LAB.field} caption={`Dollars a share${valuation.priceDay ? ` on ${valuation.priceDay}` : ""}. Dashed: the price.`} bars={bars} price={valuation.price} old={old} />
      <SectionCard label="Bear, Base and Bull side by side" title="Bear, Base and Bull side by side" caption={mine ? "With my changes; each one is marked, with the suggestion under it" : "At the suggestions: nothing is changed"}>
        <ScrollHint className="relative max-sm:px-3">
          <table className={cn("w-full border-collapse", old && "text-ink-3")} data-testid="lab-scenarios" data-old={old}>
            <thead>
              <tr>
                <th scope="col" className="type-meta py-1.5 text-left font-semibold text-ink-2">
                  Outcome
                </th>
                {there.map((name) => (
                  <th key={name} scope="col" className="type-body py-1.5 pl-4 text-right font-semibold">
                    {CASE_NAMES[name]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {OUTCOMES.map(({ name, of, as, strong }) => (
                <tr key={name} className={row}>
                  <th scope="row" className={head}>
                    {name}
                  </th>
                  {there.map((one) => {
                    const value = of(cases[one]!);
                    return (
                      <td key={one} className={cn(figure, strong && "font-semibold sm:text-[17px]")}>
                        {value ? as(value) : <span className="text-ink-2">{strong ? SAY.none : "\u2013"}</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
              {mine ? (
                <tr className={row}>
                  <th scope="row" className={head}>
                    The same at the suggestions
                  </th>
                  {there.map((one) => {
                    const value = cases[one]!.at_suggestions;
                    return (
                      <td key={one} className={figure}>
                        {value ? dollars(value) : "\u2013"}
                      </td>
                    );
                  })}
                </tr>
              ) : null}
            </tbody>
            {GROUPS.map(({ title, fields }) => (
              <tbody key={title}>
                <tr className={row}>
                  <th colSpan={there.length + 1} scope="colgroup" className="type-meta pt-5 pb-1.5 text-left font-semibold text-ink-2">
                    {title}
                  </th>
                </tr>
                {fields
                  .filter((id) => there.some((name) => cases[name]!.assumptions[id]))
                  .map((id) => (
                    <tr key={id} className={row} data-assumption={id}>
                      <th scope="row" className={head}>
                        {id === "wacc_direct" ? SAY.direct : FIELD_NAMES[id].name}
                        {FIELD_NAMES[id].unit === MILLIONS ? ", million" : ""}
                      </th>
                      {there.map((name) => {
                        const one = cases[name]!.assumptions[id];
                        return (
                          <td key={name} className={cn(figure, one?.origin === "mine" && "font-semibold")}>
                            {one ? words(id, one.used) : "\u2013"}
                            {one && one.origin !== "mine" && valuation.weak[name].some((mark) => mark.id === id) ? (
                              <span className="type-meta block font-normal whitespace-normal text-ink-2 normal-nums" data-weak>
                                Weak: a stand-in
                              </span>
                            ) : null}
                            {one?.origin === "mine" ? (
                              <span className="type-meta block font-normal whitespace-normal text-ink-2 normal-nums">
                                {SAY.mine}
                                {one.suggestion === null ? "" : `; suggested ${words(id, one.suggestion)}`}
                              </span>
                            ) : null}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
              </tbody>
            ))}
          </table>
        </ScrollHint>
        {/* on paper the same sentences stand under the three cases of Summary, so the printed document holds them once */}
        {valuation.range && !paper ? (
          <p className={cn("type-body mt-3 max-w-3xl max-sm:px-3", old && "text-ink-3")} data-testid="valuation-range">
            {valuation.range}
          </p>
        ) : null}
        {valuation.alike && !paper ? (
          <p className={cn("type-body mt-3 max-w-3xl max-sm:px-3", old && "text-ink-3")} data-testid="valuation-two-in-three">
            {valuation.alike.line}
          </p>
        ) : null}
        {valuation.steady && !paper ? (
          <p className={cn("type-body mt-3 max-w-3xl max-sm:px-3", old && "text-ink-3")} data-testid="valuation-steady">
            {valuation.steady}
          </p>
        ) : null}
        {weakLines(valuation).map((line) => (
          <p key={line} className={cn("type-body mt-3 max-w-3xl max-sm:px-3", old && "text-ink-3")} data-testid="lab-scenarios-weak">
            {line}
          </p>
        ))}
      </SectionCard>
    </>
  );
}
