// The segments of a company (SPEC-0026 REQ-2606; PLAN-0017): one row a segment, the largest first, then one row for what stands
// outside the segments, which opens to its parts, then the whole company, so that the column adds up. An amount is a button: a tap
// opens every stored year, how a share was worked out, and the report. On a phone a row's name takes a line of its own and three
// figures stand under it. Names come from the companies' files and are text, never markup.
import type { Part, SegmentRow, Segments } from "@/lib/companies/segments";
import { cn } from "@/lib/utils";
import { FigureButton } from "./Explain";
import OpenRow from "./OpenRow";
import { HEAD, TAP } from "./Tables";

const ROW = "border-t max-sm:grid max-sm:grid-cols-[repeat(var(--columns),minmax(0,1fr))] max-sm:py-1";
const NAME = "text-left font-sans font-normal normal-nums sm:py-2 sm:pr-4 max-sm:col-span-full";
const CELL = "text-right align-top tabular-nums max-sm:pl-1 sm:py-2 sm:pl-4";
const EMPTY = "type-meta inline-flex min-h-11 items-start pt-0.5 font-sans leading-tight text-ink-3 sm:min-h-0";

function Figure({ part, name, what, words, period, none, short, strong }: { part: Part; name: string; what: string; words: string; period: string; /** Why there is none, and in the cell's few letters. */ none: string; short: string; strong?: boolean }) {
  return (
    <td role="cell" className={CELL}>
      {part ? (
        <FigureButton label={`${name}: ${what}`} words={words} details={part.details} period={period} shown={`${part.text}${part.under ? ` ${part.under}` : ""}`} className={cn(TAP, "flex-col items-end justify-start", strong && "font-semibold")}>
          <span title={part.full} data-value={part.value}>
            <span className="whitespace-nowrap">{part.text}</span>
          </span>
          {part.under ? " " : null}
          {part.under ? <span className="type-meta font-normal whitespace-nowrap text-ink-2" data-under-figure="">{part.under}</span> : null}
        </FigureButton>
      ) : (
        <span className={EMPTY} data-reason={none} title={none}>
          <span aria-hidden="true">{short}</span>
          <span className="sr-only">{none}</span>
        </span>
      )}
    </td>
  );
}

function Cells({ row, of, kind }: { row: SegmentRow; of: Segments; kind: "segment" | "outside" | "total" }) {
  const outside = kind === "outside";
  const about = { name: row.name, period: of.period.name, strong: kind === "total" };
  return (
    <>
      <Figure {...about} part={row.revenue} what={of.revenue.label.toLowerCase()} words={of.revenue.words} none={outside ? "no revenue outside the segments here" : "no figure for this year"} short={outside ? "none" : "no figure"} />
      {of.hasGrowth ? <Figure {...about} part={row.growth} what="growth of revenue" words="Revenue divided by the revenue one year before, less one." none={outside ? "only the amount is kept for what stands outside the segments" : "no year before it to compare with"} short={outside ? "amount only" : "no figure"} /> : null}
      {of.profit ? <Figure {...about} part={row.profit} what={of.profit.label.toLowerCase()} words={of.profit.words} none={outside ? "nothing of this line stands outside the segments here" : "no figure for this year"} short={outside ? "none" : "no figure"} /> : null}
    </>
  );
}

export default function SegmentsBlock({ segments: of }: { segments: Segments | string | null }) {
  if (of === null || typeof of === "string") {
    return (
      <p className="type-meta mt-3 text-ink-3 max-sm:px-3" data-testid="no-segments">
        {of ?? "The company as a whole: segments not available in structured data."}
      </p>
    );
  }
  const { profit, segments, outside, total, period, notes } = of;
  const columns = { "--columns": 1 + Number(of.hasGrowth) + Number(profit !== null) } as React.CSSProperties;
  const under = (text: string) => <span className="block font-normal">{text}</span>;
  const head = cn("py-2 text-right align-top max-sm:pl-1 sm:pl-4", HEAD);
  return (
    <div className="mt-6 flex flex-col gap-1 max-sm:px-3" data-testid="segments">
      <h3 className="type-body font-semibold">Segments, fiscal {period.head}</h3>
      {notes.map((note) => (
        <p key={note} className="type-meta max-w-3xl text-ink-2" data-testid="segments-note">
          {note}
        </p>
      ))}
      <table role="table" aria-label="Segments" className="relative w-full text-sm max-sm:text-[13px]" style={columns}>
        <thead role="rowgroup">
          <tr role="row" className="max-sm:grid max-sm:grid-cols-[repeat(var(--columns),minmax(0,1fr))]">
            <th role="columnheader" className={cn("w-2/5 py-2 text-left align-top max-sm:sr-only", HEAD)}>Segment</th>
            <th role="columnheader" className={head}>{of.revenue.label}{of.hasShares ? under("share of total") : null}</th>
            {of.hasGrowth ? <th role="columnheader" className={head}>Growth{under("in a year")}</th> : null}
            {profit ? <th role="columnheader" className={head}>{profit.label}{of.hasMargins ? under("and its margin") : null}</th> : null}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {segments.map((row) => (
            <tr key={row.name} role="row" className={ROW} data-row={row.name} data-testid="segment">
              <th role="rowheader" scope="row" className={cn(NAME, "max-sm:pt-2")}>
                <span className="block font-medium break-words">{row.name}</span>
                {row.share === null ? null : (
                  <span aria-hidden="true" className="mt-1.5 block h-1 w-full overflow-hidden rounded-full bg-[var(--rule)] sm:max-w-80">
                    <span className="block h-full rounded-full bg-[var(--bar-fill)]" style={{ width: `${row.share * 100}%` }} data-share={row.share} />
                  </span>
                )}
              </th>
              <Cells row={row} of={of} kind="segment" />
            </tr>
          ))}
          {outside ? (
            <OpenRow
              name={outside.row.name} row={ROW} head={NAME} cells={<Cells row={outside.row} of={of} kind="outside" />}
              parts={outside.parts.map((row) => (
                <tr key={row.name} role="row" className={ROW} data-row={row.name} data-testid="outside-part">
                  <th role="rowheader" scope="row" className={cn(NAME, "pl-4 break-words text-ink-2 max-sm:pt-2")}>{row.name}</th>
                  <Cells row={row} of={of} kind="outside" />
                </tr>
              ))}
            />
          ) : null}
          <tr role="row" className={cn(ROW, "border-ctl-border")} data-row="total">
            <th role="rowheader" scope="row" className={cn(NAME, "font-semibold max-sm:pt-2")}>{total.name}</th>
            <Cells row={total} of={of} kind="total" />
          </tr>
        </tbody>
      </table>
      <p className="type-meta text-ink-3">Tap an amount for every year and its report. Rounded amounts can miss the total by their last digit.</p>
    </div>
  );
}
