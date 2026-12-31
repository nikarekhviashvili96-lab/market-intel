// Compare (SPEC-0026 REQ-2614, REQ-2615, REQ-2621; PLAN-0017 T8), built as one page with a company's own: who is compared, with logo and
// colour; small pictures that answer at a glance who earns more, who grows, who owes and what costs more; then one angle at a time,
// its chart beside its small table. The companies are chosen with the search field; every choice ends in the address, which alone holds the view. Sources, restated
// figures and notes stand behind a tap on a figure; the reports stand under "More detail". The page shows stored rows and calculates
// nothing (lib/companies/compare.ts).
import Link from "next/link";
import { CARD } from "@/app/components/CardBlock";
import { TickerLogo } from "@/app/components/Logo";
import { KPI_LABEL, SectionCard } from "@/app/components/SectionCard";
import { ANGLES, compareAddress, FEWEST, MOST, type AngleId, type Choice, type Column, type Compare, type CompareCell, type CompareRow, type ByQuarter, type PriceLines } from "@/lib/companies/compare";
import type { CompanySuggestion } from "@/lib/companies/ask";
import { linkOf } from "@/lib/companies/list";
import { GROWTH_AGAINST, MOST_APART } from "@/lib/companies/quarters";
import { formatDate } from "@/lib/format";
import type { CompanyRow, Waiting } from "@/lib/companies/load";
import { cn } from "@/lib/utils";
import { ExplainButton, ExplainFrame, FigureButton } from "../Explain";
import { ReportLine } from "../ReportLine";
import PeriodSwitch, { PILL } from "../PeriodSwitch";
import CompareChoice, { ReadAgain } from "./CompareChoice";
import CompareNotes from "./CompareNotes";
import { Bars, PricePicture, Swatch } from "./ComparePictures";

/** The small pictures fill the row, however many there are. */
const GLANCE_GRID = ["", "lg:grid-cols-1", "lg:grid-cols-2", "lg:grid-cols-3", "lg:grid-cols-4"];
/** A company's column on a phone, where four must stand beside the names. */
const WIDTH = ["", "", "max-sm:w-[27%]", "max-sm:w-[22%]", "max-sm:w-[19.5%]"];

/** `day`: the day its own quarter ended, where quarters stand under one another. */
function Figure({ cell, row, column, day }: { cell: CompareCell; row: CompareRow; column: Column; day?: string | null }) {
  return (
    <FigureButton label={`${row.label}, ${column.short}`} words={row.words} details={[cell.detail]} period={cell.detail.period} shown={`${cell.best ? "best " : ""}${cell.text}${cell.note ? ` ${cell.note}` : ""}${day ? ` ${formatDate(day)}` : ""}`} className="inline-flex min-h-11 max-w-full min-w-11 flex-col items-end justify-center gap-0.5 text-right hover:underline hover:decoration-ctl-border hover:underline-offset-4 sm:min-h-9 sm:flex-row sm:flex-wrap sm:content-center sm:items-center sm:justify-end sm:gap-x-1.5 sm:gap-y-0.5">
      {cell.best ? <span className="type-meta rounded-ctl border px-1 font-sans leading-tight font-semibold text-foreground" data-best="">best</span> : null}
      {cell.best ? " " : null}
      {cell.value !== null ? (
        <span data-value={cell.value} className={cn(cell.best && "font-semibold")}>
          <span className="whitespace-nowrap">{cell.text}</span>
          {cell.note ? <span className="type-meta block font-sans leading-tight font-normal text-ink-2" data-note=""> {cell.note}</span> : null}
        </span>
      ) : (
        <span data-reason={cell.reason ?? cell.text} className="type-meta font-sans leading-tight text-ink-3">
          {cell.text}
        </span>
      )}
      {day ? <span className="type-meta font-sans leading-tight font-normal normal-nums text-ink-2 sm:w-full sm:whitespace-nowrap" data-day={day}> {formatDate(day)}</span> : null}
    </FigureButton>
  );
}

