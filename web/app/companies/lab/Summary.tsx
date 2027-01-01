"use client";

// The first view of the lab (D-772 view a, D-774 point 1): what it is worth, against which price, and why. The three cases, where the value
// comes from, the return on capital against its cost, every method that has figures beside the price, and what to know before reading.
import { useState } from "react";
import { flushSync } from "react-dom";
import { SectionCard } from "@/app/components/SectionCard";
import type { LabValuation } from "@/lib/companies/lab-ask";
import { isDrawn } from "@/lib/companies/lab-picture";
import { LAB } from "@/lib/companies/lab-words";
import { CASES, type Bar, type Case, type LabViews, type Num } from "@/lib/companies/valuation";
import { CASE_NAMES, caseToOpen, lastYear, noValue, SAY, SLIDER_NAMES, warningLines, whole } from "@/lib/companies/valuation-words";
import { cn } from "@/lib/utils";
import { CasesTable } from "../ValuationValues";
import { Waterfall, YearLines } from "./Charts";
import Field from "./Field";
import { useOnPaper } from "./on-paper";
import { reach } from "./Rail";

const MOST = 4;
const BESIDE = 5; // so many bars of the football field are about as high as the chart
const isNum = (raw: unknown): raw is Num => typeof raw === "object" && raw !== null && "text" in raw;

export default function Summary({ valuation, views, which, onCase, bars, implied, old }: { valuation: LabValuation; views: LabViews; which: Case; /** Opens another case in the rail; none on paper, where nothing is pressed. */ onCase?: (of: Case) => void; bars: Bar[]; implied: boolean; old: boolean }) {
  const { cases, price, priceDay } = valuation;
  const its = views.cases[which];
  const reasons = noValue(valuation);
  const day = its?.summary?.day === "balance sheet" ? "the balance-sheet day" : priceDay;
  return (
    <>
      <SectionCard label={LAB.cases} title={LAB.cases}>
        <div className="flex flex-col gap-2 max-sm:px-3 [&_caption]:sr-only" data-testid="lab-cases" data-old={old}>
          <CasesTable valuation={valuation} old={old} />
          <p className="type-meta text-ink-2">{price ? SAY.close(price, priceDay) : SAY.noClose}</p>
          {cases!.base.value ? <p className="type-meta text-ink-2" data-testid="lab-careful">{LAB.careful}</p> : null}
          {CASES.some((name) => cases![name].value?.text.startsWith("\u2212")) ? <p className="type-body">{SAY.belowZero}</p> : null}
          {reasons.map(({ why, todo, slider, cases: without }) => (
            <p key={why} className="type-body" data-testid="lab-no-case">
              <span className="font-semibold">{why}</span> {todo.replace(" below ", ` under ${SAY.assumptions} `)}{" "}
              {/* what is missing is one press away: the slider itself, in the rail or in the sheet of a phone */}
              {slider ? (
                <button type="button" onClick={() => {
                    // the slider of a case that lacks the value, never the open case's when that one has its value: the rail is drawn again before the jump
                    const to = caseToOpen(slider, without, which);
                    if (to !== which) flushSync(() => onCase?.(to));
                    reach(slider);
                  }} className="inline-flex min-h-11 min-w-11 items-center font-semibold text-primary underline underline-offset-2 sm:min-h-6 print:hidden" data-testid="lab-set" data-for={slider} data-case={caseToOpen(slider, without, which)}>
                  Go to {SLIDER_NAMES[slider].name}
                </button>
              ) : null}
            </p>
          ))}
          {valuation.order ? <p className="type-meta text-ink-2">{SAY.order}</p> : null}
        </div>
      </SectionCard>
      <SectionCard label={LAB.comesFrom} title={LAB.comesFrom} caption={`${CASE_NAMES[which]}, dollars a share${day ? ` on ${day}` : ""}`}>
        {its?.summary ? <Waterfall walk={its.summary} price={price} priceDay={priceDay} old={old} /> : <p className="type-body text-ink-2 max-sm:px-3">{CASE_NAMES[which]} has no value, so there are no parts to show.</p>}
      </SectionCard>
      {/* few bars stand beside the chart; many need the whole width to be told apart, and would leave the chart's card half empty */}
      <div className={cn("grid min-w-0 gap-[var(--card-gap)]", bars.filter(isDrawn).length <= BESIDE && "xl:grid-cols-2")}>
        <Returns valuation={valuation} views={views} which={which} old={old} />
        <Field small title={LAB.methods} caption="The methods that have figures; all of them under Scenarios" bars={bars} price={price} old={old} />
      </div>
      <Before valuation={valuation} implied={implied} old={old} />
    </>
  );
}

