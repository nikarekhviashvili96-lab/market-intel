// What the price implies, under the three values, and the sensitivity table, behind "Assumptions" (SPEC-0027 REQ-2711, REQ-2713, §4g;
// PLAN-0018 T7). Both are Base's, whichever case the sliders show, and say so. Every figure and sentence is the engine's own.
import ScrollHint from "@/app/components/ScrollHint";
import type { Implied, Num, Table } from "@/lib/companies/valuation";
import { SAY, whole } from "@/lib/companies/valuation-words";
import { cn } from "@/lib/utils";

export function Implies({ implied, old }: { implied: Implied | null; old: boolean }) {
  if (!implied) return null;
  const { sentence, ends } = implied;
  return (
    <p className={cn("type-body max-w-3xl", old && "text-ink-3")} data-testid="valuation-implied" data-old={old}>
      <span className="font-semibold">{SAY.implied}:</span> {whole(sentence)}
      {ends ? ` ${SAY.ends([{ rate: ends.low, value: ends.atLow }, { rate: ends.high, value: ends.atHigh }])}` : ""}
    </p>
  );
}

const BASE_ROW = 2; // two costs below Base's, two above; Base's growth is the first column

export function Sensitivity({ table: { costs, growths, rows }, price, old, headed = true, under = [] }: { table: Table; price: Num | null; old: boolean; /** false where the card around it has the heading already (the lab) */ headed?: boolean; /** SPEC-0027 §4g: the lines under the table, each once; they are no rule */ under?: string[] }) {
  const id = "valuation-table";
  const reasons = [...new Set(rows.flat().flatMap(({ reason }) => (reason ? [reason] : [])))];
  const quiet = !old && "text-ink-2";
  return (
    <section aria-labelledby={headed ? id : undefined} aria-label={headed ? undefined : SAY.table.title} className={cn("flex max-w-3xl flex-col gap-2 border-t pt-4", old && "text-ink-3")} data-testid="valuation-sensitivity" data-old={old}>
      {headed ? (
        <h3 id={id} className="type-body font-semibold">
          {SAY.table.title}
        </h3>
      ) : null}
      <p className={cn("type-meta", quiet)}>{SAY.table.about}</p>
      {/* five columns fit a phone up to 999.99 dollars; beyond that the table scrolls inside its card */}
      <ScrollHint className="relative">
        <table aria-labelledby={headed ? id : undefined} aria-label={headed ? undefined : SAY.table.title} className="w-full border-collapse tabular-nums">
          <thead>
            <tr>
              <td />
              <th colSpan={growths.length} scope="colgroup" className={cn("type-meta px-1 pb-1 text-right font-semibold sm:px-3", quiet)}>
                {SAY.table.across}
              </th>
            </tr>
            <tr>
              <th scope="col" className={cn("type-meta py-1.5 pr-1 text-left font-semibold", quiet)}>
                {SAY.table.corner}
              </th>
              {growths.map(({ text }, column) => (
                <th key={text} scope="col" className={cn("type-meta py-1.5 pl-1.5 text-right whitespace-nowrap sm:px-3", column ? "font-medium" : "font-semibold", quiet)}>
                  {text}%
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, at) => (
              <tr key={costs[at].text} className="border-t">
                <th scope="row" className={cn("type-meta py-2.5 pr-1 text-left whitespace-nowrap", at === BASE_ROW ? "font-semibold" : "font-medium", quiet)}>
                  {costs[at].text}%
                </th>
                {row.map(({ value, nearest }, column) => (
                  <td
                    key={growths[column].text}
                    className={cn("type-meta py-2.5 pl-1.5 text-right whitespace-nowrap sm:px-3 sm:text-[14px]", at === BASE_ROW && column === 0 && "font-bold", nearest && "outline-2 -outline-offset-2 outline-accent")}
                    data-cell={value?.text ?? ""}
                    data-nearest={nearest || undefined}
                  >
                    {value ? value.text : <span aria-label={SAY.none}>{"\u2013"}</span>}
                    {nearest ? <span className="sr-only">, nearest the price</span> : null}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollHint>
      <p className={cn("type-meta", quiet)}>{[SAY.table.base, price && rows.flat().some(({ nearest }) => nearest) ? SAY.table.nearest(price) : "", reasons.length ? SAY.table.empty(reasons) : ""].filter(Boolean).join(" ")}</p>
      {under.map((line) => (
        <p key={line} className={cn("type-body", quiet)} data-testid="valuation-under-table">
          {line}
        </p>
      ))}
    </section>
  );
}
