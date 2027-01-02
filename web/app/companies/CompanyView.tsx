// A company's page (SPEC-0026 REQ-2603 to REQ-2608, REQ-2617, REQ-2622; look B, "the dashboard", the owner's choice of 2026-12-31, D-759 and
// D-762): what the company is, the switch of the periods, the line of sections that stays on top, five large figures, a failed audit
// check in one line, the short summary, then the charts side by side, each in its own card, the line of stage 2, Peers, and
// everything else whole behind "More detail": the industry, all years, the statements, the sources, what was restated or not
// reported, and every check. This is Annual, and the other two periods are ./SheetView. The page shows stored rows and calculates nothing
// (lib/companies/view.ts) but the shares and one sum of the table of segments (lib/companies/segments.ts); every stored string is a text node, every address passed safeLink.
import Link from "next/link";
import { CARD, CARD_GRID, CardBlock } from "@/app/components/CardBlock";
import { buttonClass } from "@/app/portfolio/ui";
import { TickerLogo } from "@/app/components/Logo";
import { KPI_LABEL, KPI_VALUE, SectionCard } from "@/app/components/SectionCard";
import { checkedLines } from "@/lib/companies/checked";
import { noIndustry, NONE, PLAYBOOKS } from "@/lib/companies/playbooks";
import type { Peers } from "@/lib/companies/peers";
import type { Formula } from "@/lib/companies/formula";
import type { Shown } from "@/lib/companies/periods";
import { ofRow, PICTURE, type Page, type Tile } from "@/lib/companies/view";
import { reportedYears } from "@/lib/companies/cash-river";
import { lower, oneUnit, shortMoney, upper } from "@/lib/companies/words";
import { cn } from "@/lib/utils";
import { ExplainFrame, FigureButton, FormulaSign } from "./Explain";
import { Draft, IndustryBlock, IndustryNotes, PlaybookText } from "./Industry";
import IndustryChoice from "./IndustryChoice";
import CashRiver from "./lazy-river";
import PeersBlock from "./Peers";
import PeriodSwitch from "./PeriodSwitch";
import { CashPicture, Lines, RevenueBars, Spark } from "./Pictures";
import { ReportLine } from "./ReportLine";
import SectionLine, { type SectionName } from "./SectionLine";
import SegmentsBlock from "./Segments";
import SheetView, { FailedChecks, JUMP, NotTheBusiness } from "./SheetView";
import { FailedNote, YearTable } from "./Tables";

const SUB = "type-body font-semibold max-sm:px-3";
const count = (n: number): string => `${n} ${n === 1 ? "check" : "checks"}`;

/** The owner's own choice of the industry: in "Industry" under "More detail", and in the head of a company that has no figures yet. */
function Change({ page: { company, industry } }: { page: Page }) {
  return <IndustryChoice company={company} playbook={industry.playbook} second={industry.second} options={PLAYBOOKS.map((book) => ({ name: book.playbook, title: book.title, about: book.companies }))} none={NONE} />;
}

/** The way to the company's valuation, at the top of its page beside the name, whatever periods the page stands on (the owner's order of 2027-01-01). */
export function ValuationLink({ href }: { href: string }) {
  return (
    <Link href={href} prefetch={false} className={buttonClass("primary", "shrink-0 print:hidden")} data-testid="open-valuation">
      Valuation
    </Link>
  );
}

/** What the company is: its logo (the site's own tile, as on every page), name, ticker, industry, its newest report and the day of the last check for a new one. */
function Head({ page, lab }: { page: Page; /** The address of its valuation; null where it is switched off. */ lab: string | null }) {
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
          {checkedLines(page.checked).map((line) => (
            <span key={line}>{line}</span>
          ))}
        </div>
      </div>
      {lab ? <ValuationLink href={lab} /> : null}
      {page.years.length ? null : <Change page={page} />}
    </header>
  );
}

/** One of the five large figures: a button, as every figure of the page is. */
function Figure({ tile: { row, text, words, change, points, from, to } }: { tile: Tile }) {
  return (
    <FigureButton {...ofRow(row)} period={row.details.at(0)?.period} className={cn(CARD, "flex flex-col items-stretch gap-1 text-left hover:bg-ctl-hover max-sm:p-3")} data-testid="tile">
      <span className={cn(KPI_LABEL, "leading-tight")}>
        {row.short ?? row.label}
        <FormulaSign measure={row.measure ? row.id : undefined} />
      </span>
      {row.over ? <span className="type-meta -mt-1 leading-tight text-ink-2">{row.over}</span> : null}
      <span className={words ? "type-card-title" : KPI_VALUE} data-tile={row.id}>
        {text}
      </span>
      {row.cells.at(-1)?.calculated ? <span className="type-meta -mt-1 text-ink-2">calculated</span> : null}
      <span className="type-meta min-h-[17px] text-ink-2">{change}</span>
      {points.length ? <Spark points={points} /> : null}
      <span aria-hidden="true" className="type-meta flex justify-between text-ink-2">
        <span>{from}</span>
        <span>{to}</span>
      </span>
    </FigureButton>
  );
}

