// Compare (SPEC-0026 REQ-2614, REQ-2615, REQ-2621; PLAN-0017 T8), built as one page with a company's own: who is compared, with logo and
// colour; small pictures that answer at a glance who earns more, who grows, who owes and what costs more; then one angle at a time,
// its chart beside its small table. Every choice is a link or a plain form, so the address alone holds the view. Sources, restated
// figures and notes stand behind a tap on a figure; the reports stand under "More detail". The page shows stored rows and calculates
// nothing (lib/companies/compare.ts).
import Link from "next/link";
import { CARD } from "@/app/components/CardBlock";
import { TickerLogo } from "@/app/components/Logo";
import { KPI_LABEL, SectionCard } from "@/app/components/SectionCard";
import { buttonClass } from "@/app/portfolio/ui";
import { ANGLES, compareAddress, FEWEST, PERIODS, type AngleId, type Choice, type Column, type Compare, type CompareCell, type CompareRow, type PriceLines } from "@/lib/companies/compare";
import type { CompanyRow } from "@/lib/companies/load";
import { cn } from "@/lib/utils";
import { ExplainButton, ExplainFrame, FigureButton, ReportLine } from "../Explain";
import CompareNotes from "./CompareNotes";
import { Bars, PricePicture, Swatch } from "./ComparePictures";

const PILL = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-ctl px-3 text-[13px] hover:bg-hover aria-[current=page]:bg-hover aria-[current=page]:font-semibold aria-[current=page]:text-foreground text-ink-2";
/** The small pictures fill the row, however many there are. */
const GLANCE_GRID = ["", "lg:grid-cols-1", "lg:grid-cols-2", "lg:grid-cols-3", "lg:grid-cols-4"];
/** A company's column on a phone, where four must stand beside the names. */
const WIDTH = ["", "", "max-sm:w-[27%]", "max-sm:w-[22%]", "max-sm:w-[19.5%]"];

