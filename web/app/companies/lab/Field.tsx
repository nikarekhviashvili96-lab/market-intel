"use client";

// The football field (D-774; the owner's repairs of 2026-12-31): one bar for each method from low to high with its middle marked, and the price
// as one line through all. A method without figures shows its name in grey and the reason, and no shape. What is there for orientation has the
// second line colour. A bar opens its working, and in the full form each can be switched off. Nothing is averaged.
import { useId, useState } from "react";
import { SectionCard } from "@/app/components/SectionCard";
import { field, isDrawn, isPoint, type Drawn, type Placed } from "@/lib/companies/lab-picture";
import { barAbout, barName, LAB, wordsOf } from "@/lib/companies/lab-words";
import type { Bar, Num } from "@/lib/companies/valuation";
import { dollars, whole } from "@/lib/companies/valuation-words";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

const ROOM = 11; // percent free at both ends: a figure stands beside each end of a bar
const ROW = "grid items-center gap-x-3 border-t max-sm:gap-y-0 sm:grid-cols-[minmax(0,230px)_minmax(0,1fr)]";

export default function Field({ title, caption, bars, price, old, small = false }: { title: string; caption?: string; bars: Bar[]; price: Num | null; old: boolean; /** Summary: only the bars that have figures, no switches. */ small?: boolean }) {
  const [off, setOff] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const id = useId();
  const there = small ? bars.filter(isDrawn) : bars;
  const drawn = there.filter(isDrawn).filter((bar) => !off.includes(bar.id));
  const placed = field(drawn, price, ROOM);
  return (
    <SectionCard label={title} title={title} caption={caption}>
      <div className={cn("flex flex-col max-sm:px-3", old && "text-ink-3")} data-testid={small ? "lab-field-small" : "lab-field"} data-old={old}>
        {there.map((bar) => {
          const at = isDrawn(bar) ? placed.bars[drawn.indexOf(bar)] : undefined;
          const shown = open === bar.id;
          return (
            <div key={bar.id} data-bar={bar.id}>
              <div className={ROW}>
                <div className="flex min-w-0 items-center gap-2">
                  {small ? null : (
                    <span className="inline-flex size-11 shrink-0 items-center justify-center sm:-ml-3 sm:w-9">
                      <input
                        type="checkbox"
                        aria-label={`Show ${barName(bar)}`}
                        checked={isDrawn(bar) && !off.includes(bar.id)}
                        disabled={!isDrawn(bar)}
                        onChange={(event) => setOff(event.target.checked ? off.filter((one) => one !== bar.id) : [...off, bar.id])}
                        className="size-[18px] accent-[var(--accent)]"
                      />
                    </span>
                  )}
                  {isDrawn(bar) ? (
                    <button type="button" aria-expanded={shown} aria-controls={`${id}${bar.id}`} onClick={() => setOpen(shown ? null : bar.id)} className="group min-h-11 min-w-0 flex-1 py-1.5 text-left">
                      <span className="type-body block leading-snug font-semibold underline decoration-ctl-border decoration-dotted underline-offset-4 group-hover:decoration-solid">{barName(bar)}</span>
                      <span className={cn("type-meta block", !old && "text-ink-2")}>{barAbout(bar)}</span>
                    </button>
                  ) : (
                    <span className="min-w-0 py-1.5 text-ink-3">
                      <span className="type-body block leading-snug font-semibold">{barName(bar)}</span>
                    </span>
                  )}
                  {isDrawn(bar) ? <Range bar={bar} /> : null}
                </div>
                {isDrawn(bar) ? <Plot bar={bar} at={at} price={placed.price} old={old} /> : <p className="type-meta py-2 text-ink-3 max-sm:pt-0" data-reason="">{whole(bar.reason ?? "There are no figures.")}</p>}
              </div>
              {isDrawn(bar) ? (
                <div id={`${id}${bar.id}`} hidden={!shown}>
                  {shown ? <BarWorking bar={bar} /> : null}
                </div>
              ) : null}
            </div>
          );
        })}
        {price && placed.price !== null ? (
          <div className="border-t sm:grid sm:grid-cols-[minmax(0,230px)_minmax(0,1fr)] sm:gap-x-3">
            <span />
            <p className="relative h-7">
              <span className="type-meta absolute top-1.5 -translate-x-1/2 font-semibold whitespace-nowrap" style={{ left: `clamp(48px, ${placed.price}%, calc(100% - 48px))` }} data-testid="lab-field-price">
                Price {dollars(price)}
              </span>
            </p>
          </div>
        ) : null}
        <p className={cn("type-meta mt-1", !old && "text-ink-2")}>
          {small ? "" : "Press a name for its working. "}
          {LAB.neverAveraged}
        </p>
      </div>
    </SectionCard>
  );
}