/** On a phone, three or four companies: the measure's name on a line of its own over the full width, its values under it, one for each
 *  company under the company's name (the owner, 2026-12-30): no name is broken into five lines, and no two cells touch. */
function NarrowTable({ title, rows, columns, periods }: { title: string; rows: CompareRow[]; columns: Column[]; periods: boolean }) {
  return (
    <table aria-label={title} className="w-full table-fixed text-[13px] sm:hidden" data-testid="compare-table-narrow">
      <thead>
        <tr className="border-b">
          {columns.map((column) => (
            <th key={column.id} scope="col" title={column.name} className="type-meta px-1 py-2 text-right align-bottom font-semibold">
              <span className="flex flex-col items-end gap-0.5">
                <TickerLogo ticker={column.ticker ?? column.short} name={column.name} size={20} pictured={column.ticker !== null} />
                <Swatch place={column.place} />
                <span className="max-w-full break-words text-foreground">{column.short}</span>
                {column.period && periods ? <span className="font-normal text-ink-2" data-period="">{column.period}</span> : null}
              {column.ends && periods ? <span className="font-normal normal-nums text-ink-2" data-ends="">{column.ends}</span> : null}
              </span>
            </th>
          ))}
        </tr>
      </thead>
      {rows.map((row) => (
        <tbody key={row.id} data-row={row.id} className="border-b last:border-b-0">
          <tr>
            <th scope="rowgroup" colSpan={columns.length} className="pt-1 text-left font-normal">
              <ExplainButton label={row.label} words={row.words} details={row.cells.map((c) => c.detail)} />
              {row.over ? <span className="type-meta block pb-1 leading-tight text-ink-2" data-over="">{row.over}</span> : null}
            </th>
          </tr>
          <tr>
            {row.cells.map((cell, i) => (
              <td key={columns[i].id} className="px-1 pb-1 text-right align-top tabular-nums">
                <Figure cell={cell} row={row} column={columns[i]} />
              </td>
            ))}
          </tr>
        </tbody>
      ))}
    </table>
  );
}

