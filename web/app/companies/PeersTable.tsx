"use client";

// The table of Peers (SPEC-0026 REQ-2613, REQ-2615, REQ-2621): the measures down, the companies across. On a phone it has three columns, this
// company beside one peer, and a row of buttons that changes the peer; "best" is always the best of the whole set. A figure, an empty
// one too, is a button that opens its source, its formula and its notes, or the reason why there is none.
import Link from "next/link";
import { useState } from "react";
import { TickerLogo } from "@/app/components/Logo";
import ScrollHint from "@/app/components/ScrollHint";
import type { PeerCell, PeerColumn, PeerRow } from "@/lib/companies/peers";
import { cn } from "@/lib/utils";
import { ExplainButton, FigureButton } from "./Explain";

const TAP = "inline-flex min-h-11 min-w-11 items-center justify-end text-right sm:min-h-9 hover:underline hover:decoration-ctl-border hover:underline-offset-4";
/** The company's tile; one without a ticker has its initials. */
const Tile = ({ column }: { column: PeerColumn }) => <TickerLogo ticker={column.ticker ?? column.short} name={column.name} size={24} pictured={column.ticker !== null} />;
const HEAD = "type-meta py-2 pl-2 text-right align-bottom font-semibold text-ink-2 sm:w-[11%] sm:pl-4";

const exactOf = ({ label, short }: PeerRow): string | undefined => (short && short !== label ? label : undefined);

function Figure({ cell, row, column }: { cell: PeerCell; row: PeerRow; column: PeerColumn }) {
  const { text, value, reason, best, detail } = cell;
  return (
    <FigureButton label={`${row.short ?? row.label}, ${column.short}`} exact={exactOf(row)} words={row.words} details={[detail]} period={detail.period} shown={`${best ? "best " : ""}${text}`} className={TAP}>
      {best ? <span className="type-meta mr-1.5 rounded-ctl border px-1 font-sans leading-tight font-semibold text-foreground" data-best="">best</span> : null}
      {best ? " " : null}
      {reason === null ? (
        <span data-value={value} className={cn(best && "font-semibold")}>
          <span className="whitespace-nowrap">{text}</span>
        </span>
      ) : (
        <span data-reason={reason} className="type-meta font-sans leading-tight text-ink-3">
          {text}
        </span>
      )}
    </FigureButton>
  );
}

export default function PeersTable({ columns, rows, named }: { columns: PeerColumn[]; rows: PeerRow[]; /** The years do not end on one day: each column says when its own does. */ named: boolean }) {
  const [asked, setAsked] = useState("");
  const beside = Math.max(1, columns.findIndex((column) => column.id === asked)); // on a phone; the first peer until another is tapped
  const off = (i: number) => i > 0 && i !== beside && "max-sm:hidden";
  return (
    <>
      {columns.length > 2 ? (
        <div role="group" aria-label="The peer shown beside this company" className="flex flex-wrap gap-2 px-3 sm:hidden" data-testid="peers-beside">
          {columns.slice(1).map((column, i) => (
            <button key={column.id} type="button" aria-pressed={i + 1 === beside} title={column.name} onClick={() => setAsked(column.id)} className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-ctl border border-ctl-border bg-ctl px-3 text-[13px] text-ink-2 aria-pressed:border-foreground aria-pressed:font-semibold aria-pressed:text-foreground">
              <Tile column={column} />
              {column.short}
            </button>
          ))}
        </div>
      ) : null}
      <ScrollHint className="max-sm:px-3">
        <table aria-label="Peers" className="relative w-full text-sm max-sm:text-[13px]">
          <thead>
            <tr className="border-b">
              <th scope="col" className="type-meta py-2 text-left align-bottom font-semibold text-ink-2">
                Measure
              </th>
              {columns.map((column, i) => (
                <th key={column.id} scope="col" className={cn(HEAD, off(i))} title={column.name}>
                  {i === 0 ? (
                    <span className="flex flex-col items-end gap-1 text-foreground">
                      <Tile column={column} />
                      {column.short}
                    </span>
                  ) : (
                    <Link href={column.href} title={column.name} className="inline-flex min-h-11 min-w-11 flex-col items-end justify-end gap-1 text-primary underline underline-offset-2 sm:min-h-6">
                      <Tile column={column} />
                      {column.short}
                    </Link>
                  )}
                  {named ? <span className="block font-normal whitespace-nowrap">{column.end}</span> : null}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} data-row={row.id} className="border-b last:border-b-0">
                <th scope="row" className="py-0.5 text-left font-normal">
                  <ExplainButton label={row.short ?? row.label} exact={exactOf(row)} words={row.words} details={row.cells.map(({ detail }, i) => ({ ...detail, period: `${columns[i].short}: ${detail.period}` }))} />
                </th>
                {row.cells.map((cell, i) => (
                  <td key={columns[i].id} className={cn("pl-2 text-right align-middle tabular-nums sm:pl-4", off(i))}>
                    <Figure cell={cell} row={row} column={columns[i]} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollHint>
    </>
  );
}
