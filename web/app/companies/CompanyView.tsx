// A company's page (SPEC-0026 REQ-2603 to REQ-2608, REQ-2617, REQ-2622): the short summary, Business, Quality and debt with "Where
// the cash went", the audit checks, the line of stage 2, Peers, and everything else behind "More detail". The page shows stored rows
// and calculates nothing (lib/companies/view.ts); every stored string is a text node, every address passed safeLink.
import { CARD, CARD_GRID, CardBlock } from "@/app/components/CardBlock";
import { SectionCard } from "@/app/components/SectionCard";
import { PICTURE, type Page, type Report, type Row } from "@/lib/companies/view";
import { lower, upper } from "@/lib/companies/words";
import { cn } from "@/lib/utils";
import { ExplainFrame, ReportLine } from "./Explain";
import { IndustryBlock, PlaybookText } from "./Industry";
import { CashPicture, RevenueBars } from "./Pictures";
import { FailedNote, PeriodTable, YearTable } from "./Tables";

/** The reports the values of these rows stand in, each once. */
function Sources({ rows, reports }: { rows: Row[]; reports: Report[] }) {
  const used = [...new Set(rows.flatMap((row) => row.details.flatMap((d) => d.reports)))].sort((a, b) => a - b);
  return used.length ? (
    <div className="type-meta mt-3 flex flex-wrap items-center gap-x-4 text-ink-3 max-sm:flex-col max-sm:gap-y-1 max-sm:items-start max-sm:px-3" data-testid="company-sources">
      <span>{used.length === 1 ? "Source:" : "Sources:"}</span>
      {used.map((i) => (
        <ReportLine key={i} report={reports[i]} />
      ))}
    </div>
  ) : null;
}

const SUB = "type-body font-semibold max-sm:px-3";
const count = (n: number): string => `${n} ${n === 1 ? "check" : "checks"}`;

export default function CompanyView({ page }: { page: Page }) {
  const { years, twelve, reports } = page;
  const all = twelve ? [...years, twelve] : years;
  const near = years.slice(-2).reverse();
  const last = near[0];
  if (!last) {
    return (
      <CardBlock label="Figures" data-testid="no-years">
        <p className="type-body">No fiscal year of this company could be read whole, so there is nothing to show yet.</p>
      </CardBlock>
    );
  }
  const revenue = page.business.find((row) => row.id === "revenue_shown");
  const quality = [...page.quality, ...page.debt, ...page.oneOffs.named, ...page.industry.books.flatMap((one) => one.measures.map(({ row }) => row))];
  return (
    <ExplainFrame reports={reports}>
      <div className={CARD_GRID}>
        <CardBlock title="In short" data-testid="summary">
          {page.summary?.length ? <p className="max-w-3xl text-[15px] leading-relaxed">{page.summary.join(" ")}</p> : <p className="type-body text-ink-2">No summary: no sentence put together from the figures passed its check.</p>}
        </CardBlock>

        <SectionCard label="Business" title="Business" caption="Tap a name to read what it means, how it was worked out and where the figures stand.">
          <div className="grid gap-6 lg:grid-cols-2 lg:gap-10">
            <div className="flex min-w-0 flex-col">
              <PeriodTable label="Business" rows={page.business} periods={all} />
              {page.segments.length ? null : <p className="type-meta mt-3 text-ink-2 max-sm:px-3">The company as a whole: segments not available in structured data.</p>}
              <FailedNote rows={page.business} />
            </div>
            {revenue ? <RevenueBars row={revenue} periods={years} /> : null}
          </div>
          {page.segments.map((segment) => (
            <div key={segment.name} className="mt-6 flex flex-col gap-1" data-testid="segment">
              <h3 className={SUB}>{segment.name}</h3>
              <PeriodTable label={segment.name} rows={segment.rows} periods={all} />
            </div>
          ))}
          <Sources rows={page.business} reports={reports} />
        </SectionCard>

        <SectionCard label="Quality and debt" title="Quality and debt" caption={`${last.name}${near[1] ? ", and the year before" : ""}. All years stand under “More detail”.`}>
          <div className="grid gap-6 lg:grid-cols-2 lg:gap-10">
            <div className="flex min-w-0 flex-col gap-1">
              <h3 className={SUB}>Quality</h3>
              <YearTable label="Quality" rows={page.quality} periods={near} />
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <h3 className={SUB}>Debt</h3>
              <YearTable label="Debt" rows={page.debt} periods={near} />
            </div>
          </div>
          <div className="mt-6 flex flex-col gap-1" data-testid="one-offs">
            <h3 className={SUB}>One-off items</h3>
            {page.oneOffs.named.length ? (
              <div className="lg:w-1/2 lg:pr-5">
                <YearTable label="One-off items" rows={page.oneOffs.named} periods={near} />
              </div>
            ) : null}
            {page.oneOffs.none.map((none) => (
              <p key={none.reason} className="type-meta mt-1 text-ink-2 max-sm:px-3" data-reason={none.reason}>
                {upper(none.reason)}, for these years: {none.labels.join("; ")}.
              </p>
            ))}
          </div>
          <IndustryBlock page={page} />
          <FailedNote rows={quality} />
          <Sources rows={quality} reports={reports} />
        </SectionCard>

        <SectionCard label="Where the cash went" title="Where the cash went" caption={`Fiscal ${years[0].year} to ${last.year}.`}>
          <div className="flex flex-col gap-6">
            <CashPicture rows={PICTURE.flatMap((id) => page.cash.find((row) => row.id === id) ?? [])} periods={years} />
            <YearTable label="Where the cash went" rows={page.cash} periods={years} />
          </div>
          <FailedNote rows={page.cash} />
          <Sources rows={page.cash} reports={reports} />
        </SectionCard>

        <Checks page={page} />

        <p className="type-body px-1 text-ink-3" data-testid="stage-two">
          Conclusion and valuation come in stage 2.
        </p>

        <CardBlock title="Peers" data-testid="peers">
          <p className="type-body text-ink-2">No peers have been chosen for this company yet.</p>
        </CardBlock>

        <More page={page} />
      </div>
    </ExplainFrame>
  );
}

