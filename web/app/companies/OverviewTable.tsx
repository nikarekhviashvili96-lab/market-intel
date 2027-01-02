"use client";

// The overview of the companies (the owner's orders of 2026-12-30): from 1280 px a table, narrower a card a company with the same facts. The
// order and the filters stand in the address, so Back works; both act on the rows that are here, and nothing is asked of anybody. Two to
// four companies are marked and compared. Every figure is a stored one; one that is missing says so, and why behind a tap.
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import FlagMark from "@/app/components/FlagMark";
import { TickerLogo } from "@/app/components/Logo";
import Sparkline from "@/app/components/Sparkline";
import { buttonClass, inputClass } from "@/app/portfolio/ui";
import { arrange, choicesOf, compareMarked, FEWEST_MARKED, FILTERS, MOST_MARKED, parseView, revenueWords, SORTS, titleOf, viewAddress, type Heading, type Headings, type Measured, type OverviewRow, type SortId, type View } from "@/lib/companies/overview";
import { formatDate } from "@/lib/format";
import { money, signedPct } from "@/lib/money-format";
import { cn } from "@/lib/utils";
import { ExplainFrame, FigureButton } from "./Explain";

/** The widths of the columns after the mark; the company takes what they leave. */
const WIDTHS: Record<SortId, string> = { name: "", sector: "w-[112px]", country: "w-[126px]", price: "w-[84px]", change: "w-[78px]", growth: "w-[84px]", margin: "w-[84px]", capital: "w-[84px]", revenue: "w-[104px]", filed: "w-[92px]" };
const TEXTS: SortId[] = ["name", "sector", "country"];
const CONTROL = cn(inputClass, "min-h-11 text-[16px] sm:min-h-0 sm:w-auto sm:text-sm");

/** A cell: under its own label on a card, under the heading of its column in the table. */
function Cell({ label, column, className, children }: { label: string; column: SortId; className?: string; children: React.ReactNode }) {
  return (
    <td role="cell" data-column={column} className={cn("flex min-w-0 flex-col gap-0.5 xl:table-cell xl:px-1.5 xl:py-2.5 xl:align-middle", !TEXTS.includes(column) && "xl:text-right", className)}>
      <span className="type-meta text-ink-2 xl:hidden">{label}</span>
      {children}
    </td>
  );
}

const Missing = ({ children }: { children: React.ReactNode }) => (
  <span className="type-meta leading-tight text-ink-3" data-missing="">
    {children}
  </span>
);

function Figure({ one, heading }: { one: Measured; heading: Heading }) {
  return (
    <FigureButton label={heading.label} words={heading.words} details={[one.detail]} period={one.detail.period} shown={`${one.text}${one.failed ? " check failed" : ""}`} className="inline-flex min-h-11 min-w-11 flex-col items-start justify-start xl:justify-center text-left hover:underline hover:decoration-ctl-border hover:underline-offset-4 xl:min-h-9 xl:items-end xl:text-right">
      {one.value === null ? <Missing>{one.text}</Missing> : <span className="whitespace-nowrap">{one.text}</span>}
      {one.failed ? " " : null}
      {one.failed ? <span className="type-meta leading-tight text-ink-2">check failed</span> : null}
    </FigureButton>
  );
}

