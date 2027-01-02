"use client";

// The working of one bar of the football field, opened under it: the engine's sentence, whether the bar shares the DCF's forecast, and the
// figures it is made of, in named tables. Peers, the company's own multiples and the 52 weeks each have their own (D-777); the bars of the
// DCF and the economic profit list what the engine hands with them. Nothing is calculated here.
import ScrollHint from "@/app/components/ScrollHint";
import { type Marks, marksOf, multipleName } from "@/lib/companies/lab-words";
import type { Drawn } from "@/lib/companies/lab-picture";
import type { Num } from "@/lib/companies/valuation";
import { dollars, SAY, whole } from "@/lib/companies/valuation-words";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useOnPaper } from "./on-paper";

type Rec = Record<string, unknown>;
const isRec = (raw: unknown): raw is Rec => typeof raw === "object" && raw !== null && !Array.isArray(raw);
const isNum = (raw: unknown): raw is Num => isRec(raw) && typeof raw.text === "string" && "exact" in raw;
const recs = (raw: unknown): Rec[] => (Array.isArray(raw) ? raw.filter(isRec) : []);
const NONE = "\u2013";
const figure = (raw: unknown, unit = ""): string => (isNum(raw) ? `${raw.text}${unit}` : NONE);
const money = (raw: unknown): string => (isNum(raw) ? dollars(raw) : NONE);
const million = (raw: unknown): string => (isNum(raw) ? `${raw.text} million dollars` : NONE);
const day = (raw: unknown): string => (typeof raw === "string" ? formatDate(raw) : NONE);
/** A day in a table is a word, not a figure: no figures of one width. */
const isDay = (text: string): boolean => /^[A-Z][a-z]{2} \d/.test(text) || text === AVERAGED;
/** In the place of the day of a share count, for a year whose count is the year's diluted average (the engine's `count_note`; SPEC-0027 §4f). */
const AVERAGED = "Diluted average of the year";
const words = (raw: unknown): string => (typeof raw === "string" ? raw : "");

export default function BarWorking({ bar }: { bar: Drawn }) {
  const { figures } = bar;
  return (
    <div className="type-body mb-3 flex flex-col gap-3 rounded-ctl bg-soft px-4 py-3 text-foreground" data-testid="lab-bar-working">
      <p>{bar.how}</p>
      <p className="font-semibold">{bar.kind === "orientation" ? "No valuation: it only shows where the price has been or is expected." : bar.independent_of_dcf ? "Independent of the DCF: it uses none of its forecast." : "Not independent of the DCF: it stands on the same forecast."}</p>
      {bar.id === "own_multiples" ? <OwnMultiples figures={figures} /> : bar.id.startsWith("peers_") ? <PeerMultiples bar={bar} /> : bar.id === "price_range_52_weeks" ? <Weeks bar={bar} /> : <Listed bar={bar} />}
      {[figures.basis, figures.weakness, figures.average_counts, figures.assumes].filter((one) => typeof one === "string").map((one) => (
        <p key={String(one)} className="type-meta max-w-4xl text-ink-2">
          {whole(String(one))}
        </p>
      ))}
    </div>
  );
}

/** From the lowest to the highest: the multiple, and the value of one share it gives. */
const points = (marks: Marks, of: Rec, values: { low: unknown; middle: unknown; high: unknown }) => (["low", "middle", "high"] as const).map((at) => [marks[at], figure(of[`multiple_${at}`], "\u00d7"), money(values[at])]);

/** Every peer with its multiple, and those left out with the reason; then the marks of the bar and the company's own figures. */
function PeerMultiples({ bar }: { bar: Drawn }) {
  const { figures } = bar;
  const name = multipleName(bar.id);
  return (
    <>
      <Table
        title={`${name} of each peer`}
        head={["Peer", name, "Twelve months to", "Day of the stored close"]}
        rows={recs(figures.peers).map((one) => [words(one.name), figure(one.multiple, "\u00d7"), day(one.twelve_months_to), day(one.stored_close)])}
      />
      <LeftOut title="Peers left out" rows={recs(figures.left_out).map((one) => [words(one.name), words(one.reason)])} />
      <Table title="The bar" head={["", name, "Value a share"]} rows={points(marksOf(figures.range), figures, bar)} />
      <Lines rows={own(figures)} />
    </>
  );
}

