// The tables of a company's page (SPEC-0026 REQ-2603, REQ-2604, REQ-2615, REQ-2621). A cell holds a stored value, or the reason why
// there is none in a few words: never blank, never a zero, never a bare dash. A figure is a button: a tap opens its source, its
// formula and every note. Under "More detail" "restated" stands in the cell and a value that rests on a failed audit check carries †,
// with the line under the table that names the check; on the main view (`quiet`) both are told only behind the tap. A quarter made
// on the assumption that nothing was changed twice within a year says so in both (SPEC-0027 §4o).
import { Fragment } from "react";
import ScrollHint from "@/app/components/ScrollHint";
import { formatDate } from "@/lib/format";
import { ASSUMES } from "@/lib/companies/quarters";
import { NO_DIVISOR, NO_MEANING, ofRow, type Cell, type Period, type Row } from "@/lib/companies/view";
import { cn } from "@/lib/utils";
import { ExplainButton, FigureButton } from "./Explain";

// room for a finger on a phone; on a wide screen the figure keeps the line's own height
export const TAP = "inline-flex min-h-11 min-w-11 items-center justify-end text-right sm:min-h-0 sm:min-w-0 hover:underline hover:decoration-ctl-border hover:underline-offset-4";

function Value({ cell, row, period, quiet }: { cell: Cell; row: Row; period: Period; quiet: boolean }) {
  if (cell.reason !== null) {
    return (
      <span className="type-meta inline-block font-sans leading-tight whitespace-normal text-ink-3 max-sm:py-2" data-reason={cell.reason} title={cell.full}>
        {/* a ratio that would divide by a loss has something to say; every other reason waits behind the row's name */}
        <span aria-hidden="true">{!quiet ? cell.text : cell.reason === NO_DIVISOR ? NO_MEANING : "no figure"}</span>
        <span className="sr-only">{cell.full}</span>
      </span>
    );
  }
  return (
    <FigureButton {...ofRow(row)} period={period.name} shown={`${cell.text}${cell.restated && !quiet ? " restated" : ""}${cell.calculated && !quiet ? " calculated" : ""}${cell.assumes ? ` ${ASSUMES}` : ""}`} className={TAP}>
      <span title={cell.full} data-value={cell.value}>
        <span className="relative whitespace-nowrap">
          {cell.text}
          {cell.failed.length && !quiet ? (
            <>
              <span aria-hidden="true" className="absolute left-full">†</span>
              <span className="sr-only"> audit check failed</span>
            </>
          ) : null}
        </span>
        {cell.restated && !quiet ? <span className="type-meta block font-sans leading-tight text-ink-2"> restated</span> : null}
        {cell.calculated && !quiet ? <span className="type-meta block font-sans leading-tight text-ink-2" data-calculated=""> calculated</span> : null}
        {/* wherever the figure is shown, also in the short table: it rests on an assumption (SPEC-0027 §4o); its panel says on which amounts */}
        {cell.assumes ? <span className="type-meta block font-sans leading-tight whitespace-normal text-ink-2" data-assumes=""> {ASSUMES}</span> : null}
      </span>
    </FigureButton>
  );
}

/** What † means under this table; nothing when no cell carries it. */
export function FailedNote({ rows }: { rows: Row[] }) {
  const names = [...new Set(rows.flatMap((row) => row.cells.flatMap((c) => c.failed)))];
  return names.length ? (
    <p className="type-meta mt-3 text-ink-2 max-sm:px-3" data-testid="failed-note">
      † Audit check failed: {names.join("; ")}.
    </p>
  ) : null;
}

/** The first column of a table whose other columns move under it. */
const STILL = "sticky left-0 z-10 bg-card pr-2 max-sm:w-[132px] max-sm:min-w-[132px] max-sm:pl-3 sm:min-w-44 after:absolute after:inset-y-0 after:right-0 after:border-r after:border-rule sm:after:hidden after:content-['']";
export const HEAD = "type-meta font-semibold text-ink-2";

/** One measure a row, the periods side by side. With more than two periods the name takes a line of its own on a phone, so that
 *  every value has room; such a table stands only under "More detail" there. `still`: the name keeps its place at the left while the columns
 *  move under it, and the box opens at the newest one, at the right (the quarters). `under`: words that stand below a row, over its whole
 *  width. `quiet`: the main view. The roles are written out, because a grid row is no table row to every screen reader. */