function Checks({ page: { checks, reports } }: { page: Page }) {
  const { failed, notRun, passed, report } = checks;
  return (
    <CardBlock title="Audit checks" data-testid="checks">
      <div className="type-body flex flex-col gap-4">
        <p className="max-w-3xl">
          {failed.length ? "The figures are shown as the company reported them; nothing was corrected or hidden. " : "No audit check has failed. "}
          {report === null ? "" : `On the latest annual report, ${count(passed)} passed${notRun.length ? ` and ${count(notRun.length)} could not run` : ""}.`}
        </p>
        {failed.length ? (
          <ul className="flex flex-col gap-3">
            {failed.map((c) => (
              <li key={`${c.name} ${c.day}`} className="flex flex-col gap-0.5" data-testid="failed-check">
                <span className="font-semibold">
                  Failed: {c.name}, {c.day}
                </span>
                <span>A difference of {c.difference}.</span>
                <span className="type-meta flex flex-wrap gap-x-4 max-sm:gap-y-1">
                  {c.reports.map((i) => (
                    <ReportLine key={i} report={reports[i]} />
                  ))}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        {notRun.length ? (
          <ul className="type-meta flex flex-col gap-1.5 text-ink-2">
            {notRun.map((c) => (
              <li key={c.name} data-testid="check-not-run">
                <span className="text-foreground">{upper(c.name)}</span>: not checked, because {lower(c.because)}.
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </CardBlock>
  );
}

function Fold({ title, children, ...rest }: { title: string; children: React.ReactNode; "data-testid"?: string }) {
  return (
    <details className="group/fold border-t first:border-t-0" {...rest}>
      <summary className="type-body flex min-h-12 cursor-pointer list-none items-center gap-2 font-semibold [&::-webkit-details-marker]:hidden">
        <span aria-hidden="true" className="inline-block w-3 text-ink-2 group-open/fold:rotate-90">
          ›
        </span>
        {title}
      </summary>
      <div className="flex min-w-0 flex-col gap-5 pb-5 max-sm:-mx-3">{children}</div>
    </details>
  );
}

const TEXT = "type-body text-ink-2 max-sm:px-3";

/** What is stored and not needed at a first look; unfolding it asks nothing of anybody. */
function More({ page: { industry, more, reports, years, twelve } }: { page: Page }) {
  const all = twelve ? [...years, twelve] : years;
  return (
    <details className={cn(CARD, "group/more")} data-testid="more">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
        <span className="type-card-title whitespace-nowrap">More detail</span>
        <span className="type-meta text-right text-ink-2 group-open/more:hidden">All years, statements, sources, checks</span>
      </summary>
      <div className="mt-3 flex flex-col border-t">
        <Fold title="All measures, all years" data-testid="more-measures">
          <div>
            <YearTable label="All measures" rows={more.measures} periods={all} />
            <FailedNote rows={more.measures} />
          </div>
          {more.priced ? (
            <div className="flex flex-col gap-1" data-testid="more-priced">
              <h3 className={SUB}>With the stored close{more.priced.day ? ` of ${more.priced.day}` : ""}</h3>
              <YearTable label="With the stored close" rows={more.priced.rows} periods={[more.priced.period]} />
              <FailedNote rows={more.priced.rows} />
            </div>
          ) : null}
        </Fold>
        <Fold title="The statements" data-testid="more-statements">
          {more.statements.map((s) => (
            <div key={s.name} className="flex flex-col gap-1">
              <h3 className={SUB}>{upper(s.name)}</h3>
              <YearTable label={upper(s.name)} rows={s.rows} periods={years} />
              <FailedNote rows={s.rows} />
            </div>
          ))}
          {more.absent.length ? <p className={TEXT}>Not reported by the company in these years: {more.absent.join("; ")}.</p> : null}
        </Fold>
        <Fold title="Restated figures" data-testid="more-restated">
          {more.restated.length ? (
            <ul className="flex flex-col gap-4 max-sm:px-3">
              {more.restated.map((r) => (
                <li key={r.what} className="type-body flex flex-col gap-0.5">
                  <span className="font-semibold">{r.what}</span>
                  <span>First reported: {r.first}</span>
                  <span className="type-meta">
                    <ReportLine report={reports[r.firstReport]} />
                  </span>
                  <span>Last reported, and shown on this page: {r.last}</span>
                  <span className="type-meta">
                    <ReportLine report={reports[r.lastReport]} />
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className={TEXT}>No figure of the stored reports was changed by a later one.</p>
          )}
        </Fold>
        <Fold title="The reports read" data-testid="more-reports">
          <ul className="type-body flex flex-col gap-1 max-sm:px-3">
            {reports.map((report, i) => (
              <li key={i}>
                <ReportLine report={report} />
              </li>
            ))}
          </ul>
          {reports.some((r) => r.amended) ? <p className={TEXT}>An amended report replaces only the figures it carries.</p> : null}
        </Fold>
        <Fold title="All audit checks" data-testid="more-checks">
          {more.checks.map((c) => (
            <div key={c.report} className="type-meta flex flex-col gap-1 text-ink-2 max-sm:px-3">
              <h3 className="type-body font-semibold text-foreground">
                {reports[c.report].text}, filed {reports[c.report].filed}
              </h3>
              {c.failed.map((name) => (
                <p key={name}>Failed: {name}.</p>
              ))}
              {c.passed.length ? <p>Passed: {c.passed.join("; ")}.</p> : null}
              {c.notRun.map((n) => (
                <p key={n.because}>
                  Not checked, because {lower(n.because)}: {n.names.join("; ")}.
                </p>
              ))}
            </div>
          ))}
        </Fold>
        <Fold title="What the measures mean" data-testid="more-definitions">
          <dl className="type-body flex flex-col gap-3 max-sm:px-3">
            {[...more.measures, ...(more.priced?.rows ?? [])].map((m) => (
              <div key={m.id}>
                <dt className="font-semibold">{m.label}</dt>
                <dd className="text-ink-2">{m.words}</dd>
              </div>
            ))}
          </dl>
        </Fold>
        {industry.books.length ? (
          <Fold title={industry.books.length > 1 ? "The industry playbooks" : "The industry playbook"} data-testid="more-playbook">
            {industry.books.map(({ book }) => (
              <PlaybookText key={book.playbook} book={book} labels={new Map(more.measures.map((m) => [m.id, m.label]))} />
            ))}
          </Fold>
        ) : null}
        <Fold title="What the checks cannot prove" data-testid="more-limits">
          <p className={TEXT}>
            That the company marked its own figures rightly in the data it files, and that our reading of a rarely used line is right for every company. The audit checks and your own look at the report behind a figure are the defence.
          </p>
        </Fold>
      </div>
    </details>
  );
}