function Row({ row, headings, marked, mark }: { row: OverviewRow; headings: Headings; marked: boolean; mark: (key: string) => void }) {
  return (
    <tr role="row" data-testid="company-row" data-company={row.key} className="grid grid-cols-[repeat(2,minmax(0,1fr))] content-start gap-x-4 gap-y-3 rounded-panel border bg-card p-[var(--card-pad)] max-xl:bg-card! xl:table-row xl:rounded-none xl:border-x-0 xl:border-t-0 xl:bg-transparent xl:p-0 xl:last:border-b-0">
      <td role="cell" className="order-1 col-span-2 xl:w-11 xl:py-1 xl:align-middle">
        <label className="-ml-3 inline-flex min-h-12 min-w-11 cursor-pointer items-center gap-2 pl-3 text-sm xl:ml-0 xl:min-h-11 xl:justify-center xl:pl-0">
          <input type="checkbox" checked={marked} onChange={() => mark(row.key)} aria-label={`Compare ${row.name}`} className="size-5 shrink-0 accent-[var(--accent)]" />
          <span aria-hidden="true" className="xl:hidden">
            Compare
          </span>
        </label>
      </td>
      <th role="rowheader" scope="row" className="col-span-2 min-w-0 text-left font-normal xl:table-cell xl:px-1.5 xl:py-2.5 xl:align-middle">
        <span className="flex items-center gap-3">
          <TickerLogo ticker={row.key} name={row.name} size={30} pictured={row.ticker !== null} />
          <span className="flex min-w-0 flex-col">
            <Link href={row.href} className="inline-flex min-h-11 items-center text-[15px] leading-snug font-semibold break-words hover:underline xl:min-h-0 xl:text-sm">
              {row.name}
            </Link>
            {row.ticker ? <span className="type-meta text-ink-2 max-xl:-mt-2">{row.ticker}</span> : null}
          </span>
        </span>
        {row.note ? <span className="type-meta mt-1 block text-ink-2">{row.note}</span> : null}
        {row.waiting ? <span className="type-meta mt-1 block text-ink-2">{row.waiting}</span> : null}
      </th>
      <Cell label="Sector" column="sector">
        <span className="text-sm leading-snug xl:text-[13px]">{row.sector.title}</span>
      </Cell>
      <Cell label="Country" column="country">
        {row.country ? (
          <span className="text-sm leading-snug xl:text-[13px]">
            {row.country.flag ? (
              <span className="mr-1.5 inline-block align-[-1px]">
                <FlagMark flag={row.country.flag} height={12} />
              </span>
            ) : null}
            {row.country.title}
            {row.country.registered ? <span className="type-meta block text-ink-2">registered in {row.country.registered}</span> : null}
            {row.country.mark ? <span className="type-meta block leading-tight text-ink-2" data-testid="country-mark">{row.country.mark}</span> : null}
          </span>
        ) : (
          <Missing>not known yet</Missing>
        )}
      </Cell>
      <Cell label="Price" column="price">
        {row.price === null ? (
          <Missing>no stored price</Missing>
        ) : (
          <span>
            {money(row.price)}
            {row.day ? <span className="type-meta block text-ink-2">{formatDate(row.day).replace(/, \d{4}$/, "")}</span> : null}
          </span>
        )}
      </Cell>
      <Cell label="Day’s change" column="change">
        {row.change === null ? <Missing>{row.price === null ? "no stored price" : "one close only"}</Missing> : <span className={row.change > 0 ? "text-up" : row.change < 0 ? "text-down-text" : "text-ink-2"}>{signedPct(row.change)}</span>}
      </Cell>
      <Cell label={headings.growth.label} column="growth">
        <Figure one={row.growth} heading={headings.growth} />
      </Cell>
      <Cell label={headings.margin.label} column="margin">
        <Figure one={row.margin} heading={headings.margin} />
      </Cell>
      <Cell label={headings.capital.label} column="capital">
        <Figure one={row.capital} heading={headings.capital} />
      </Cell>
      <Cell label={headings.revenue.label} column="revenue">
        <Figure one={row.revenue} heading={headings.revenue} />
        {row.revenues.length > 1 ? (
          <span className="block w-full max-w-28 xl:-mt-1" data-testid="revenue-line">
            <Sparkline points={row.revenues} neutral />
            <span className="sr-only">{revenueWords(row.revenues, row.money)}</span>
          </span>
        ) : null}
      </Cell>
      <Cell label="Newest report" column="filed" className="col-span-2">
        <span className="type-meta leading-tight text-ink-2">
          {row.filed && row.form ? `${row.form}, ` : null}
          {row.filed ? <span className="whitespace-nowrap">{formatDate(row.filed)}</span> : row.state}
        </span>
        <span className="type-meta block leading-tight text-ink-2 xl:mt-0.5" data-testid="last-checked">
          Last checked: {row.checked}
        </span>
      </Cell>
    </tr>
  );
}

/** The address as it stands now. The framework's own hook follows Back only when its transition has ended, and two quick presses after a reload could
 *  leave the rows of the view before under the new address. */
const MOVED = "companies:view";
const follow = (told: () => void) => {
  for (const name of ["popstate", MOVED]) window.addEventListener(name, told);
  return () => {
    for (const name of ["popstate", MOVED]) window.removeEventListener(name, told);
  };
};
function useAddress(): URLSearchParams {
  const first = useSearchParams()?.toString() ?? "";
  return new URLSearchParams(useSyncExternalStore(follow, () => window.location.search, () => first));
}