/** On a phone the two ends stand beside the name: beside the bar there is no room. */
function Range({ bar }: { bar: Drawn }) {
  return (
    <span className="type-body text-right font-semibold whitespace-nowrap sm:hidden" aria-hidden="true">
      {isPoint(bar) ? bar.low.text : `${bar.low.text} to ${bar.high.text}`}
    </span>
  );
}

function Plot({ bar, at, price, old }: { bar: Drawn; at: Placed | undefined; price: number | null; old: boolean }) {
  const colour = old ? "bg-ink-3" : bar.kind === "orientation" ? "bg-line-b" : "bg-accent";
  const point = isPoint(bar);
  const beside = "absolute bg-card top-1/2 -translate-y-1/2 text-[13px] font-semibold whitespace-nowrap max-sm:hidden";
  return (
    <div className="relative h-12 max-sm:h-9 sm:min-h-14">
      <span className="sr-only">{point ? dollars(bar.low) : `from ${dollars(bar.low)} to ${dollars(bar.high)}, the middle ${dollars(bar.middle)}`}</span>
      {price !== null ? <span aria-hidden="true" className="absolute inset-y-0 w-[1.5px] bg-[repeating-linear-gradient(to_bottom,var(--ink-2)_0_4px,transparent_4px_7px)]" style={{ left: `${price}%` }} data-price-line="" /> : null}
      {at ? (
        <span aria-hidden="true" data-from={at.low} data-to={at.high}>
          {point ? (
            <>
              <span className={cn("absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rotate-45", old ? "bg-ink-3" : bar.kind === "orientation" ? "bg-line-b" : "bg-ink")} style={{ left: `${at.low}%` }} data-point="" />
              <span className={beside} style={{ left: `calc(${at.low}% + 16px)` }}>
                {bar.low.text}
              </span>
            </>
          ) : (
            <>
              <span className={beside} style={{ right: `calc(${100 - at.low}% + 8px)` }}>
                {bar.low.text}
              </span>
              <span className={cn("absolute top-1/2 h-5 -translate-y-1/2 rounded-[3px]", colour)} style={{ left: `${at.low}%`, width: `max(3px, ${at.high - at.low}%)` }} data-shape="" />
              {/* a price range has two ends and no middle that says anything */}
              {bar.kind === "orientation" ? null : <span className="absolute top-1/2 h-8 w-1 -translate-x-1/2 -translate-y-1/2 bg-ink" style={{ left: `${at.middle}%` }} data-middle="" />}
              <span className={beside} style={{ left: `calc(${at.high}% + 8px)` }}>
                {bar.high.text}
              </span>
            </>
          )}
        </span>
      ) : null}
    </div>
  );
}

const isRecord = (raw: unknown): raw is Record<string, unknown> => typeof raw === "object" && raw !== null && !Array.isArray(raw);
const isNum = (raw: unknown): raw is Num => isRecord(raw) && typeof raw.text === "string" && "exact" in raw;
/** What the engine hands with a bar, by its name; one that is not here yet stands under its own words. */
const FIGURES: Record<string, { name: string; of?: "money" | "millions" | "rate" | "points" }> = {
  bear: { name: "Bear", of: "money" },
  base: { name: "Base", of: "money" },
  bull: { name: "Bull", of: "money" },
  step: { name: "Each moved by", of: "points" },
  carried_at: { name: "Carried to the day of the price at", of: "rate" },
  discounted_cash_flows: { name: "Discounted cash flows, the same way", of: "money" },
  capital_invested: { name: "Capital in place", of: "millions" },
  returns_above_cost: { name: "Present value of the returns above its cost", of: "millions" },
  multiple_low: { name: "Multiple, low" },
  multiple_middle: { name: "Multiple, median" },
  multiple_high: { name: "Multiple, high" },
  figure: { name: "The company's own figure, twelve months", of: "millions" },
  twelve_months_to: { name: "Twelve months to" },
  shares: { name: "Diluted shares, million" },
  bridge: { name: "Cash and investments less debt", of: "millions" },
  low_day: { name: "Day of the lowest close" },
  high_day: { name: "Day of the highest close" },
  peers: { name: "The multiple of each peer" },
  left_out: { name: "Left out" },
};
const LEFT_OUT = ["apart", "base_timing", "range", "figure_name", "splits", "day", "from", "to", "price"];
const shownAs = (name: string, one: Num): string => ({ money: dollars(one), millions: `${one.text} million dollars`, rate: `${one.text}%`, points: `${one.text} points`, none: one.text })[FIGURES[name]?.of ?? "none"];