function Figure({ cell, row, column }: { cell: CompareCell; row: CompareRow; column: Column }) {
  return (
    <FigureButton label={`${row.label}, ${column.short}`} words={row.words} details={[cell.detail]} period={cell.detail.period} shown={`${cell.best ? "best " : ""}${cell.text}${cell.note ? ` ${cell.note}` : ""}`} className="inline-flex min-h-11 max-w-full min-w-11 flex-col items-end justify-center gap-0.5 text-right hover:underline hover:decoration-ctl-border hover:underline-offset-4 sm:min-h-9 sm:flex-row sm:flex-wrap sm:content-center sm:items-center sm:justify-end sm:gap-x-1.5 sm:gap-y-0.5">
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

/** The companies he may choose from: a plain form, so that the choice goes into the address and nowhere else. */
function ChooseForm({ companies, choice, className, children }: { companies: CompanyRow[]; choice: Choice; className?: string; /** What the choice is called. */ children: React.ReactNode }) {
  return (
    <form method="get" action="/companies/compare" className={cn("flex flex-col gap-2", className)}>
      <input type="hidden" name="angle" value={choice.angle} />
      <input type="hidden" name="period" value={choice.period} />
      <fieldset className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
        {children}
        {companies.map((company) => {
          const key = company.ticker ?? company.id;
          return (
            <label key={company.id} className="type-body flex min-h-11 items-center gap-2">
              <input type="checkbox" name="companies" value={key} defaultChecked={choice.companies.includes(key)} className="size-5 shrink-0 accent-[var(--accent)]" />
              <TickerLogo ticker={key} name={company.name} size={24} pictured={company.ticker !== null} />
              <span className="min-w-0 break-words">{company.ticker ? `${company.ticker}, ${company.name}` : company.name}</span>
            </label>
          );
        })}
      </fieldset>
      <button type="submit" className={buttonClass("primary", "self-start")}>
        Compare
      </button>
    </form>
  );
}

/** Nothing to compare yet: the choice is the page itself. With fewer than two companies on the list there is none to make. */
function Few({ companies, choice }: { companies: CompanyRow[]; choice: Choice }) {
  return (
    <section aria-label="Choose companies" className={cn(CARD, "flex flex-col gap-3")} data-testid="compare-few">
      {companies.length < FEWEST ? (
        <p className="type-body">
          Compare needs two companies, and your list has {companies.length ? "one company so far" : "no company yet"}.{" "}
          <Link href="/companies" className="inline-flex min-h-11 items-center text-primary underline underline-offset-2 sm:min-h-6">
            Add one on the list
          </Link>
        </p>
      ) : (
        <ChooseForm companies={companies} choice={choice}>
          <legend className="type-body pb-2">Choose two to four companies from your list, then press Compare.</legend>
        </ChooseForm>
      )}
    </section>
  );
}

export default function CompareView({ compare, choice, companies, notes, price }: { compare: Compare; choice: Choice; companies: CompanyRow[]; notes: string[]; /** Only on the angle "Price over time"; "unread" when the closes could not be read. */ price?: { lines: PriceLines | null; row: CompareRow } | "unread" }) {
  const { columns } = compare;
  const to = (changed: Partial<Choice>): string => compareAddress({ ...choice, ...changed });
  const angle = ANGLES.find(({ id }) => id === choice.angle)!;
  const few = columns.length < FEWEST;
  const rows = angle.id === "price" ? (price && price !== "unread" ? [price.row] : []) : (compare.angles[angle.id] ?? []);
  const lead = rows.find((row) => row.id === angle.lead && row.cells.some((c) => c.value !== null)) ?? rows.find((row) => row.cells.filter((c) => c.value !== null).length > 1) ?? rows[0];
  const shown = (id: AngleId): boolean => id !== "industry" || compare.industry !== null;
  return (
    <ExplainFrame reports={compare.reports}>
      {columns.length ? (
        <ul className="grid grid-cols-2 gap-2 lg:grid-cols-4" data-testid="compare-companies">
          {columns.map((column) => (
            <li key={column.id} className="min-w-0">
              <Link href={column.href} title={column.name} className={cn(CARD, "flex h-full min-h-11 items-center gap-2 hover:bg-ctl-hover max-sm:p-2.5")} data-company={column.short}>
                <Swatch place={column.place} />
                <TickerLogo ticker={column.ticker ?? column.short} name={column.name} size={28} pictured={column.ticker !== null} />
                <span className="flex min-w-0 flex-col">
                  <span className="text-sm leading-tight font-semibold">{column.short}</span>
                  <span className="type-meta truncate text-ink-2">{column.name}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {few ? null : (
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <nav aria-label="Period" className="flex gap-1">
            {PERIODS.map(({ id, title }) => (
              <Link key={id} href={to({ period: id })} aria-current={id === choice.period ? "page" : undefined} className={PILL}>
                {title}
              </Link>
            ))}
          </nav>
          <details className="min-w-0" data-testid="compare-choose">
            <summary className={buttonClass("outline", "cursor-pointer transition-none")}>Change companies</summary>
            <ChooseForm companies={companies} choice={choice} className={cn(CARD, "mt-2")}>
              <legend className="type-meta pb-1 text-ink-2">Two to four companies</legend>
            </ChooseForm>
          </details>
        </div>
      )}
      <CompareNotes
        lines={[
          ...notes.map((text) => ({ text, testid: "compare-note" })),
          ...(few ? [] : compare.warnings.map((text) => ({ text, testid: "compare-warning" }))),
          ...(few || !compare.failed ? [] : [{ text: compare.failed, testid: "compare-failed" }]),
        ]}
      />
      {few ? (
        <Few companies={companies} choice={choice} />
      ) : (
        <>
          {compare.glance.length ? (
            <div className={cn("grid gap-2 sm:grid-cols-2 sm:max-lg:[&>:last-child:nth-child(odd)]:col-span-2", GLANCE_GRID[compare.glance.length])} data-testid="compare-glance">
              {compare.glance.map(({ angle: id, row }) => (
                <Link key={row.id} href={to({ angle: id })} className={cn(CARD, "flex flex-col gap-2 hover:bg-ctl-hover max-sm:p-2.5", row.id === lead?.id && "max-sm:hidden")} data-glance={row.id}>
                  {/* on a phone the picture of the open angle is the chart directly under this row: it is not drawn twice */}
                  <span className={KPI_LABEL}>{row.label}</span>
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
          <SectionCard label={angle.title} title={angle.id === "industry" && compare.industry ? `Industry: ${compare.industry}` : angle.title} caption={angle.id === "price" ? "The closes the site stores, over the last year." : choice.period === "year" ? "Each company’s latest filed fiscal year." : "Each company’s last twelve months."}>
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
          </SectionCard>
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