/** A column and not a grid: in a grid the line of sections would stay only inside its own row. */
const PAGE = "flex min-w-0 flex-col gap-[var(--card-gap)]";
/** Two cards side by side; one alone has the whole width. */
const PAIR = cn(CARD_GRID, JUMP, "lg:grid-cols-2 [&>:only-child]:col-span-full");
/** The line's sections, those that are on the page. "Valuation" is one of them where its card is shown. */
const SECTIONS = { summary: "Summary", business: "Business", quality: "Quality and debt", cash: "Cash", valuation: "Valuation", peers: "Peers" };
const sectionsOf = (there: Partial<Record<keyof typeof SECTIONS, boolean>>): SectionName[] => (Object.keys(SECTIONS) as (keyof typeof SECTIONS)[]).flatMap((id) => (there[id] ? [{ id, title: SECTIONS[id] }] : []));

/** `view`, `said`, `sheet`: the periods the screen stands on (lib/companies/periods.ts); without them the page is Annual. */
export default function CompanyView({ page, note, peers = null, valuation = null, lab = null, view = "year", said = "", sheet = null, formulas }: Partial<Omit<Shown, "page">> & { /** The address of its valuation, for the button at the top; null while it is switched off for the company. */ lab?: string | null; /** The formulas of its calculated measures (lib/companies/formula.ts). */ formulas?: Record<string, Formula>; page: Page; note?: string | null; /** null: they could not be read. */ peers?: Peers | null; /** The small card "Valuation" (./PriceCard); null while it is switched off (lib/companies/valuation-service.ts). */ valuation?: React.ReactNode }) {
  const { years, reports, charts } = page;
  const near = years.slice(-2).reverse();
  const last = near[0];
  const head = (
    <>
      <Head page={page} lab={lab} />
      {note ? (
        <p className="type-body px-1 text-ink-2" data-testid="reading-note">
          {note}
        </p>
      ) : null}
      {page.checked.waiting ? (
        <p className="type-body px-1 text-ink-2" data-testid="report-waiting">
          {page.checked.waiting}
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
  const address = (to: string) => `/companies/${encodeURIComponent(page.ticker ?? page.company)}?period=${to}`;
  const top = (sections: SectionName[]) => (
    <>
      {head}
      <PeriodSwitch view={view} to={address} said={said} replace />
      <SectionLine sections={sections} />
    </>
  );
  const figures = (tiles: Tile[]) => (
    <>
      {tiles.length ? (
        <div className="grid grid-cols-2 gap-[var(--card-gap)] lg:grid-cols-5" data-testid="tiles">
          {tiles.map((tile) => (
            <Figure key={tile.row.id} tile={tile} />
          ))}
        </div>
      ) : null}
    </>
  );
  const card = valuation ? <div id="valuation" className={JUMP}>{valuation}</div> : null;
  if (view !== "year") {
    const shown = sheet && typeof sheet !== "string" ? sheet : null;
    return (
      <ExplainFrame reports={reports} formulas={formulas}>
        <div className={PAGE}>
          {top(shown ? sectionsOf({ summary: shown.tiles.length > 0, business: true, quality: true, cash: shown.cash.length > 0, valuation: Boolean(card) }) : [])}
          {shown?.tiles.length ? <div id="summary" className={JUMP}>{figures(shown.tiles)}</div> : null}
          {shown ? <SheetView sheet={shown} reports={reports} annual={address("year")} valuation={card} /> : (
            <CardBlock label="Quarterly" data-testid="no-quarters">
              <p className="type-body">{typeof sheet === "string" ? sheet : null}</p>
            </CardBlock>
          )}
          {shown ? null : card}
        </div>
      </ExplainFrame>
    );
  }
  const cash = page.cash.filter((row) => row.cells.some((c) => c.value !== null));
  // the amounts of one year in one unit, as the tables write them; the sums are lib/companies/cash-river.ts's, exact
  const river = reportedYears(years, [charts.revenue, ...page.cash, page.more.statements.flatMap(({ rows }) => rows).find((row) => row.id === "capital_expenditure")], (amounts) => oneUnit(amounts) ?? shortMoney);
  const against = [charts.cashFlow, charts.profit].flatMap((row) => row ?? []);
  const few = [...page.main, ...page.oneOffs.named];
  return (
    <ExplainFrame reports={peers ? [...reports, ...peers.reports] : reports} formulas={formulas}>
      <div className={PAGE}>
        {top(sectionsOf({ summary: true, business: true, quality: against.length + few.length > 0, cash: true, valuation: Boolean(card), peers: true }))}

        <div id="summary" className={cn(CARD_GRID, JUMP)}>
          {figures(page.tiles)}
          <NotTheBusiness found={page.notTheBusiness} />
          <FailedChecks failed={page.checks.failed} reports={reports} />
          <CardBlock title="In short" data-testid="summary">
            {page.summary?.length ? <p className="max-w-3xl text-[15px] leading-relaxed">{page.summary.join(" ")}</p> : <p className="type-body text-ink-2">No summary: no sentence put together from the figures passed its check.</p>}
            <p className="type-meta mt-2 text-ink-3 print:hidden">Press any figure for its source and its notes; one with the small fraction sign shows its formula.</p>
          </CardBlock>
        </div>

        <div id="business" className={PAIR}>
          {charts.revenue ? (
            <SectionCard label={ofRow(charts.revenue).label} title={ofRow(charts.revenue).label}>
              <RevenueBars row={charts.revenue} growth={charts.growth} periods={years} />
            </SectionCard>
          ) : null}
          {charts.margins.length ? (
            <SectionCard label="Margins" title="Margins">
              <Lines title="What is left of revenue" rows={charts.margins} periods={years} data-testid="margins-picture" />
            </SectionCard>
          ) : null}
          {/* the block brings its own heading and the room above it: alone in a card it needs no room */}
          <div className={cn(CARD, "lg:col-span-full")}>
            <div className="min-w-0 max-sm:-mx-3 [&>*]:mt-0">
              <SegmentsBlock segments={page.segments} />
            </div>
          </div>
        </div>

        {against.length || few.length ? (
          <div id="quality" className={PAIR}>
            {against.length ? (
              <SectionCard label="Cash against profit" title="Cash against profit">
                <Lines title="Does the profit arrive as cash?" rows={against} periods={years} data-testid="cash-profit-picture" />
              </SectionCard>
            ) : null}
            {few.length ? (
              <SectionCard label="Quality and debt" title="Quality and debt">
                <YearTable quiet label="Quality and debt" rows={few} periods={near} />
              </SectionCard>
            ) : null}
          </div>
        ) : null}

        <div id="cash" className={cn(CARD_GRID, JUMP)}>
          <SectionCard label="Where the cash went" title="Where the cash went">
            <CashPicture rows={PICTURE.flatMap((id) => cash.find((row) => row.id === id) ?? [])} periods={years} />
          </SectionCard>
          {/* the river stands after "Where the cash went", which stays until the owner has chosen (D-779) */}
          <SectionCard label="Cash river" title="Cash river" caption="Where the year's cash came from and where it went.">
            <CashRiver what="Year" unit={page.currency === "USD" ? "Amounts in dollars." : page.currency ? `Amounts in ${page.currency}.` : ""} years={river} />
          </SectionCard>
        </div>

        {card}

        <p className="type-body px-1 text-ink-3 print:hidden" data-testid="stage-two">
          {valuation ? "The conclusion comes in stage 2." : "Conclusion and valuation come in stage 2."}
        </p>

        <div id="peers" className={JUMP}>
          <PeersBlock peers={peers} abroad={page.currency !== null && page.currency !== "USD"} />
        </div>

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
  const { industry, more, reports, years } = page;
  return (
    <details className={cn(CARD, "group/more")} data-testid="more">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
        <span className="type-card-title whitespace-nowrap">More detail</span>
        <span className="type-meta text-right text-ink-2 group-open/more:hidden">Industry, all years, statements, sources and checks</span>
      </summary>
      <p className={cn(TEXT, "mt-3")} data-testid="more-legal">
        Name in the source’s list: {page.legal}
      </p>
      <div className="mt-3 flex flex-col border-t">
        <Fold title="Industry" data-testid="more-industry">
          <IndustryBlock page={page} change={<Change page={page} />} />
        </Fold>
        <Fold title="All measures, all years" data-testid="more-measures">
          <div>
            <YearTable label="All measures" rows={more.measures} periods={years} />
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
          {page.segments !== null && typeof page.segments !== "string" ? page.segments.every.map(({ label, rows, periods }) => (
            <div key={label} className="flex flex-col gap-1" data-testid="more-segments">
              <h3 className={SUB}>{label}</h3>
              <YearTable label={label} rows={rows} periods={periods} />
              <FailedNote rows={rows} />
            </div>
          )) : null}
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
          {more.absent.length ? <p className={TEXT}>No figure read for these years: {more.absent.join("; ")}.</p> : null}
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
                <dt className="font-semibold">{m.short ?? m.label}</dt>
                {m.short && m.short !== m.label ? <dd className="type-meta text-ink-3">{m.label}</dd> : null}
                <dd className="text-ink-2">{m.words}</dd>
              </div>
            ))}
          </dl>
        </Fold>
        {industry.books.length ? (
          <Fold title={industry.books.length > 1 ? "The industry playbooks" : "The industry playbook"} data-testid="more-playbook">
            {industry.books.map(({ book }) => (
              <PlaybookText key={book.playbook} book={book} labels={new Map(more.measures.map((m) => [m.id, m.short ?? m.label]))} />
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
