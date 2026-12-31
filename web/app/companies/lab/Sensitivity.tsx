"use client";

// View f (D-772): Base with one input moved at a time, the largest effect first; the table of the cost of capital against growth for ever, the
// block's own (../ValuationPrice); and growth against margin. Every value is a whole recalculation of the engine.
import { SectionCard } from "@/app/components/SectionCard";
import ScrollHint from "@/app/components/ScrollHint";
import type { LabValuation } from "@/lib/companies/lab-ask";
import { at, scale } from "@/lib/companies/lab-picture";
import { wordsOf } from "@/lib/companies/lab-words";
import type { Field, GrowthByMargin, MovedEnd, OneAtATime } from "@/lib/companies/valuation";
import { dollars, FIELD_NAMES, whole } from "@/lib/companies/valuation-words";
import { cn } from "@/lib/utils";
import { Sensitivity as CostTable } from "../ValuationPrice";

const nameOf = (id: string) => (id === "wacc" ? "Cost of capital" : id === "growth_forever" ? "Growth for ever" : id in FIELD_NAMES ? FIELD_NAMES[id as Field].name : wordsOf(id));

/** A part of a sentence of the engine, standing alone. */
const sentence = (text: string): string => whole(`${text[0].toUpperCase()}${text.slice(1)}`);

export default function Sensitivity({ valuation, old }: { valuation: LabValuation; old: boolean }) {
  const { lab, table, price } = valuation;
  const none = <p className="type-body text-ink-2 max-sm:px-3">Base has no value, so nothing can be moved around it.</p>;
  return (
    <>
      <SectionCard label="One input at a time" title="One input at a time" caption="Base with one input moved and the rest as they are, the largest effect first; dollars a share">
        {lab?.one_at_a_time ? <OneByOne its={lab.one_at_a_time} old={old} /> : none}
      </SectionCard>
      <div className="grid min-w-0 gap-[var(--card-gap)] xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <SectionCard label="Cost of capital against growth for ever" title="Cost of capital against growth for ever">
          <div className="max-sm:px-3 [&>section]:border-t-0 [&>section]:pt-0 xl:[&_td]:px-2 xl:[&_th]:px-2">{table ? <CostTable table={table} price={price} old={old} /> : none}</div>
          {table && lab?.views ? (
            <p className={cn("type-meta max-w-3xl pt-2 max-sm:px-3", old ? "text-ink-3" : "text-ink-2")} data-testid="lab-cost-and-growth-said">
              {lab.views.cost_and_growth_said}
            </p>
          ) : null}
        </SectionCard>
        <SectionCard label="Growth against margin" title="Growth against margin">
          {lab?.growth_by_margin ? <Margins its={lab.growth_by_margin} old={old} /> : none}
        </SectionCard>
      </div>
    </>
  );
}

function OneByOne({ its: { base, lines }, old }: { its: OneAtATime; old: boolean }) {
  const to = scale([at(base), ...lines.flatMap(({ low, high }) => [low.value, high.value].flatMap((one) => (one ? [at(one)] : [])))], 2);
  const middle = to(at(base));
  const end = (one: MovedEnd, unit: string, name: string) => (
    <span className="flex min-w-0 flex-col">
      <span className="type-meta text-ink-2">{one.to ? `at ${one.to.text}${unit}` : name}</span>
      {one.value ? (
        <span className="type-body whitespace-nowrap">
          <span className="font-semibold">{dollars(one.value)}</span> {one.dollars ? <span className="type-meta text-ink-2">{dollars(one.dollars)}</span> : null}
        </span>
      ) : (
        <span className="type-meta text-ink-2">{one.reason}</span>
      )}
    </span>
  );
  return (
    <div className={cn("flex flex-col max-sm:px-3", old && "text-ink-3")} data-testid="lab-one-at-a-time" data-old={old}>
      {lines.map(({ id, unit, used, moved_to, low, high }) => {
        // what it is moved to stands beside the name; what the engine adds to it has a line of its own over the whole width
        const [moved, ...more] = moved_to.split("; ");
        return (
          <div key={id} className="grid items-center gap-x-4 gap-y-1 border-t py-2 sm:grid-cols-[minmax(0,200px)_minmax(0,1fr)_minmax(0,290px)]" data-moved={id}>
            <span>
              <span className="type-body font-semibold">{nameOf(id)}</span>
              <span className="type-meta block text-ink-2">
                {used ? `Base uses ${used.text}${unit}; ` : ""}moved to {moved}
              </span>
            </span>
            <span aria-hidden="true" className="relative h-8">
              {[low, high].map((one, i) => {
                if (!one.value) return null;
                const place = to(at(one.value));
                return <span key={i} className={cn("absolute top-1/2 h-4 min-w-[2px] -translate-y-1/2 rounded-[2px]", old ? "bg-ink-3" : place < middle ? "bg-line-c" : "bg-accent")} style={{ left: `${Math.min(place, middle)}%`, width: `${Math.abs(place - middle)}%` }} />;
              })}
              <span className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-ink" style={{ left: `${middle}%` }} />
            </span>
            <span className="grid grid-cols-2 gap-3">
              {end(low, unit, "low")}
              {end(high, unit, "high")}
            </span>
            {more.length ? <span className={cn("type-meta sm:col-span-full", !old && "text-ink-2")}>{sentence(more.join("; "))}</span> : null}
          </div>
        );
      })}
      <p className="type-meta border-t pt-2 text-ink-2">The upright line is Base, {dollars(base)}. Blue: above it. Grey: below it.</p>
    </div>
  );
}

function Margins({ its: { reason, growth_rates: growths, margins, rows }, old }: { its: GrowthByMargin; old: boolean }) {
  if (reason) return <p className="type-body text-ink-2 max-sm:px-3">{whole(reason)}</p>;
  const reasons = [...new Set(rows.flat().flatMap((cell) => (cell.reason ? [whole(cell.reason)] : [])))];
  const meta = "type-meta py-1.5 font-semibold text-ink-2";
  return (
    <div className={cn("flex flex-col gap-2 max-sm:px-3", old && "text-ink-3")} data-testid="lab-growth-by-margin" data-old={old}>
      <p className="type-meta text-ink-2">Down: revenue growth of years 1 to 5. Across: the operating margin reached. The value of one share in Base, in dollars.</p>
      <ScrollHint className="relative">
        <table aria-label="Growth against margin" className="w-full border-collapse">
          <thead>
            <tr>
              <th scope="col" className={cn(meta, "pr-1 text-left")}>
                Growth
              </th>
              {margins.map((one) => (
                <th key={one.text} scope="col" className={cn(meta, "pl-1.5 text-right whitespace-nowrap sm:px-3 xl:px-1.5")}>
                  {one.text}%
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, down) => (
              <tr key={growths[down].text} className="border-t">
                <th scope="row" className={cn(meta, "py-2.5 pr-1 text-left whitespace-nowrap")}>
                  {growths[down].text}%
                </th>
                {row.map((cell, across) => (
                  <td key={margins[across].text} className={cn("type-meta py-2.5 pl-1.5 text-right whitespace-nowrap sm:px-3 xl:px-1.5 sm:text-[14px]", down === 2 && across === 2 && "font-bold")} data-cell={cell.value?.text ?? ""}>
                    {cell.value ? cell.value.text : <span aria-label="No value">{"\u2013"}</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollHint>
      <p className="type-meta text-ink-2">Bold: Base. {reasons.length ? `A dash: no value. ${reasons.join(" ")}` : ""}</p>
    </div>
  );
}
