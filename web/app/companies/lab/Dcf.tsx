"use client";

// View d (D-772): the full working of the DCF, year by year: free cash flow, discount factor, present value; the terminal value; from the
// business to one share. Every figure is a press that opens its formula, with the engine's own figures in it.
import { SectionCard } from "@/app/components/SectionCard";
import ScrollHint from "@/app/components/ScrollHint";
import type { LabValuation } from "@/lib/companies/lab-ask";
import { at as exact } from "@/lib/companies/lab-picture";
import { parts } from "@/lib/companies/lab-paper";
import { LAB, partName } from "@/lib/companies/lab-words";
import type { Case, Discounting, ForecastYear, LabViews, Num } from "@/lib/companies/valuation";
import { CASE_NAMES, dollars, noValue, reasonOf, SAY } from "@/lib/companies/valuation-words";
import { cn } from "@/lib/utils";
import { useOnPaper } from "./on-paper";
import { Figure, type Made } from "./Working";

const ROUNDED = "The engine calculates with every digit; the figures here are rounded for reading.";
const millions = (one: Num) => `${one.text} million dollars`;
const percent = (one: Num) => `${one.text}%`;
type Row = { name: string; about?: string; made: Made; shown?: string; strong?: boolean };

/** The formulas of one forecast year. */
function yearOf(line: Discounting["years"][number], from: ForecastYear | undefined, rate: Num, middle: boolean): Made[] {
  const when = middle ? `${line.year - 1}.5` : String(line.year);
  const name = (what: string) => `${what}, year ${line.year}`;
  return [
    { name: name("Free cash flow"), value: millions(line.free_cash_flow), words: "Operating profit after tax, less what is reinvested for growth.", figures: from ? `${from.nopat.text} \u2212 ${from.reinvestment.text} = ${line.free_cash_flow.text}` : undefined, lines: from ? [["Operating profit after tax", from.nopat.text], ["Reinvestment", from.reinvestment.text]] : undefined, notes: [ROUNDED] },
    { name: name("Discount factor"), value: line.factor.text, words: middle ? "1 \u00f7 (1 + cost of capital), to the power of the years until the middle of this year: cash comes in through the year." : "1 \u00f7 (1 + cost of capital), to the power of the years until the end of this year.", figures: `1 \u00f7 (1 + ${rate.text}%) ^ ${when} = ${line.factor.text}`, notes: [ROUNDED] },
    { name: name("Present value"), value: millions(line.present_value), words: "Free cash flow \u00d7 discount factor.", figures: `${line.free_cash_flow.text} \u00d7 ${line.factor.text} = ${line.present_value.text}`, notes: [ROUNDED] },
  ];
}

function terminalOf({ terminal: t, years }: Discounting): Row[] {
  const last = years.length;
  const row = (name: string, one: Num, words: string, figures: string, more: Partial<Row> = {}): Row => ({ name, made: { name, value: millions(one), words, figures, notes: [ROUNDED] }, shown: one.text, ...more });
  // §4d, rule A: the return on new capital only starts at this figure, so the years after the forecast are summed one by one
  const fall = t.fall ?? null;
  const value = fall
    ? row(`Value at the end of year ${last}`, t.value, `The free cash flows of the ${fall.years_summed} years after the forecast, each counted back to the end of year ${last} at the cost of capital, and what is left after them: all years after the forecast, as one amount. Profit grows at ${percent(t.growth_forever)} for ever; the return on new capital starts at ${percent(fall.start)} and the part above the cost of capital halves every 5 years (${percent(fall.after_5_years)} five years later, ${percent(fall.after_10_years)} ten years later), so each year puts back a little more of its profit than the year before.`, `A sum of ${fall.years_summed} years, no single division: ${t.value.text}`)
    : row(`Value at the end of year ${last}`, t.value, "Free cash flow \u00f7 (cost of capital \u2212 growth for ever): all years after the forecast, as one amount.", `${t.free_cash_flow.text} \u00f7 (${percent(t.cost_of_capital)} \u2212 ${percent(t.growth_forever)}) = ${t.value.text}`);
  return [
    row(`Operating profit after tax, year ${last + 1}`, t.nopat, `Operating profit of year ${last}, grown once more, less tax.`, `${t.operating_profit_last_year.text} \u00d7 (1 + ${percent(t.growth_forever)}) \u00d7 (100% \u2212 ${percent(t.tax_rate)}) = ${t.nopat.text}`),
    row(fall ? `Reinvestment for growth, year ${last + 1}` : "Reinvestment for growth for ever", t.reinvestment, fall ? `Growth for ever \u00f7 the return on new capital of year ${last + 1} gives the part of that year's profit that has to be put back.` : "Growth for ever \u00f7 return on new capital gives the part of the profit that has to be put back.", `${percent(t.growth_forever)} \u00f7 ${percent(t.return_new_capital)}${t.reinvestment_rate ? ` = ${percent(t.reinvestment_rate)}` : ""}; of ${t.nopat.text} that is ${t.reinvestment.text}`),
    row(`Free cash flow, year ${last + 1}`, t.free_cash_flow, "Operating profit after tax, less that reinvestment.", `${t.nopat.text} \u2212 ${t.reinvestment.text} = ${t.free_cash_flow.text}`),
    value,
    row("Terminal value today", t.present_value, `That amount \u00d7 the discount factor of year ${last}.`, `${t.value.text} \u00d7 ${t.factor.text} = ${t.present_value.text}`, { strong: true, about: `${percent(t.share)} of the value of the business` }),
  ];
}

