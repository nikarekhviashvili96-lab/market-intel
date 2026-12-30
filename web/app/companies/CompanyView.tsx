// A company's page (SPEC-0026 REQ-2603 to REQ-2608, REQ-2617, REQ-2622; the owner's order of 2026-12-29): what the company is and
// four large figures, a failed audit check in one line, the short summary, then the charts of Business, Quality and debt and
// "Where the cash went", the line of stage 2, Peers, and everything else whole behind "More detail": all years, the statements,
// the sources, what was restated or not reported, and every check. The page shows stored rows and calculates nothing
// (lib/companies/view.ts); every stored string is a text node, every address passed safeLink.
import { CARD, CARD_GRID, CardBlock } from "@/app/components/CardBlock";
import { TickerLogo } from "@/app/components/Logo";
import { KPI_LABEL, KPI_VALUE, SectionCard } from "@/app/components/SectionCard";
import { noIndustry, NONE, PLAYBOOKS } from "@/lib/companies/playbooks";
import type { Peers } from "@/lib/companies/peers";
import { PICTURE, type Page, type Tile } from "@/lib/companies/view";
import { lower, upper } from "@/lib/companies/words";
import { SOURCE_LINK } from "@/lib/issue-look";
import { cn } from "@/lib/utils";
import { ExplainFrame, FigureButton, ReportLine } from "./Explain";
import { Draft, IndustryBlock, IndustryNotes, PlaybookText } from "./Industry";
import IndustryChoice from "./IndustryChoice";
import PeersBlock from "./Peers";
import { CashPicture, Lines, RevenueBars, Spark } from "./Pictures";
import { FailedNote, YearTable } from "./Tables";