function Table({ title, rows, columns, periods }: { title: string; rows: CompareRow[]; columns: Column[]; /** The price has no fiscal period: its days stand over the chart. */ periods: boolean }) {
  const narrow = columns.length > 2;
  return (
    <div className="min-w-0 max-sm:px-3">
      {narrow ? <NarrowTable title={title} rows={rows} columns={columns} periods={periods} /> : null}
      <table aria-label={title} className={cn("w-full table-fixed text-sm max-sm:text-[13px]", narrow && "max-sm:hidden")} data-testid="compare-table">
        <thead>
          <tr className="border-b">
            <th scope="col" className="type-meta py-2 text-left align-bottom font-semibold text-ink-2">
              Measure
            </th>
            {columns.map((column) => (
              <th key={column.id} scope="col" title={column.name} className={cn("type-meta py-2 pl-1 text-right align-bottom font-semibold sm:w-[17%]", WIDTH[columns.length])}>
                <span className="flex flex-col items-end gap-0.5">
                  <TickerLogo ticker={column.ticker ?? column.short} name={column.name} size={20} pictured={column.ticker !== null} />
                  <Swatch place={column.place} />
                  <span className="max-w-full break-words text-foreground">{column.short}</span>
                  {column.period && periods ? <span className="font-normal text-ink-2" data-period="">{column.period}</span> : null}
              {column.ends && periods ? <span className="font-normal normal-nums text-ink-2" data-ends="">{column.ends}</span> : null}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} data-row={row.id} className="border-b last:border-b-0">
              <th scope="row" className="py-0.5 pr-1 text-left font-normal">
                <ExplainButton label={row.label} words={row.words} details={row.cells.map((c) => c.detail)} />
              {row.over ? <span className="type-meta block pb-1 leading-tight text-ink-2" data-over="">{row.over}</span> : null}
              </th>
              {row.cells.map((cell, i) => (
                <td key={columns[i].id} className="pl-0.5 text-right align-middle tabular-nums max-sm:text-[12px] sm:pl-1">
                  <Figure cell={cell} row={row} column={columns[i]} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Every measure of the angle over the last eight quarters, each company with the day its own quarter ended; the newest first. */
function Quarters({ over, columns, lead }: { over: ByQuarter[]; columns: Column[]; lead: string }) {
  // on a phone three or four companies need the whole width: the quarter's name then has a line of its own
  const narrow = columns.length > 2;
  return (
    <SectionCard label="The last quarters" title="Quarter beside quarter" caption={`Matched to ${lead} quarters, at most ${MOST_APART} days apart; the day each quarter ended stands at each figure.`}>
      <div className="flex flex-col" data-testid="compare-quarters">
        {over.map(({ row, places }, n) => (
          <details key={row.id} open={n === 0} className="group/quarters border-t first:border-t-0" data-quarters={row.id}>
            <summary className="type-body flex min-h-12 cursor-pointer list-none flex-wrap items-center gap-x-2 font-semibold max-sm:px-3 [&::-webkit-details-marker]:hidden">
              <span aria-hidden="true" className="inline-block w-3 text-ink-2 group-open/quarters:rotate-90">›</span>
              {row.label}
              {row.over ? <span className="type-meta font-normal text-ink-2" data-over="">{row.over}</span> : null}
            </summary>
            <div className="pb-4 max-sm:px-1.5">
              <table aria-label={`${row.label}, quarter beside quarter`} className="w-full table-fixed text-sm max-sm:text-[12px]">
                <thead>
                  <tr className="border-b">
                    <th scope="col" className={cn("type-meta w-[17%] py-2 text-left align-bottom font-semibold text-ink-2 max-sm:w-[19%]", narrow && "max-sm:hidden")}>Quarter</th>
                    {columns.map((column) => (
                      <th key={column.id} scope="col" title={column.name} className="type-meta py-2 pl-1 text-right align-bottom font-semibold">
                        <span className="inline-flex max-w-full items-center gap-1">
                          <Swatch place={column.place} />
                          <span className="break-words">{column.short}</span>
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                {places.map((place) => (
                  <tbody key={place.end} className="border-b last:border-b-0" data-place={place.end}>
                    {narrow ? (
                      <tr className="sm:hidden">
                        <th scope="rowgroup" colSpan={columns.length} className="type-meta pt-1.5 text-left font-normal text-ink-2">{place.head}</th>
                      </tr>
                    ) : null}
                    <tr>
                      <th scope="row" className={cn("type-meta text-left font-normal text-ink-2", narrow && "max-sm:hidden")}>{place.head}</th>
                      {place.row.cells.map((cell, i) => (
                        <td key={columns[i].id} className="py-0.5 pl-1 text-right align-top tabular-nums">
                          <Figure cell={cell} row={row} column={columns[i]} day={place.ends[i]} />
                        </td>
                      ))}
                    </tr>
                  </tbody>
                ))}
              </table>
            </div>
          </details>
        ))}
      </div>
    </SectionCard>
  );
}

/** Nothing to compare yet. */
const Few = ({ waits }: { waits: boolean }) => (
  <p className={cn(CARD, "type-body")} data-testid="compare-few">
    {waits ? "The comparison opens here by itself as soon as two companies are read." : "Choose two to four companies to compare."}
  </p>
);

const AWAY = "print:hidden inline-flex size-11 shrink-0 items-center justify-center rounded-ctl text-ink-2 hover:bg-hover hover:text-foreground";

/** Who is chosen, in the order of the address: each with logo and name, and a press that takes it away. One that is still read, or could not
 *  be, says so in its place. */
function Chosen({ columns, waiting, choice }: { columns: Column[]; waiting: Waiting[]; choice: Choice }) {
  const away = (key: string, name: string) => (
    <Link href={compareAddress({ ...choice, companies: choice.companies.filter((one) => one !== key) })} aria-label={`Take ${name} away`} className={AWAY}>
      <span aria-hidden="true" className="text-lg leading-none">×</span>
    </Link>
  );
  return (
    <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4" data-testid="compare-companies">
      {choice.companies.map((key) => {
        const column = columns.find((one) => one.key === key);
        const one = waiting.find(({ ticker }) => ticker === key);
        if (column) {
          return (
            <li key={key} className={cn(CARD, "flex min-w-0 items-center gap-1 py-1.5 pr-1 max-sm:pl-2.5 sm:py-1.5 sm:pr-1")} data-company={column.short}>
              <Link href={column.href} title={column.name} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 hover:underline">
                <Swatch place={column.place} />
                <TickerLogo ticker={column.ticker ?? column.short} name={column.name} size={28} pictured={column.ticker !== null} />
                <span className="flex min-w-0 flex-col">
                  <span className="text-sm leading-tight font-semibold">{column.short}</span>
                  <span className="type-meta truncate text-ink-2">{column.name}</span>
                </span>
              </Link>
              {away(key, column.name)}
            </li>
          );
        }
        return one ? (
          <li key={key} className={cn(CARD, "flex min-w-0 items-start gap-1 py-1.5 pr-1 max-sm:pl-2.5 sm:py-1.5 sm:pr-1")} data-waiting={one.ticker}>
            <span className="flex min-w-0 flex-1 items-start gap-2 py-1.5">
              <TickerLogo ticker={one.ticker} name={one.name ?? undefined} size={28} pictured={false} />
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-sm leading-tight font-semibold">{one.ticker}</span>
                {one.name ? <span className="type-meta truncate text-ink-2">{one.name}</span> : null}
                <span role="status" className="type-meta break-words text-ink-2">{one.text}</span>
                {one.left === null ? <ReadAgain ticker={one.ticker} /> : null}
              </span>
            </span>
            {away(key, one.name ?? one.ticker)}
          </li>
        ) : null;
      })}
    </ul>
  );
}

/** The companies of his list as the search field offers them. */
const mineOf = (companies: CompanyRow[]): CompanySuggestion[] =>
  companies.map((company) => ({ source: "list", symbol: company.ticker ?? company.id, name: company.name, legal: company.legal, exchange: null, site: { href: linkOf(company).href, ticker: company.ticker } }));

export default function CompareView({ compare, choice, companies, waiting = [], notes, price }: { compare: Compare; /** Its companies are those that are shown: read, or on their way. */ choice: Choice; /** Those on his list. */ companies: CompanyRow[]; waiting?: Waiting[]; notes: string[]; /** Only on the angle "Price over time"; "unread" when the closes could not be read. */ price?: { lines: PriceLines | null; row: CompareRow } | "unread" }) {
  const { columns } = compare;
  const to = (changed: Partial<Choice>): string => compareAddress({ ...choice, ...changed });
  const angle = ANGLES.find(({ id }) => id === choice.angle)!;
  const few = columns.length < FEWEST;
  const rows = angle.id === "price" ? (price && price !== "unread" ? [price.row] : []) : (compare.angles[angle.id] ?? []);
  const lead = rows.find((row) => row.id === angle.lead && row.cells.some((c) => c.value !== null)) ?? rows.find((row) => row.cells.filter((c) => c.value !== null).length > 1) ?? rows[0];
  // the other companies are matched to the first one alone: two of them can lie further apart from each other
  const matched = compare.quarters ? `The newest quarter, matched to ${compare.quarters.lead} quarters, at most ${MOST_APART} days apart. Growth is ${GROWTH_AGAINST}.` : "";
  const over = compare.quarters?.angles[angle.id] ?? [];
  const empty = choice.period === "quarter" && !compare.quarters && angle.id !== "price"; // no company has a quarter: the notes above say why
  const shown = (id: AngleId): boolean => id !== "industry" || compare.industry !== null;
  return (
    <ExplainFrame reports={compare.reports}>
      {choice.companies.length ? <Chosen columns={columns} waiting={waiting} choice={choice} /> : null}
      <CompareChoice chosen={choice.companies} tail={`&angle=${choice.angle}&period=${choice.period}`} mine={mineOf(companies)} most={MOST} left={waiting.reduce<number | null>((most, { left }) => (left === null ? most : Math.max(left, most ?? 0)), null)} />
      {few ? null : (
        <PeriodSwitch view={choice.period} to={(period) => to({ period })} />
      )}
      <CompareNotes
        lines={[
          ...notes.map((text) => ({ text, testid: "compare-note" })),
          ...(few ? [] : compare.warnings.map((text) => ({ text, testid: "compare-warning" }))),
          ...(few || !compare.failed ? [] : [{ text: compare.failed, testid: "compare-failed" }]),
        ]}
      />
      {few ? (
        <Few waits={waiting.some(({ left }) => left !== null)} />
      ) : (
        <>
          {compare.glance.length ? (
            <div className={cn("grid gap-2 sm:grid-cols-2 sm:max-lg:[&>:last-child:nth-child(odd)]:col-span-2", GLANCE_GRID[compare.glance.length])} data-testid="compare-glance">
              {compare.glance.map(({ angle: id, row }) => (
                <Link key={row.id} href={to({ angle: id })} className={cn(CARD, "flex flex-col gap-2 hover:bg-ctl-hover max-sm:p-2.5", row.id === lead?.id && "max-sm:hidden")} data-glance={row.id}>
                  {/* on a phone the picture of the open angle is the chart directly under this row: it is not drawn twice */}
                  <span className={KPI_LABEL}>{row.label}</span>
                  {row.over ? <span className="type-meta -mt-1 leading-tight text-ink-2">{row.over}</span> : null}
                  <Bars row={row} columns={columns} small />
                </Link>
              ))}
            </div>
          ) : null}
          <nav aria-label="Angle" className="flex flex-wrap gap-1">
            {ANGLES.filter(({ id }) => shown(id)).map(({ id, title }) => (
              <Link key={id} href={to({ angle: id })} aria-current={id === angle.id ? "page" : undefined} className={PILL}>
                {title}
              </Link>
            ))}
          </nav>
          {empty ? null : <SectionCard label={angle.title} title={angle.id === "industry" && compare.industry ? `Industry: ${compare.industry}` : angle.title} caption={angle.id === "price" ? "The closes the site stores, over the last year: this block does not follow the switch of the periods." : choice.period === "year" ? "Each company’s latest filed fiscal year." : choice.period === "twelve" ? "Each company’s last twelve months." : matched}>
            <div className="grid items-start gap-x-8 gap-y-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]" data-testid="compare-angle" data-angle={angle.id}>
              {price === "unread" && angle.id === "price" ? (
                <p className="type-body text-ink-2 max-sm:px-3">The prices cannot be shown now: the stored closes could not be read.</p>
              ) : rows.length === 0 ? (
                <p className="type-body text-ink-2 max-sm:px-3" data-testid="compare-empty">
                  None of these companies has a figure here.
                </p>
              ) : (
                <>
                  {angle.id === "price" && price && price !== "unread" ? price.lines ? <PricePicture price={price.lines} /> : <p className="type-body text-ink-2 max-sm:px-3">No stored price for any of them.</p> : lead ? <Bars row={lead} columns={columns} /> : null}
                  <Table title={angle.title} rows={rows} columns={columns} periods={angle.id !== "price"} />
                </>
              )}
            </div>
          </SectionCard>}
          {over.length ? <Quarters over={over} columns={columns} lead={compare.quarters!.lead} /> : null}
          <details className={CARD} data-testid="compare-more">
            <summary className="type-card-title flex min-h-11 cursor-pointer items-center">More detail</summary>
            <ul className="type-body mt-2 flex flex-col gap-4">
              {compare.more.map((one) => (
                <li key={one.short} className="flex flex-col gap-1">
                  <span>
                    <Link href={one.href} className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-2 sm:min-h-6">
                      {one.short}
                    </Link>
                    {one.period ? <span className="text-ink-2"> · {one.period}</span> : null}
                  </span>
                  <span className="type-meta text-ink-2">{one.reports.length ? "The reports its figures were read from; everything else, the restated figures and every check stand on its own page." : "No report of it was read."}</span>
                  {one.reports.map((n) => (
                    <span key={n} className="type-meta">
                      <ReportLine report={compare.reports[n]} />
                    </span>
                  ))}
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
    </ExplainFrame>
  );
}