function shareOf(its: Discounting, count: { why: string; source: string; mine: boolean }, /** a part is missing, so the value is carried at the cost of capital set directly */ noEquity: boolean): Row[] {
  const { bridge, equity, shares, per_share_balance_day: each, carry } = its;
  const signs: Record<string, string> = { "+": "Added", "-": "Taken off" };
  const lines = bridge.map((line): Row | { name: string; none: string } => {
    const name = partName(line.id);
    if (!line.amount || !(line.sign in signs)) return { name, none: line.amount ? `${line.amount.text}, ${line.sign}` : line.sign in signs ? SAY.notStored : line.sign };
    const first = line.id === "operating_assets";
    return {
      name,
      about: first ? "the ten years and the terminal value" : signs[line.sign].toLowerCase(),
      shown: exact(line.amount) === 0 ? line.amount.text : `${line.sign === "-" ? "\u2212" : first ? "" : "+"}${line.amount.text}`,
      made: first
        ? { name, value: millions(line.amount), words: "The present values of the forecast years, and the terminal value today.", figures: `${its.years_sum.text} + ${its.terminal.present_value.text} = ${line.amount.text}`, notes: [ROUNDED] }
        : { name, value: millions(line.amount), words: `${signs[line.sign]} on the way from the value of the business to the value for the shareholders. ${line.origin === "mine" ? "Changed by me." : "From the company's balance sheet; its source stands under Assumptions."}` },
    };
  });
  const added = lines.flatMap((line) => ("made" in line && line.shown && line.shown !== "0" ? [line.shown] : []));
  const out = lines.map((line) => ("made" in line ? line : { name: line.name, made: { name: line.name, value: line.none, words: "It enters no figure of this valuation." }, shown: line.none }));
  const equityRow: Row = { name: "Value for the shareholders", strong: true, shown: equity.text, made: { name: "Value for the shareholders", value: millions(equity), words: "The value of the business with what is added and what is taken off.", figures: `${added.join(" ").replaceAll("\u2212", "\u2212 ").replaceAll("+", "+ ")} = ${equity.text}`, notes: [ROUNDED] } };
  const rest: Row[] = [];
  if (shares) rest.push({ name: "Diluted shares", shown: shares.text, about: "million", made: { name: "Diluted shares", value: `${shares.text} million shares`, words: [count.mine ? "Changed by me. The suggestion:" : "", count.why, count.source && `${count.source}.`].filter(Boolean).join(" ") } });
  if (shares && each) rest.push({ name: "One share on the balance-sheet day", shown: dollars(each), made: { name: "One share on the balance-sheet day", value: dollars(each), words: "Value for the shareholders \u00f7 diluted shares.", figures: `${equity.text} \u00f7 ${shares.text} = ${each.text}`, notes: [ROUNDED] } });
  if (each && carry) rest.push({ name: "One share on the day of the price", strong: true, shown: dollars(carry.per_share_price_day), about: `${carry.days} days later`, made: { name: "One share on the day of the price", value: dollars(carry.per_share_price_day), words: `The value grows at ${noEquity ? "the cost of capital I set directly, since a part is missing and there is then no cost of equity," : "the cost of equity"} from the balance-sheet day to the day of the price.`, figures: `${each.text} \u00d7 (1 + ${percent(carry.rate)}) ^ (${carry.days} \u00f7 365) = ${each.text} \u00d7 ${carry.factor.text} = ${carry.per_share_price_day.text}`, notes: [ROUNDED] } });
  return [...out, equityRow, ...rest];
}