/** What the multiples are applied to, and the way to one share. */
const own = (of: Rec, shared: Rec = of): [string, string][] => [
  [`The company's own ${words(of.figure_name)}, twelve months to ${day(of.twelve_months_to)}`, million(of.figure)],
  ...(isNum(shared.bridge) ? [["Cash and investments less debt and other claims", million(shared.bridge)] as [string, string]] : []),
  ["Diluted shares", figure(shared.shares, " million")],
];

/** The multiple the bar uses, open; the others closed behind one press. */
function OwnMultiples({ figures }: { figures: Rec }) {
  const paper = useOnPaper();
  const all = isRec(figures.multiples) ? figures.multiples : {};
  const shown = isRec(all[words(figures.shown)]) ? (all[words(figures.shown)] as Rec) : null;
  const others = Object.entries(all).flatMap(([id, one]) => (id !== figures.shown && isRec(one) ? [{ id, one }] : []));
  const names = others.map(({ one }) => words(one.label)).join(" and ");
  return (
    <>
      {shown ? <OneMultiple of={shown} shared={figures} /> : null}
      {paper ? others.map(({ id, one }) => <OneMultiple key={id} of={one} shared={figures} />) : others.length ? (
        <details className="group border-y">
          <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 font-semibold">
            The same by {names}
            <span aria-hidden="true" className="text-ink-2 transition-transform group-open:rotate-90">
              {"\u203a"}
            </span>
          </summary>
          <div className="flex flex-col gap-5 pb-3">
            {others.map(({ id, one }) => (
              <OneMultiple key={id} of={one} shared={figures} />
            ))}
          </div>
        </details>
      ) : null}
    </>
  );
}

function OneMultiple({ of, shared }: { of: Rec; shared: Rec }) {
  const name = words(of.label);
  const years = recs(of.years);
  return (
    <section aria-label={name} className="flex flex-col gap-3" data-multiple={name}>
      {years.length ? (
        <Table
          title={`${name} at each fiscal year end`}
          head={["Fiscal year", name, "Day of the close", "Day of the share count"]}
          rows={years.map((one) => [String(one.fiscal_year), figure(one.multiple, "\u00d7"), day(one.close_day), typeof one.count_note === "string" ? AVERAGED : day(one.count_day)])}
        />
      ) : null}
      <LeftOut title="Years left out" rows={recs(of.left_out).map((one) => [String(one.fiscal_year), words(one.reason)])} />
      {typeof of.reason === "string" ? (
        <p className="type-meta text-ink-2">{whole(of.reason)}</p>
      ) : (
        <>
          <Table title={`From ${name} to one share`} head={["", name, "Value a share"]} rows={points(marksOf(shared.range), of, { low: of.value_low, middle: of.value_middle, high: of.value_high })} />
          <Lines rows={own(of, shared)} />
        </>
      )}
    </section>
  );
}

function Weeks({ bar }: { bar: Drawn }) {
  const { figures } = bar;
  return (
    <>
      <Table
        title={`${typeof figures.closes === "number" ? `${figures.closes} closes` : "Closes"}, ${day(figures.from)} to ${day(figures.to)}`}
        head={["", "Close", "Day"]}
        rows={[
          ["Lowest", dollars(bar.low), day(figures.low_day)],
          ["The price", dollars(bar.middle), day(figures.to)],
          ["Highest", dollars(bar.high), day(figures.high_day)],
        ]}
      />
      {recs(figures.splits).map((one) => (
        <p key={words(one.day)} className="type-meta text-ink-2">
          Share split on {day(one.day)}, {words(one.ratio)} new shares for each old one: the closes before it are put on the new count.
        </p>
      ))}
    </>
  );
}

/** What the engine hands with the DCF's bars and the economic profit. A figure without a name here is not shown. */
const NAMES: [id: string, name: string, as: (raw: unknown) => string][] = [
  ["step", "Each moved by", (raw) => figure(raw, " points")],
  ["carried_at", "Grown from the balance-sheet day to the day of the price at", (raw) => figure(raw, "%")],
  ["capital_invested", "Capital in place", million],
  ["returns_in_forecast_years", "Returns above its cost in the forecast years, today", million],
  ["returns_after_forecast", "Returns above its cost after the forecast, today", million],
  ["operating_assets", "Together: the value of the operating assets", million],
  ["value", "Value a share by economic profit", money],
  ["discounted_cash_flows", "Value a share by the DCF", money],
  ["apart", "Difference between the two", money],
];
const CASES: [id: string, name: string][] = [["bear", "Bear"], ["base", "Base"], ["bull", "Bull"]];

