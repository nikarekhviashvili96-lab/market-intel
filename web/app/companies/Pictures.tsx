// The two pictures of a company's page, drawn on the server without a chart library (SPEC-0026 REQ-2606, REQ-2608, REQ-2621). Both
// draw stored values only, all bars of a picture on one scale; the table beside or under each holds the same figures, and
// data-value carries them for the test. One colour: the name of each part stands beside it, so nothing is told by colour alone.
import type { Period, Row } from "@/lib/companies/view";

const share = (value: number, top: number): string => `${(Math.abs(value) / (top || 1)) * 100}%`;

/** Revenue by fiscal year: a bar for each, its amount above it. */
export function RevenueBars({ row, periods }: { row: Row; periods: Period[] }) {
  const top = Math.max(0, ...row.cells.map((c) => c.value ?? 0));
  return (
    <figure className="flex h-full flex-col gap-3 max-sm:px-3" data-testid="revenue-picture">
      <figcaption className="type-meta text-ink-2">{row.label}, by fiscal year</figcaption>
      <div className="flex flex-1 items-stretch gap-2 sm:gap-4">
        {periods.map(({ key, head }, i) => {
          const cell = row.cells[i];
          const height = cell.value !== null && cell.value > 0 ? share(cell.value, top) : "0%";
          return (
            <div key={key} className="flex min-w-0 flex-1 flex-col">
              {/* the room above the tallest bar holds its amount */}
              <div className="relative min-h-40 flex-1 border-b">
                <div className="absolute inset-x-0 top-6 bottom-0">
                  <div data-bar={key} data-value={cell.value ?? undefined} className="absolute inset-x-0 bottom-0 mx-auto w-full max-w-14 rounded-t-[3px] bg-[var(--bar-fill)]" style={{ height }} />
                  <span className="type-meta absolute inset-x-0 pb-1 text-center leading-tight text-ink-2 tabular-nums" style={{ bottom: height }}>
                    {cell.text}
                  </span>
                </div>
              </div>
              <span className="type-meta pt-1.5 text-center text-ink-2">{head}</span>
            </div>
          );
        })}
      </div>
    </figure>
  );
}

/** "Where the cash went": one small picture a line, bars up for cash that came in and down for cash that went out. */
export function CashPicture({ rows, periods }: { rows: Row[]; periods: Period[] }) {
  const values = rows.flatMap((row) => row.cells.flatMap((c) => c.value ?? []));
  const [up, down] = [Math.max(0, ...values), Math.max(0, ...values.map((v) => -v))];
  return (
    <figure className="flex flex-col gap-4 max-sm:px-3" data-testid="cash-picture">
      <figcaption className="type-meta text-ink-2">Bars above the line are cash that came in, bars below it cash that went out. All stand on one scale.</figcaption>
      <div className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3 lg:grid-cols-6">
        {rows.map((row) => {
          const missing = periods.flatMap(({ head }, i) => (row.cells[i].value === null ? [{ head, reason: row.cells[i].full }] : []));
          return (
            <div key={row.id} className="flex min-w-0 flex-col gap-2" data-picture={row.id}>
              <span className="type-meta font-semibold">{row.label}</span>
              <div aria-hidden="true" className="flex h-28 gap-1.5">
                {periods.map(({ key }, i) => {
                  const value = row.cells[i].value;
                  return (
                    <div key={key} className="flex min-w-0 flex-1 flex-col">
                      <div className="flex min-h-0 flex-col justify-end border-b border-ctl-border" style={{ flex: `${up / (up + down || 1)} 1 0` }}>
                        {value !== null && value > 0 ? <div data-bar={key} data-value={value} className="rounded-t-[2px] bg-[var(--bar-fill)]" style={{ height: share(value, up) }} /> : null}
                      </div>
                      <div className="min-h-0" style={{ flex: `${down / (up + down || 1)} 1 0` }}>
                        {value !== null && value < 0 ? <div data-bar={key} data-value={value} className="rounded-b-[2px] bg-[var(--bar-fill)]" style={{ height: share(value, down) }} /> : null}
                      </div>
                    </div>
                  );
                })}
              </div>
              <span className="type-meta flex justify-between text-ink-3">
                <span>{periods[0].head}</span>
                {periods.length > 1 ? <span>{periods.at(-1)!.head}</span> : null}
              </span>
              {missing.length ? (
                <span className="type-meta leading-tight text-ink-3">
                  {missing.length === periods.length ? "" : `${missing.map((m) => m.head).join(", ")}: `}
                  {[...new Set(missing.map((m) => m.reason))].join("; ")}
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
    </figure>
  );
}