const SUB = "type-body font-semibold max-sm:px-3";
const count = (n: number): string => `${n} ${n === 1 ? "check" : "checks"}`;
const list = (items: string[]): string => (items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items.at(-1)}` : items.join(""));

/** The owner's own choice of the industry: at the heading "Industry", and in the head of a company that has no figures yet. */
function Change({ page: { company, industry } }: { page: Page }) {
  return <IndustryChoice company={company} playbook={industry.playbook} second={industry.second} options={PLAYBOOKS.map((book) => ({ name: book.playbook, title: book.title, about: book.companies }))} none={NONE} />;
}

/** What the company is: its logo (the site's own tile, as on every page), name, ticker, industry and the day of its newest report. */
function Head({ page }: { page: Page }) {
  const { industry } = page;
  return (
    <header className="flex items-center gap-3" data-testid="company-head">
      {page.ticker ? (
        <TickerLogo ticker={page.ticker} name={page.name} size={44} />
      ) : (
        <span aria-hidden="true" className="inline-grid size-11 shrink-0 place-items-center rounded-tile border border-rule bg-[var(--logo-tile)] font-semibold text-ink-2">
          {page.name.charAt(0).toUpperCase()}
        </span>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h1 className="type-page-title min-w-0 break-words">{page.name}</h1>
        <div className="type-meta flex flex-wrap items-center gap-x-2 gap-y-1 text-ink-2">
          {page.ticker ? <span className="font-semibold text-foreground" data-testid="head-ticker">{page.ticker}</span> : null}
          <span className="inline-flex flex-wrap items-center gap-x-1.5" data-testid="head-industry">
            {industry.books.length
              ? industry.books.map(({ book, draft }, i) => (
                  <span key={book.playbook} className="inline-flex items-center gap-1.5">
                    {i ? `and ${book.title}` : book.title}
                    <Draft on={draft} />
                  </span>
                ))
              : noIndustry(industry.playbook)}
          </span>
          {page.filed ? <span>Latest report filed {page.filed}</span> : null}
        </div>
      </div>
      {page.years.length ? null : <Change page={page} />}
    </header>
  );
}

/** One of the four large figures: a button, as every figure of the page is. */
function Figure({ tile: { row, text, words, change, points, from, to } }: { tile: Tile }) {
  return (
    <FigureButton label={row.label} words={row.words} details={row.details} period={row.details.at(0)?.period} className={cn(CARD, "flex flex-col items-stretch gap-1 text-left hover:bg-ctl-hover max-sm:p-3")} data-testid="tile">
      <span className={KPI_LABEL}>{row.label}</span>
      <span className={words ? "type-card-title" : KPI_VALUE} data-tile={row.id}>
        {text}
      </span>
      <span className="type-meta min-h-[17px] text-ink-2">{change}</span>
      <Spark points={points} />
      <span aria-hidden="true" className="type-meta flex justify-between text-ink-3">
        <span>{from}</span>
        <span>{to}</span>
      </span>
    </FigureButton>
  );
}

export default function CompanyView({ page, note, peers = null }: { page: Page; note?: string | null; /** null: they could not be read. */ peers?: Peers | null }) {
  const { years, twelve, reports, charts } = page;
  const all = twelve ? [...years, twelve] : years;
  const near = years.slice(-2).reverse();
  const last = near[0];
  const head = (
    <>
      <Head page={page} />
      {note ? (
        <p className="type-body px-1 text-ink-2" data-testid="reading-note">
          {note}
        </p>
      ) : null}
    </>
  );
  if (!last) {
    return (
      <>
        {head}
        <CardBlock label="Figures" data-testid="no-years">
          <p className="type-body">No fiscal year of this company could be read whole, so there is nothing to show yet.</p>
        </CardBlock>
      </>
    );
  }
  const cash = page.cash.filter((row) => row.cells.some((c) => c.value !== null));
  const against = [charts.cashFlow, charts.profit].flatMap((row) => row ?? []);
  const few = [...page.main, ...page.oneOffs.named];
  return (
    <ExplainFrame reports={peers ? [...reports, ...peers.reports] : reports}>
      <div className={CARD_GRID}>
        {head}
        {page.tiles.length ? (
          <div className="grid grid-cols-2 gap-[var(--card-gap)] lg:grid-cols-4" data-testid="tiles">
            {page.tiles.map((tile) => (
              <Figure key={tile.row.id} tile={tile} />
            ))}
          </div>
        ) : null}

        {page.notTheBusiness.length ? (
          <div className={cn(CARD, "type-body flex flex-col gap-3 py-3 sm:py-3")} data-testid="not-the-business">
            {page.notTheBusiness.map(({ sentence, sources }, i) => (
              <div key={sentence} className="flex flex-col gap-1" data-testid="not-the-business-period">
                <p className="max-w-3xl">
                  {i ? null : <span className="font-semibold">Read the profit with care. </span>}
                  {sentence}
                </p>
                {sources.map(({ text, href }) => (href ? <a key={text} href={href} {...SOURCE_LINK} className="type-meta inline-flex min-h-11 items-center self-start text-primary underline underline-offset-2 sm:min-h-6">{text}</a> : <span key={text} className="type-meta text-ink-2">{text}</span>))}
              </div>
            ))}
          </div>
        ) : null}

        {page.checks.failed.map((c) => (
          <p key={`${c.name} ${c.day}`} className={cn(CARD, "type-body py-3 sm:py-3")} data-testid="failed-check">
            <span className="font-semibold text-down-text">An audit check failed:</span> “{c.name}” does not hold at {c.day}{c.difference ? `, off by ${c.difference}` : ""}
            {c.touches.length ? `. It touches the figures of ${list(c.touches)}` : ""}. <ReportLine report={reports[c.reports[0]]} />
          </p>
        ))}

        <CardBlock title="In short" data-testid="summary">
          {page.summary?.length ? <p className="max-w-3xl text-[15px] leading-relaxed">{page.summary.join(" ")}</p> : <p className="type-body text-ink-2">No summary: no sentence put together from the figures passed its check.</p>}
          <p className="type-meta mt-2 text-ink-3">Tap any figure for its source, its formula and its notes.</p>
        </CardBlock>

        <SectionCard label="Business" title="Business">
          <div className="grid gap-6 lg:grid-cols-2 lg:gap-10">
            <div className="flex min-w-0 flex-col gap-4">
              {charts.revenue ? <RevenueBars row={charts.revenue} growth={charts.growth} periods={years} /> : null}
            </div>
            {charts.margins.length ? <Lines title="Margins: what is left of revenue" rows={charts.margins} periods={years} data-testid="margins-picture" /> : null}
          </div>
          <div className="mt-6 max-sm:hidden">
            <YearTable quiet label="Business" rows={page.businessTable} periods={all} />
          </div>
          {page.segments.map((segment) => (
            <div key={segment.name} className="mt-6 flex flex-col gap-1" data-testid="segment">
              <h3 className={SUB}>{segment.name}</h3>
              <YearTable quiet label={segment.name} rows={segment.rows.map((row) => ({ ...row, cells: row.cells.slice(-2).reverse(), details: row.details }))} periods={all.slice(-2).reverse()} />
            </div>
          ))}
          {page.segments.length ? null : <p className="type-meta mt-3 text-ink-3 max-sm:px-3">The company as a whole: segments not available in structured data.</p>}
        </SectionCard>

        <SectionCard label="Quality and debt" title="Quality and debt">
          <div className="grid gap-6 lg:grid-cols-2 lg:gap-10">
            {against.length ? <Lines title="Cash against profit: does the profit arrive as cash?" rows={against} periods={years} data-testid="cash-profit-picture" /> : null}
            {few.length ? (
              <div className="min-w-0">
                <YearTable quiet label="Quality and debt" rows={few} periods={near} />
              </div>
            ) : null}
          </div>
          <IndustryBlock page={page} change={<Change page={page} />} />
        </SectionCard>

        <SectionCard label="Where the cash went" title="Where the cash went">
          <div className="flex flex-col gap-6">
            <CashPicture rows={PICTURE.flatMap((id) => cash.find((row) => row.id === id) ?? [])} periods={years} />
            <div className="max-sm:hidden">
              <YearTable quiet label="Where the cash went" rows={cash} periods={years} />
            </div>
          </div>
        </SectionCard>

        <p className="type-body px-1 text-ink-3" data-testid="stage-two">
          Conclusion and valuation come in stage 2.
        </p>

        <PeersBlock peers={peers} />

        <More page={page} />
      </div>
    </ExplainFrame>
  );
}

/** The audit checks of the latest annual report in words: what failed with its difference, how many passed, and what could not run. */
function Checks({ page: { checks, reports } }: { page: Page }) {
  const { failed, notRun, passed, report } = checks;
  return (
      <div className="type-body flex flex-col gap-4 max-sm:px-3" data-testid="checks">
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
function More({ page }: { page: Page }) {
  const { industry, more, reports, years, twelve } = page;
  const all = twelve ? [...years, twelve] : years;
  return (
    <details className={cn(CARD, "group/more")} data-testid="more">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
        <span className="type-card-title whitespace-nowrap">More detail</span>
        <span className="type-meta text-right text-ink-2 group-open/more:hidden">All years, statements, sources and checks</span>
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
          <div className="flex flex-col gap-1" data-testid="more-cash">
            <h3 className={SUB}>Where the cash went</h3>
            <YearTable label="Where the cash went, every row" rows={page.cash} periods={years} />
            <FailedNote rows={page.cash} />
          </div>
          {page.segments.map((segment) => (
            <div key={segment.name} className="flex flex-col gap-1">
              <h3 className={SUB}>{segment.name}</h3>
              <YearTable label={`${segment.name}, every year`} rows={segment.rows} periods={all} />
            </div>
          ))}
          {page.oneOffs.none.map((none) => (
            <p key={none.reason} className={TEXT} data-reason={none.reason}>
              {none.reason === "not reported by the company" ? "One-off items not reported in any of these years" : `One-off items without a figure in any of these years (${none.reason})`}: {none.labels.join("; ")}.
            </p>
          ))}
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
          <Checks page={page} />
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
            <IndustryNotes industry={industry} />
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