export default function OverviewTable({ rows, headings }: { rows: OverviewRow[]; headings: Headings }) {
  const view = parseView(useAddress(), rows);
  const [marked, setMarked] = useState<string[]>([]);
  const [full, setFull] = useState(false);
  const go = (changed: Partial<View>) => {
    window.history.pushState(null, "", viewAddress({ ...view, ...changed }));
    window.dispatchEvent(new Event(MOVED));
  };
  const firstWay = (id: SortId) => SORTS.find((one) => one.id === id)!.first;
  const sortBy = (id: SortId) => go(id === view.sort ? { way: view.way === "asc" ? "desc" : "asc" } : { sort: id, way: firstWay(id) });
  const mark = (key: string) => {
    const there = marked.includes(key);
    setFull(!there && marked.length >= MOST_MARKED);
    if (there) setMarked(marked.filter((one) => one !== key));
    else if (marked.length < MOST_MARKED) setMarked([...marked, key]);
  };
  const shown = arrange(rows, view);
  const filters = FILTERS.map((filter) => ({ ...filter, choices: choicesOf(rows, filter.id) })).filter(({ choices }) => choices.length);
  const filtered = FILTERS.some(({ id }) => view[id] !== null);
  const count = marked.length ? ` ${marked.length}` : "";
  const [up, down] = TEXTS.includes(view.sort) ? ["A to Z", "Z to A"] : view.sort === "filed" ? ["Oldest first", "Newest first"] : ["Lowest first", "Highest first"];
  return (
    <ExplainFrame reports={[]}>
      <div className="flex flex-wrap items-end gap-x-3 gap-y-2" data-testid="companies-controls">
        <label className="flex min-w-0 flex-col gap-1 max-sm:basis-[calc(50%-6px)] xl:hidden">
          <span className="type-meta text-ink-2">Sort by</span>
          <select value={view.sort} onChange={(e) => go({ sort: e.target.value as SortId, way: firstWay(e.target.value as SortId) })} className={CONTROL}>
            {SORTS.map((one) => (
              <option key={one.id} value={one.id}>
                {titleOf(one, headings)}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => sortBy(view.sort)} className={buttonClass("outline", "transition-none max-sm:basis-[calc(50%-6px)] xl:hidden")}>
          {view.way === "asc" ? up : down}
        </button>
        {filters.map(({ id, title, choices }) => (
          <label key={id} className="flex min-w-0 flex-col gap-1 max-sm:basis-[calc(50%-6px)]">
            <span className="type-meta text-ink-2">{title}</span>
            <select value={view[id] ?? ""} onChange={(e) => go({ [id]: e.target.value || null })} className={CONTROL}>
              <option value="">All</option>
              {choices.map((choice) => (
                <option key={choice.id} value={choice.id}>
                  {choice.title}
                </option>
              ))}
            </select>
          </label>
        ))}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:ml-auto" data-testid="companies-compare">
          <span role="status" className={cn("type-meta", full ? "text-down-text" : "text-ink-2")} data-testid="companies-marked">
            {full ? "Four companies can be compared at most: take one mark away first." : marked.length ? `Marked: ${marked.join(", ")}` : "Mark two to four companies to compare."}
          </span>
          {marked.length >= FEWEST_MARKED ? (
            <Link href={compareMarked(marked)} className={buttonClass("primary", "transition-none")}>
              Compare{count}
            </Link>
          ) : (
            <button type="button" disabled className={buttonClass("primary", "transition-none")}>
              Compare{count}
            </button>
          )}
        </div>
      </div>
      {shown.length ? (
        <div className="xl:rounded-panel xl:border xl:bg-card xl:px-3 xl:py-1">
          <table role="table" aria-label="Companies" className="block w-full text-sm xl:table xl:table-fixed" data-testid="companies-list">
            <thead role="rowgroup" className="hidden xl:table-header-group">
              <tr role="row" className="border-b">
                <th role="columnheader" scope="col" className="w-11">
                  <span className="sr-only">Compare</span>
                </th>
                {SORTS.map((one) => [one.id, titleOf(one, headings)] as const).map(([id, title]) => (
                  <th key={id} role="columnheader" scope="col" aria-sort={id === view.sort ? (view.way === "asc" ? "ascending" : "descending") : "none"} className={cn("px-1.5 align-bottom", WIDTHS[id], TEXTS.includes(id) ? "text-left" : "text-right")}>
                    <button type="button" onClick={() => sortBy(id)} className={cn("type-meta inline-flex min-h-11 items-center gap-1 leading-tight font-semibold hover:text-foreground", id === view.sort ? "text-foreground" : "text-ink-2", TEXTS.includes(id) ? "text-left" : "text-right")}>
                      {title}
                      {id === view.sort ? <span aria-hidden="true">{view.way === "asc" ? "↑" : "↓"}</span> : null}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody role="rowgroup" className="grid gap-[var(--card-gap)] sm:grid-cols-2 xl:table-row-group">
              {shown.map((row) => (
                <Row key={row.id} row={row} headings={headings} marked={marked.includes(row.key)} mark={mark} />
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="type-body rounded-panel border bg-card p-[var(--card-pad)] text-center text-ink-2">No company passes these filters.</p>
      )}
      {filtered ? (
        <div className="type-meta flex flex-wrap items-center gap-x-3 text-ink-2">
          <span role="status" data-testid="companies-count">
            {shown.length} of {rows.length} companies
          </span>
          <button type="button" onClick={() => go({ group: null, sector: null, country: null })} className="min-h-11 min-w-11 text-primary underline underline-offset-2">
            Show all
          </button>
        </div>
      ) : null}
      <p className="type-meta max-w-3xl px-1 text-ink-2">Figures: each company’s own latest fiscal year. The return on capital is the return on operating assets. Sector: from the SEC’s industry code, or your own choice. Country: the main country, which you confirm on the company’s page; where none is stored, the business address in the SEC’s record.</p>
    </ExplainFrame>
  );
}