function Listed({ bar: { figures } }: { bar: Drawn }) {
  const cases = isRec(figures.cases) ? figures.cases : {};
  const several = new Set(recs(figures.cells).flatMap((cell) => (isNum(cell.carried_at) ? [cell.carried_at.text] : []))).size > 1;
  const rows: [string, string][] = [
    ...CASES.flatMap(([id, name]): [string, string][] => (isNum(cases[id]) ? [[name, money(cases[id])]] : [])),
    ...(figures.timing === "middle" || figures.timing === "end" ? [["When in the year the cash is counted, in both", SAY.timings[figures.timing]] as [string, string]] : []),
    ...NAMES.flatMap(([id, name, as]): [string, string][] => (isNum(figures[id]) && !(id === "carried_at" && several) ? [[name, as(figures[id])]] : [])),
  ];
  const cells = recs(figures.cells);
  const texts = (id: string) => [...new Set(cells.flatMap((cell) => (isNum(cell[id]) ? [cell[id].text] : [])))];
  const growths = texts("growth_forever");
  const is = (raw: unknown, text: string) => isNum(raw) && raw.text === text;
  const carried = several; // a part is missing: each cost of capital carries its own valuations, so one rate for all would be wrong
  const returns = cells.some((cell) => isNum(cell.return_new_capital)); // what each cost of capital's valuations used after the last forecast year
  return (
    <>
      <Lines rows={rows} />
      {cells.length ? (
        <Table
          title="Value a share by WACC and growth for ever"
          head={["WACC", ...growths.map((one) => `${one}%`), ...(returns ? ["Return on new capital"] : []), ...(carried ? ["Grown to the day of the price at"] : [])]}
          rows={texts("cost_of_capital").map((cost) => [
            `${cost}%`,
            ...growths.map((growth) => figure(cells.find((cell) => is(cell.cost_of_capital, cost) && is(cell.growth_forever, growth))?.value)),
            ...(returns ? [figure(cells.find((cell) => is(cell.cost_of_capital, cost))?.return_new_capital, "%")] : []),
            ...(carried ? [figure(cells.find((cell) => is(cell.cost_of_capital, cost))?.carried_at, "%")] : []),
          ])}
        />
      ) : null}
    </>
  );
}

function Table({ title, head, rows }: { title: string; head: string[]; rows: string[][] }) {
  return (
    <ScrollHint tone="soft" className="relative">
      <table className="w-full max-w-2xl border-collapse">
        <caption className="type-meta pb-1 text-left font-semibold text-foreground normal-nums">{title}</caption>
        <thead>
          <tr className="type-meta text-ink-2">
            {head.map((name, i) => (
              <th key={i} scope="col" className={cn("py-1.5 align-bottom font-semibold normal-nums", i ? "pl-3 text-right max-sm:pl-2" : "text-left")}>
                {name || <span className="sr-only">Mark</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, ...cells], down) => (
            <tr key={down} className="border-t">
              <th scope="row" className="py-1.5 text-left font-medium normal-nums">
                {name}
              </th>
              {cells.map((cell, i) => (
                <td key={i} className={cn("py-1.5 pl-3 text-right whitespace-nowrap max-sm:pl-2 max-sm:text-[13px]", isDay(cell) && "font-sans normal-nums")}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollHint>
  );
}

function LeftOut({ title, rows }: { title: string; rows: [name: string, why: string][] }) {
  if (!rows.length) return null;
  return (
    <div data-left-out="">
      <h4 className="type-meta font-semibold">{title}</h4>
      <ul className="type-meta flex list-disc flex-col gap-1 pt-1 pl-4 text-ink-2">
        {rows.map(([name, why], i) => (
          <li key={i} className="break-words">
            {/* the engine's sentence may begin with the name itself */}
            {why.includes(name) ? "" : `${name}: `}
            {whole(why)}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Lines({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="flex max-w-2xl flex-col divide-y divide-[var(--rule)]">
      {rows.map(([name, value]) => (
        <div key={name} className="flex justify-between gap-4 py-1.5">
          <dt className="text-ink-2">{name}</dt>
          <dd className="text-right font-medium whitespace-nowrap">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