export function YearTable({ label, rows, periods, under, quiet = false, still = false }: { label: string; rows: Row[]; periods: Period[]; under?: React.ReactNode[]; quiet?: boolean; still?: boolean }) {
  const wide = periods.length > 2 && !still;
  // on a phone every column is as wide as the longest number of the table (12 px figures, 7.2 px each, in a table of
  // several years, else 13 px and 7.8; and the room between two columns, in which the † hangs), so that numbers never run into each other; when the columns then need
  // more than the card has, the table scrolls in its own box
  const longest = Math.max(50, ...rows.flatMap((row) => row.cells.map((c) => (c.reason === null ? Math.ceil(c.text.length * (wide ? 7.2 : 7.8)) + 8 : 0))));
  const columns = { "--columns": periods.length, "--column": `${longest}px` } as React.CSSProperties;
  const line = wide ? "max-sm:grid max-sm:grid-cols-[repeat(var(--columns),minmax(var(--column),1fr))]" : "";
  // the † hangs to the right of its figure: in the last column it needs room, or the box cuts it off
  const hangs = !quiet && rows.some((row) => row.cells.at(-1)?.failed.length);
  return (
    <ScrollHint className={cn(still ? "max-sm:pr-3 [direction:rtl]" : "max-sm:px-3", hangs && "sm:pr-2.5")} fromRight={still}>
      <table role="table" aria-label={label} className={cn("relative w-full text-sm [direction:ltr]", wide ? "max-sm:text-xs" : "max-sm:text-[13px]")} style={columns}>
        <thead role="rowgroup">
          <tr role="row" className={cn("border-b", line)}>
            <th role="columnheader" className={cn("py-2 text-left", HEAD, wide && "max-sm:sr-only", still && cn(STILL, "align-bottom"))}>
              Measure
            </th>
            {periods.map(({ key, name, head, end }) => (
              <th key={key} role="columnheader" title={name} className={cn("py-2 pl-1 text-right align-bottom sm:pl-4", HEAD)}>
                <span className="block whitespace-nowrap">{head}</span>
                {/* every column names the day its period ended */}
                <span className={cn("block font-normal normal-nums", still && "whitespace-nowrap")} data-ends="">{formatDate(end)}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map((row, n) => {
            const same = row.cells.length > 1 && row.cells.every((c) => c.reason !== null && c.reason === row.cells[0].reason);
            return (
              <Fragment key={row.id}>
                <tr role="row" data-row={row.id} className={cn(!under && "border-b last:border-b-0", line)}>
                  <th role="rowheader" scope="row" className={cn("py-0.5 text-left font-normal", wide && "max-sm:col-span-full", still && STILL, still && n % 2 === 1 && "bg-[image:linear-gradient(var(--zebra),var(--zebra))]")}>
                    <ExplainButton {...ofRow(row)} />
                    {row.over ? <span className="type-meta block pb-1.5 leading-tight text-ink-2" data-over="">{row.over}</span> : null}
                  </th>
                  {same ? (
                    <td role="cell" colSpan={periods.length} className={cn("py-2 pl-2 text-right sm:pl-4", wide && "max-sm:col-span-full max-sm:pt-0 max-sm:pl-0 max-sm:text-left")}>
                      <span className="type-meta font-sans text-ink-3" data-reason={row.cells[0].reason}>
                        {quiet && row.cells[0].reason === NO_DIVISOR ? (
                          <>
                            <span aria-hidden="true">{NO_MEANING}</span>
                            <span className="sr-only">{row.cells[0].full}</span>
                          </>
                        ) : (
                          row.cells[0].full
                        )}
                      </span>
                    </td>
                  ) : (
                    row.cells.map((cell, i) => (
                      <td key={i} role="cell" className={cn("text-right align-middle tabular-nums max-sm:py-0 sm:py-2 sm:pl-4", wide ? "pl-0.5" : "pl-2")}>
                        <Value cell={cell} row={row} period={periods[i]} quiet={quiet} />
                      </td>
                    ))
                  )}
                </tr>
                {under ? (
                  <tr role="row" className="border-b last:border-b-0" style={{ background: "transparent" }}>
                    <td role="cell" colSpan={periods.length + 1} className="pt-1 pb-3 text-left font-sans normal-nums" data-under={row.id}>
                      {under[n]}
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </ScrollHint>
  );
}

// The table is "relative": the words that are only read out are placed absolutely, and would else widen the page past the edge
// of the box the table scrolls in.
