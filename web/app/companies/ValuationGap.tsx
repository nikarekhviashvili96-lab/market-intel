// Beside the three values (the owner, 2026-12-30): one line on what Base would be if new capital kept earning what it earns in the last
// forecast year; and where Base stands far from the price, the two or three assumptions that explain most of the distance. Every figure
// and sentence is the engine's own; a phone gets each assumption as a small group of its own instead of four columns.
import type { Gap, Valuation } from "@/lib/companies/valuation";
import { dollars, SAY, unit } from "@/lib/companies/valuation-words";
import { cn } from "@/lib/utils";

const TEXT = "type-body max-w-3xl";

export function Keeps({ keeps, old }: { keeps: Valuation["keeps"]; old: boolean }) {
  if (!keeps?.base) return null; // Base has no value: the lines on what is missing say why
  return (
    <p className={cn(TEXT, old && "text-ink-3")} data-testid="valuation-keeps" data-old={old}>
      {keeps.sentence ?? keeps.reason}
    </p>
  );
}

const HEADS = [SAY.gap.assumption, SAY.gap.uses, SAY.gap.changed, SAY.gap.value];

export function Distance({ gap, old }: { gap: Gap; old: boolean }) {
  const { head, how, lines, together, overlap, typed, reach } = gap;
  return (
    <section aria-label={head} className={cn("flex max-w-3xl flex-col gap-2 border-t pt-4 max-sm:mx-3", old && "text-ink-3")} data-testid="valuation-gap" data-old={old}>
      <h3 className="type-body font-semibold">{head}</h3>
      <p className={cn("type-meta", !old && "text-ink-2")}>{how}</p>
      {lines.length ? (
        // the roles are written out: a row that is laid out as a grid on a phone is no table row to a screen reader otherwise
        <table role="table" aria-label={head} className="w-full border-collapse tabular-nums max-sm:block">
          <thead role="rowgroup" className="max-sm:hidden">
            <tr role="row">
              {HEADS.map((name, i) => (
                <th key={name} role="columnheader" scope="col" className={cn("type-meta pb-1.5 font-semibold", !old && "text-ink-2", i ? "pl-4 text-right" : "text-left")}>
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup" className="max-sm:block">
            {lines.map(({ id, name, what, unit: of, used, to, value, change, past }) => (
              <tr key={id} role="row" className="border-t align-top max-sm:grid max-sm:grid-cols-[auto_1fr_auto] max-sm:gap-x-3 max-sm:py-2.5" data-gap={id}>
                <th scope="row" role="rowheader" className="type-body text-left font-medium max-sm:col-span-2 sm:py-2.5" data-part>
                  {name}
                  <span className={cn("type-meta block font-normal", !old && "text-ink-2")}>{what}</span>
                </th>
                <Figure label={SAY.gap.uses} value={unit(used, of)} />
                <Figure label={SAY.gap.to} value={unit(to, of)} />
                <td role="cell" className="type-body text-right whitespace-nowrap max-sm:col-start-3 max-sm:row-span-2 max-sm:row-start-1 sm:py-2.5 sm:pl-4" data-part>
                  <span className="sr-only sm:hidden">{SAY.gap.value} </span>
                  <span className="block font-semibold">{dollars(value)}</span>
                  <span className={cn("type-meta block", !old && "text-ink-2")}>{dollars(change)}{past ? SAY.gap.past : ""}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {together ? <p className="type-body font-semibold">{together}</p> : null}
      {reach.waiting || reach.sentence ? (
        <p className="type-body" data-testid="valuation-reach">
          {reach.sentence ?? (
            <>
              <span aria-hidden="true">{"\u2026"}</span>
              <span className="sr-only">{SAY.gap.waiting}</span>
            </>
          )}
        </p>
      ) : null}
      {together || typed ? <p className={cn("type-meta", !old && "text-ink-2")}>{[together && overlap, typed].filter(Boolean).join(" ")}</p> : null}
    </section>
  );
}

/** A figure of an assumption: on a phone with its own words before it, for there is no head of a column. */
function Figure({ label, value }: { label: string; value: string }) {
  return (
    <td role="cell" className="type-body whitespace-nowrap max-sm:type-meta max-sm:row-start-2 max-sm:pt-1 sm:py-2.5 sm:pl-4 sm:text-right" data-part>
      <span className="sm:hidden">{label} </span>
      {value}
    </td>
  );
}