/** How a bar is made: the engine's sentence, whether it shares the DCF's forecast, and every figure it hands with the bar. */
export function BarWorking({ bar }: { bar: Drawn }) {
  const plain: [string, string][] = [];
  const said: string[] = [];
  const lists: { name: string; rows: [string, string][] }[] = [];
  const cells: Record<string, unknown>[] = [];
  const read = (figures: Record<string, unknown>) => {
    for (const [name, one] of Object.entries(figures)) {
      const title = FIGURES[name]?.name ?? wordsOf(name);
      if (one === null || LEFT_OUT.includes(name)) continue;
      if (isNum(one)) plain.push([title, shownAs(name, one)]);
      else if (typeof one === "string" && /^\d{4}-\d{2}-\d{2}$/.test(one)) plain.push([title, formatDate(one)]);
      else if (typeof one === "string") said.push(name === "basis" ? one : `${title}: ${one}`);
      else if (name === "cells" && Array.isArray(one)) cells.push(...one.filter(isRecord));
      else if (Array.isArray(one)) {
        const rows = one.filter(isRecord).map((row): [string, string] => [String(row.name ?? row.ticker ?? ""), Object.entries(row).flatMap(([key, value]) => (key === "name" || key === "ticker" ? [] : isNum(value) ? [value.text] : typeof value === "string" ? [value] : [])).join(", ")]);
        if (rows.length) lists.push({ name: title, rows });
      } else if (isRecord(one)) read(one);
    }
  };
  read(bar.figures);
  const costs = [...new Set(cells.flatMap((cell) => (isNum(cell.cost_of_capital) ? [cell.cost_of_capital.text] : [])))];
  const growths = [...new Set(cells.flatMap((cell) => (isNum(cell.growth_forever) ? [cell.growth_forever.text] : [])))];
  const cell = (cost: string, growth: string): string => {
    const one = cells.find((each) => isNum(each.cost_of_capital) && isNum(each.growth_forever) && each.cost_of_capital.text === cost && each.growth_forever.text === growth);
    return one && isNum(one.value) ? one.value.text : "\u2013";
  };
  return (
    <div className="type-body mb-3 flex flex-col gap-2.5 rounded-ctl bg-soft px-4 py-3 text-foreground" data-testid="lab-bar-working">
      <p>{bar.how}</p>
      <p className="font-semibold">{bar.kind === "orientation" ? "No valuation: it only shows where the price has been or is expected." : bar.independent_of_dcf ? "Independent of the DCF: it uses none of its forecast." : "Not independent of the DCF: it stands on the same forecast."}</p>
      {plain.length ? <Rows rows={plain} /> : null}
      {costs.length && growths.length ? (
        <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="The nine valuations">
          <table className="border-collapse text-right">
            <thead>
              <tr className="type-meta text-ink-2">
                <th scope="col" className="py-1 pr-3 text-left font-semibold normal-nums">
                  WACC, by growth for ever
                </th>
                {growths.map((one) => (
                  <th key={one} scope="col" className="px-3 py-1 font-semibold">
                    {one}%
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {costs.map((cost) => (
                <tr key={cost} className="border-t">
                  <th scope="row" className="type-meta py-1.5 pr-3 text-left font-semibold text-ink-2">
                    {cost}%
                  </th>
                  {growths.map((growth) => (
                    <td key={growth} className="px-3 py-1.5">
                      {cell(cost, growth)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {lists.map(({ name, rows }) => (
        <div key={name}>
          <h4 className="type-meta font-semibold text-ink-2">{name}</h4>
          <Rows rows={rows} />
        </div>
      ))}
      {said.map((one) => (
        <p key={one} className="type-meta text-ink-2">
          {whole(one)}
        </p>
      ))}
    </div>
  );
}

function Rows({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="flex max-w-xl flex-col divide-y divide-[var(--rule)]">
      {rows.map(([name, value]) => (
        <div key={name} className="flex justify-between gap-4 py-1.5">
          <dt className="text-ink-2">{name}</dt>
          <dd className="text-right font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