export default function Dcf({ valuation, views, which, old }: { valuation: LabValuation; views: LabViews; which: Case; old: boolean }) {
  const paper = useOnPaper();
  const its = views.cases[which]?.discounting;
  if (!its)
    return (
      <SectionCard label="DCF" title="DCF">
        <div className="type-body flex flex-col gap-2 text-ink-2 max-sm:px-3" data-testid="lab-no-dcf">
          <p>{CASE_NAMES[which]} has no value, so there is no working to show.</p>
          {noValue(valuation).map(({ why }) => (
            <p key={why}>{why}</p>
          ))}
        </div>
      </SectionCard>
    );
  const from = views.cases[which]?.forecast?.years ?? [];
  const made = its.years.map((line) => yearOf(line, from.find((one) => one.year === line.year), its.terminal.cost_of_capital, its.timing === "middle"));
  const rows = [
    { name: "Free cash flow", at: 0 },
    { name: "Discount factor", at: 1 },
    { name: "Present value", at: 2 },
  ];
  const shownOf = (line: Discounting["years"][number]) => [line.free_cash_flow.text, line.factor.text, line.present_value.text];
  const sum: Made = { name: "The forecast years together", value: millions(its.years_sum), words: "The present values of all forecast years, added.", figures: `${its.years.map((line) => line.present_value.text).join(" + ")} = ${its.years_sum.text}`, notes: [ROUNDED] };
  return (
    <div className={cn("flex min-w-0 flex-col gap-[var(--card-gap)]", old && "text-ink-3")} data-testid="lab-working-dcf" data-old={old}>
      <SectionCard label="Year by year" title="Year by year" caption={`${CASE_NAMES[which]}, ${LAB.millions.toLowerCase()}.${paper ? "" : " Press any figure for its formula."}`}>
        {/* on paper five years stand beside each other, so that no figure is made small */}
        {(paper ? parts(0, its.years.length, 5) : [[0, its.years.length]]).map(([from, to]) => (
        <ScrollHint key={from} className="relative max-sm:px-3">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th scope="col" className="type-meta sticky left-0 z-10 bg-card py-1.5 pr-3 text-left font-semibold text-ink-2">
                  Year
                </th>
                {its.years.slice(from, to).map(({ year }) => (
                  <th key={year} scope="col" className="type-meta py-1.5 pl-3 text-right font-semibold text-ink-2">
                    {year}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ name, at }) => (
                <tr key={name} className={cn("border-t", at === 2 && "font-semibold")}>
                  <th scope="row" className={cn("type-body sticky left-0 z-10 bg-card py-1 pr-3 text-left whitespace-nowrap", at === 2 ? "font-semibold" : "font-normal")}>
                    {name}
                  </th>
                  {its.years.slice(from, to).map((line, i) => (
                    <td key={line.year} className="py-1 pl-3 text-right text-[13px]">
                      <Figure made={made[from + i][at]} shown={shownOf(line)[at]} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollHint>
        ))}
        <Lines rows={[{ name: sum.name, made: sum, shown: its.years_sum.text, strong: true }]} />
      </SectionCard>
      <div className="grid min-w-0 gap-[var(--card-gap)] xl:grid-cols-2 xl:items-start">
        <div className="min-w-0">
        <SectionCard label="Terminal value" title="Terminal value" caption={`All years after year ${its.years.length}, ${LAB.millions.toLowerCase()}`}>
          <Lines rows={terminalOf(its)} />
        </SectionCard>
        </div>
        <SectionCard label={LAB.toOneShare} title={LAB.toOneShare} caption={`${LAB.millions}, and dollars a share at the end`}>
          <Lines rows={shareOf(its, { ...reasonOf("share_count", which, valuation), mine: valuation.cases?.[which].inputs.share_count.origin === "mine" }, views.cases[which]?.cost_of_capital?.steps.find((one) => one.id === "cost_of_equity")?.value == null)} />
        </SectionCard>
      </div>
    </div>
  );
}

function Lines({ rows }: { rows: Row[] }) {
  const paper = useOnPaper();
  return (
    <ul className="flex flex-col max-sm:px-3">
      {rows.map(({ name, about, made, shown, strong }) => (
        <li key={name} className={cn("type-body flex items-center justify-between gap-4 border-t py-1", strong && "font-semibold")}>
          <span className="min-w-0">
            {name}
            {about ? <span className="type-meta block font-normal text-ink-2">{about}</span> : null}
            {paper && made.figures ? <span className="type-meta block font-normal text-ink-2">{made.figures}</span> : null}
          </span>
          <Figure made={made} shown={shown} />
        </li>
      ))}
    </ul>
  );
}