/** Return on capital against its cost: reported years and forecast in one picture. */
export function Returns({ valuation, views, which, old }: { valuation: LabValuation; views: LabViews; which: Case; old: boolean }) {
  const past = views.history.years;
  const next = views.cases[which]?.forecast?.years ?? [];
  const cost = valuation.cost.used;
  const reasons = [...new Set([...past.flatMap(({ return_on_capital_reason: why }) => (typeof why === "string" ? [why] : [])), ...next.flatMap(({ return_on_capital_reason: why }) => (why ? [why] : []))])];
  const returns = [...past.map(({ return_on_capital: one }) => (isNum(one) ? one : null)), ...next.map((year) => year.return_on_capital)];
  const end = returns.findLast((one) => one !== null);
  return (
    <SectionCard label={LAB.returns} title={LAB.returns} caption={`${past.length ? `${past.length} reported years and ` : ""}${next.length} of forecast in ${CASE_NAMES[which]}, on each year's ${views.return_on_capital_basis.name}`}>
      <div data-testid="lab-returns" data-old={old}>
        <YearLines
          label={`${LAB.returns}: ${end ? `the last forecast year earns ${end.text}%` : "no return can be shown"}${cost ? `, the cost of capital is ${cost.text}%` : ""}. The figures of every year stand under Forecast.`}
          series={[
            { name: "Return", colour: "a", values: returns, below: end !== undefined && end !== null && cost !== null && Number(end.exact) < Number(cost.exact) },
            ...(cost ? [{ name: "WACC", colour: "b" as const, values: returns.map(() => cost), below: end !== undefined && end !== null && Number(end.exact) >= Number(cost.exact) }] : []),
          ]}
          years={[...past.map((year) => String(year.fiscal_year)), ...next.map((year) => `year ${year.year}`)]}
          history={past.length}
          unit="%"
          old={old}
        />
        {reasons.length ? <p className="type-meta mt-1 text-ink-2 max-sm:px-3">Years without a mark: {reasons.join(" ")}</p> : null}
      </div>
    </SectionCard>
  );
}

/** What weakens or explains the values, short: the rest behind one press (D-772 point 4). */
function Before({ valuation, implied, old }: { valuation: LabValuation; implied: boolean; old: boolean }) {
  const paper = useOnPaper();
  const [more, setAll] = useState(false);
  const all = more || paper; // on paper nobody can press "N more"
  const { keeps } = valuation;
  const lines = [...new Set([keeps?.base ? (keeps.sentence ?? keeps.reason) : null, implied && valuation.implied ? whole(valuation.implied.sentence) : null, valuation.asIf.sales, lastYear(valuation), valuation.gap?.reach ?? null, ...warningLines(valuation)].filter((one) => one !== null))];
  if (!lines.length) return null;
  return (
    <SectionCard label={SAY.before} title={SAY.before}>
      <div className={cn("max-sm:px-3", old && "text-ink-3")} data-testid="lab-before" data-old={old}>
        <ul className="type-body flex max-w-5xl list-disc flex-col gap-1.5 pl-4">
          {lines.slice(0, all ? lines.length : MOST).map((one) => (
            <li key={one} className="break-words">
              {one}
            </li>
          ))}
        </ul>
        {lines.length > MOST && !paper ? (
          <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="type-body mt-1 inline-flex min-h-11 min-w-11 items-center font-semibold text-primary underline underline-offset-2">
            {all ? SAY.fewer : SAY.more(lines.length - MOST)}
          </button>
        ) : null}
      </div>
    </SectionCard>
  );
}
