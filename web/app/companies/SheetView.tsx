// A company's page in "Quarterly" and "Last 12 months" (SPEC-0026, the owner's order of 2026-12-31): the same figures as in Annual, over the
// last eight quarters or over the one column of the last twelve months. What is stored for fiscal years alone (the segments, Peers, the
// summary, the restated figures and the list of checks) is not shown here, and one line says where it stands: periods never mix.
import Link from "next/link";
import { CARD, CardBlock } from "@/app/components/CardBlock";
import { SectionCard } from "@/app/components/SectionCard";
import { SOURCE_LINK } from "@/lib/issue-look";
import type { Sheet } from "@/lib/companies/periods";
import { GROWTH_AGAINST } from "@/lib/companies/quarters";
import type { Page, Report } from "@/lib/companies/view";
import { upper } from "@/lib/companies/words";
import { cn } from "@/lib/utils";
import { Draft } from "./Industry";
import { ReportLine } from "./ReportLine";
import { FailedNote, YearTable } from "./Tables";

const SUB = "type-body font-semibold max-sm:px-3";
/** A section the line of sections (./SectionLine) jumps to: the jump stops under the site's bar and that line. */
export const JUMP = "min-w-0 scroll-mt-[calc(var(--site-bar-h)+60px)] outline-none";

function Rows({ label, rows, sheet }: { label: string; rows: Sheet["measures"]; sheet: Sheet }) {
  return (
    <div>
      {sheet.periods.length > 2 ? <p className="type-meta pb-1 text-ink-3 sm:hidden max-sm:px-3">The newest quarter is at the right; move the table for the earlier ones.</p> : null}
      <YearTable label={label} rows={rows} periods={sheet.periods} still={sheet.view === "quarter"} />
      <FailedNote rows={rows} />
    </div>
  );
}

/** Large gains or losses outside the business: one sentence for each period, with its sources. */
export function NotTheBusiness({ found }: { found: Page["notTheBusiness"] }) {
  return found.length ? (
    <div className={cn(CARD, "type-body flex flex-col gap-3 py-3 sm:py-3")} data-testid="not-the-business">
      {found.map(({ sentence, sources }, i) => (
        <div key={sentence} className="flex flex-col gap-1" data-testid="not-the-business-period">
          <p className="max-w-3xl">
            {i ? null : <span className="font-semibold">Read the profit with care. </span>}
            {sentence}
          </p>
          {sources.map(({ text, href }) => (href ? <a key={text} href={href} {...SOURCE_LINK} className="type-meta inline-flex min-h-11 items-center self-start text-primary underline underline-offset-2 sm:min-h-6">{text}</a> : <span key={text} className="type-meta text-ink-2">{text}</span>))}
        </div>
      ))}
    </div>
  ) : null;
}

const list = (items: string[]): string => (items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items.at(-1)}` : items.join(""));

/** The failed checks in one line each. `touches` names fiscal years, so only Annual fills it. */
export function FailedChecks({ failed, reports }: { failed: Page["checks"]["failed"]; reports: Report[] }) {
  return failed.map((c) => (
    <p key={`${c.name} ${c.day}`} className={cn(CARD, "type-body py-3 sm:py-3")} data-testid="failed-check">
      <span className="font-semibold text-down-text">An audit check failed:</span> “{c.name}” does not hold at {c.day}{c.difference ? `, off by ${c.difference}` : ""}
      {c.touches.length ? `. It touches the figures of ${list(c.touches)}` : ""}. <ReportLine report={reports[c.reports[0]]} />
    </p>
  ));
}

export default function SheetView({ sheet, reports, annual, valuation = null }: { /** The small card "Valuation", with its place in the line of sections. */ valuation?: React.ReactNode; sheet: Sheet; reports: Report[]; /** The address of the same page in Annual. */ annual: string }) {
  const quarterly = sheet.view === "quarter";
  return (
    <>
      <NotTheBusiness found={sheet.gains} />
      <FailedChecks failed={sheet.failed} reports={reports} />
      <div id="business" className={JUMP}>
        <SectionCard label="Business" title="Business" caption={quarterly ? `Growth is ${GROWTH_AGAINST}.` : undefined}>
          <Rows label="Business" rows={sheet.business} sheet={sheet} />
        </SectionCard>
      </div>
      <div id="quality" className={JUMP}>
        <SectionCard label="Quality and debt" title="Quality and debt" caption={quarterly ? "A return, and debt against profit, are never of a single quarter: they use the last twelve months to the quarter’s end." : undefined}>
          <Rows label="Quality and debt" rows={sheet.quality} sheet={sheet} />
        </SectionCard>
      </div>
      {sheet.cash.length ? (
        <div id="cash" className={JUMP}>
          <SectionCard label="Where the cash went" title="Where the cash went">
            <Rows label="Where the cash went" rows={sheet.cash} sheet={sheet} />
          </SectionCard>
        </div>
      ) : null}
      {valuation}
      <CardBlock label="Only in Annual" data-testid="annual-only">
        <p className="type-body max-w-3xl text-ink-2">
          The segments, Peers, the summary, the restated figures and the audit checks stand on fiscal years: {quarterly ? "no quarter is stored for them" : "they are not stored for the last twelve months"}. They are in{" "}
          <Link href={annual} replace scroll={false} className="inline-flex min-h-11 min-w-11 items-center font-semibold text-primary underline underline-offset-2 sm:min-h-6">
            Annual
          </Link>
          .
        </p>
      </CardBlock>
      <details className={cn(CARD, "group/more")} data-testid="more">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
          <span className="type-card-title whitespace-nowrap">More detail</span>
          <span className="type-meta text-right text-ink-2 group-open/more:hidden">{quarterly ? "Industry, all measures, the statements and the reports" : "Industry, all measures and the reports"}</span>
        </summary>
        <div className="mt-3 flex min-w-0 flex-col gap-6 border-t pt-4 max-sm:-mx-3">
          {sheet.industry.map(({ title, draft, rows }) => (
            <div key={title} className="flex flex-col gap-1" data-testid="sheet-industry">
              <h3 className={cn(SUB, "flex items-center gap-2")}>
                Industry: {title} <Draft on={draft} />
              </h3>
              <Rows label={`Industry: ${title}`} rows={rows} sheet={sheet} />
            </div>
          ))}
          <div className="flex flex-col gap-1">
            <h3 className={SUB}>All measures</h3>
            <Rows label="All measures" rows={sheet.measures} sheet={sheet} />
          </div>
          {sheet.priced ? (
            <div className="flex flex-col gap-1" data-testid="more-priced">
              <h3 className={SUB}>With the stored close{sheet.priced.day ? ` of ${sheet.priced.day}` : ""}</h3>
              <YearTable label="With the stored close" rows={sheet.priced.rows} periods={[sheet.priced.period]} />
              <FailedNote rows={sheet.priced.rows} />
            </div>
          ) : null}
          {sheet.statements.map(({ name, rows }) => (
            <div key={name} className="flex flex-col gap-1" data-testid="sheet-statement">
              <h3 className={SUB}>{upper(name)}</h3>
              <Rows label={upper(name)} rows={rows} sheet={sheet} />
            </div>
          ))}
          <div className="flex flex-col gap-1">
            <h3 className={SUB}>The reports read</h3>
            <ul className="type-body flex flex-col gap-1 max-sm:px-3">
              {reports.map((report, i) => (
                <li key={i}>
                  <ReportLine report={report} />
                </li>
              ))}
            </ul>
          </div>
        </div>
      </details>
    </>
  );
}
