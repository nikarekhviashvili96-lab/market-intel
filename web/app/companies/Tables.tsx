// The tables of a company's page (SPEC-0026 REQ-2603, REQ-2604, REQ-2615, REQ-2621). A cell holds a stored value, or the reason why
// there is none in a few words: never blank, never a zero, never a bare dash. "restated" stands in the cell; a value that rests on a
// failed audit check carries † and the line under the table names the check.
import { Fragment } from "react";
import ScrollHint from "@/app/components/ScrollHint";
import type { Cell, Period, Row } from "@/lib/companies/view";
import { cn } from "@/lib/utils";
import { ExplainButton } from "./Explain";

function Value({ cell }: { cell: Cell }) {
  if (cell.reason !== null) {
    return (
      <span className="type-meta inline-block font-sans leading-tight whitespace-normal text-ink-3" data-reason={cell.reason} title={cell.reason}>
        <span aria-hidden="true">{cell.text}</span>
        <span className="sr-only">{cell.reason}</span>
      </span>
    );
  }
  return (
    <span title={cell.full} data-value={cell.value}>
      <span className="whitespace-nowrap">
        {cell.text}
        {cell.failed.length ? (
          <>
            <span aria-hidden="true">†</span>
            <span className="sr-only"> audit check failed</span>
          </>
        ) : null}
      </span>
      {cell.restated ? <span className="type-meta block font-sans leading-tight text-ink-2">restated</span> : null}
    </span>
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

const HEAD = "type-meta font-semibold text-ink-2";

/** One measure a row, the periods side by side. With more than two periods the name takes a line of its own on a phone, so that
 *  every value has room. `under`: words that stand below a row, over its whole width. The roles are written out, because a grid row is no table row to every screen reader. */
export function YearTable({ label, rows, periods, under }: { label: string; rows: Row[]; periods: Period[]; under?: React.ReactNode[] }) {
  const wide = periods.length > 2;
  // on a phone every column is as wide as the longest number of the table (13 px figures, 7.8 px each, and the †), so that numbers
  // never run into each other; when the columns then need more than the card has, the table scrolls in its own box
  const longest = Math.max(50, ...rows.flatMap((row) => row.cells.map((c) => (c.reason === null ? Math.ceil(c.text.length * 7.8) + (c.failed.length ? 9 : 3) : 0))));
  const columns = { "--columns": periods.length, "--column": `${longest}px` } as React.CSSProperties;
  const line = wide ? "max-sm:grid max-sm:grid-cols-[repeat(var(--columns),minmax(var(--column),1fr))]" : "";
  return (
    <ScrollHint className="max-sm:px-3">
      <table role="table" aria-label={label} className="relative w-full text-sm max-sm:text-[13px]" style={columns}>
        <thead role="rowgroup">
          <tr role="row" className={cn("border-b", line)}>
            <th role="columnheader" className={cn("py-2 text-left", HEAD, wide && "max-sm:sr-only")}>
              Measure
            </th>
            {periods.map(({ key, name, head }) => (
              <th key={key} role="columnheader" title={name} className={cn("py-2 pl-1 text-right align-bottom sm:pl-4", HEAD)}>
                {head}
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
                  <th role="rowheader" scope="row" className={cn("py-0.5 text-left font-normal", wide && "max-sm:col-span-full")}>
                    <ExplainButton label={row.label} words={row.words} details={row.details} />
                  </th>
                  {same ? (
                    <td role="cell" colSpan={periods.length} className={cn("py-2 pl-2 text-right sm:pl-4", wide && "max-sm:col-span-full max-sm:pt-0 max-sm:pl-0 max-sm:text-left")}>
                      <span className="type-meta font-sans text-ink-3" data-reason={row.cells[0].reason}>
                        {row.cells[0].full}
                      </span>
                    </td>
                  ) : (
                    row.cells.map((cell, i) => (
                      <td key={i} role="cell" className={cn("py-2 text-right align-middle tabular-nums sm:pl-4", wide ? "pl-0.5 max-sm:pt-0" : "pl-2")}>
                        <Value cell={cell} />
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

// Both tables are "relative": the words that are only read out are placed absolutely, and would else widen the page past the
// edge of the box the table scrolls in.

/** One period a row, the measures side by side: for a few measures over many periods. */
export function PeriodTable({ label, rows, periods }: { label: string; rows: Row[]; periods: Period[] }) {
  return (
    <ScrollHint className="max-sm:px-3">
      <table aria-label={label} className="relative w-full text-sm">
        <thead>
          <tr className="border-b">
            <th className={cn("py-2 text-left align-bottom", HEAD)}>Year</th>
            {rows.map((row) => (
              <th key={row.id} className="py-0.5 pl-3 text-right align-bottom text-xs [&_button]:text-right">
                <ExplainButton label={row.label} words={row.words} details={row.details} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {periods.map(({ key, name, head }, i) => (
            <tr key={key} className="border-b last:border-b-0" data-row={key}>
              <th scope="row" title={name} className="py-2.5 text-left font-normal text-ink-2">
                {head}
              </th>
              {rows.map((row) => (
                <td key={row.id} className="py-2.5 pl-3 text-right align-middle tabular-nums">
                  <Value cell={row.cells[i]} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollHint>
  );
}
