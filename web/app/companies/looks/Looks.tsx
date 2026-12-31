// TWO LOOKS of a company's page, FOR PICTURES ONLY (the owner's order of 2026-12-29, point 4, D-759; with the formula panel, D-762). Nothing
// here is on the live page: app/companies/[company]/look/[version] opens them, and only on the test server. Both keep the head, the
// switch of the periods and the page's own charts and blocks, and both have the line of sections that stays on top.
//   A, "the report": one calm column on one sheet, read from top to bottom; the key figures are a short list.
//   B, "the dashboard": the full width; the key figures are tiles and the charts stand side by side, each in its own card.
// "Valuation" is in the line only when it is live, and it is not: neither look has it. What is rarely needed stands under "More detail".
import { CARD, CARD_GRID, CardBlock } from "@/app/components/CardBlock";
import { KPI_LABEL, KPI_VALUE, SectionCard } from "@/app/components/SectionCard";
import type { Peers } from "@/lib/companies/peers";
import type { View } from "@/lib/companies/periods";
import { PICTURE, tileText, type Page, type Tile } from "@/lib/companies/view";
import { cn } from "@/lib/utils";
import { Change, Head, More } from "../CompanyView";
import { ExplainFrame, FigureButton } from "../Explain";
import { IndustryBlock } from "../Industry";
import PeersBlock from "../Peers";
import PeriodSwitch from "../PeriodSwitch";
import { CashPicture, Lines, RevenueBars, Spark } from "../Pictures";
import SegmentsBlock from "../Segments";
import { FailedChecks, NotTheBusiness } from "../SheetView";
import { YearTable } from "../Tables";
import { FormulaButton, FormulaFrame, FormulaSign, type Opened } from "./FormulaPanel";
import SectionLine, { type SectionName } from "./SectionLine";

export const CAPITAL = "return_on_operating_assets";
/** The few figures on top, the most important first: the page's four, and the return on capital after the margin. */
const KEY = ["revenue_shown", "operating_margin", CAPITAL, "free_cash_flow", "net_debt_to_ebitda"];
/** Under the line it must not hide a heading it jumps to. */
const JUMP = "scroll-mt-14";
/** A block that brings its own heading, alone in a card: without the room and the line it keeps above itself under a chart. */
const BARE = "min-w-0 max-sm:-mx-3 [&>*]:mt-0 [&>*]:border-t-0 [&>*]:pt-0";
const SECTIONS: SectionName[] = [
  { id: "summary", title: "Summary" },
  { id: "business", title: "Business" },
  { id: "quality", title: "Quality and debt" },
  { id: "cash", title: "Cash" },
  // { id: "valuation", title: "Valuation" } joins here when the valuation is live
  { id: "peers", title: "Peers" },
];

/** The large figures: the page's own, and one made the same way of a row that is not among them. */
function keyFigures(page: Page): Tile[] {
  const [from, last, before] = [page.years[0], page.years.at(-1), page.years.at(-2)];
  return KEY.flatMap((id): Tile[] => {
    const tile = page.tiles.find((one) => one.row.id === id);
    if (tile) return [tile];
    const row = page.more.measures.find((one) => one.id === id);
    const cells = row?.cells.slice(0, page.years.length);
    const now = cells?.at(-1);
    if (!row || !cells || !now || !last || now.value === null) return [];
    const was = before ? cells.at(-2) : null;
    return [{ row, ...tileText(now, false), change: was && was.value !== null ? `${was.text} in ${before!.head}` : null, points: cells.map((c) => c.value), from: from.head, to: last.head }];
  });
}

type Shown = { page: Page; note: string | null; peers: Peers | null; view: View; said: string; address: (to: View) => string; formulas: Record<string, Opened> };

function Top({ page, note, view, said, address }: Shown) {
  return (
    <>
      <Head page={page} />
      {note ? (
        <p className="type-body px-1 text-ink-2" data-testid="reading-note">
          {note}
        </p>
      ) : null}
      <PeriodSwitch view={view} to={address} said={said} replace />
      <SectionLine sections={SECTIONS} />
    </>
  );
}

function Summary({ page }: { page: Page }) {
  return page.summary?.length ? <p className="max-w-3xl text-[15px] leading-relaxed" data-testid="summary">{page.summary.join(" ")}</p> : <p className="type-body text-ink-2">No summary: no sentence put together from the figures passed its check.</p>;
}

/** A: one row a figure. A ratio that has its formula opens the panel; every other figure opens what it opens today. */
function KeyRow({ tile: { row, text, change }, opens }: { tile: Tile; opens: boolean }) {
  const look = "flex min-h-12 w-full items-center justify-between gap-4 py-2 text-left hover:bg-ctl-hover";
  const inside = (
    <>
      <span className="flex min-w-0 flex-col">
        <span className="flex items-center gap-1.5 font-medium">
          {row.label}
          {opens ? <FormulaSign /> : null}
        </span>
        {change ? <span className="type-meta text-ink-2">{change}</span> : null}
      </span>
      <span className="text-[20px] leading-tight font-semibold whitespace-nowrap tabular-nums" data-key={row.id}>{text}</span>
    </>
  );
  return opens ? (
    <FormulaButton id={row.id} className={look}>{inside}</FormulaButton>
  ) : (
    <FigureButton label={row.label} words={row.words} details={row.details} period={row.details.at(0)?.period} className={look}>{inside}</FigureButton>
  );
}

/** B: one tile a figure, with its five years as a small line. */
function KeyTile({ tile: { row, text, words, change, points, from, to }, opens }: { tile: Tile; opens: boolean }) {
  const look = cn(CARD, "flex flex-col items-stretch gap-1 text-left hover:bg-ctl-hover max-sm:p-3");
  const inside = (
    <>
      <span className={cn(KPI_LABEL, "flex min-h-8 items-start justify-between gap-1.5 leading-tight")}>
        {row.label}
        {opens ? <span className="pt-0.5"><FormulaSign /></span> : null}
      </span>
      <span className={words ? "type-card-title" : KPI_VALUE} data-key={row.id}>{text}</span>
      <span className="type-meta min-h-[17px] text-ink-2">{change}</span>
      {points.length ? <Spark points={points} /> : null}
      <span aria-hidden="true" className="type-meta flex justify-between text-ink-3">
        <span>{from}</span>
        <span>{to}</span>
      </span>
    </>
  );
  return opens ? (
    <FormulaButton id={row.id} className={look}>{inside}</FormulaButton>
  ) : (
    <FigureButton label={row.label} words={row.words} details={row.details} period={row.details.at(0)?.period} className={look}>{inside}</FigureButton>
  );
}

/** A section of the report: its heading, then its pictures one under another, each as wide as the column. */
function Part({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-label={title} className={cn(JUMP, "flex flex-col gap-6 py-7 first:pt-0 last:pb-0")}>
      <h2 className="type-card-title">{title}</h2>
      <div className="flex min-w-0 flex-col gap-8 max-sm:-mx-3">{children}</div>
    </section>
  );
}

function LookA(shown: Shown) {
  const { page, peers, formulas } = shown;
  const { charts, years } = page;
  const against = [charts.cashFlow, charts.profit].flatMap((row) => row ?? []);
  const few = [...page.main, ...page.oneOffs.named];
  const cash = page.cash.filter((row) => row.cells.some((c) => c.value !== null));
  return (
    <div className="mx-auto flex w-full max-w-[760px] flex-col gap-[var(--card-gap)]" data-look="a">
      <Top {...shown} />
      <NotTheBusiness found={page.notTheBusiness} />
      <FailedChecks failed={page.checks.failed} reports={page.reports} />
      <article className={cn(CARD, "flex flex-col divide-y divide-[var(--rule)]")}>
        <section id="summary" aria-label="Summary" className={cn(JUMP, "flex flex-col gap-4 pb-7")}>
          <Summary page={page} />
          <div className="flex flex-col divide-y divide-[var(--rule)] border-y" data-testid="key-figures">
            {keyFigures(page).map((tile) => (
              <KeyRow key={tile.row.id} tile={tile} opens={Boolean(formulas[tile.row.id])} />
            ))}
          </div>
          <p className="type-meta text-ink-3">Press any figure for its source. A figure with the small sign shows its formula.</p>
        </section>
        <Part id="business" title="Business">
          {charts.revenue ? <RevenueBars row={charts.revenue} growth={charts.growth} periods={years} /> : null}
          {charts.margins.length ? <Lines title="Margins: what is left of revenue" rows={charts.margins} periods={years} data-testid="margins-picture" /> : null}
          <SegmentsBlock segments={page.segments} />
        </Part>
        <Part id="quality" title="Quality and debt">
          {against.length ? <Lines title="Cash against profit: does the profit arrive as cash?" rows={against} periods={years} data-testid="cash-profit-picture" /> : null}
          {few.length ? <YearTable quiet label="Quality and debt" rows={few} periods={years.slice(-2).reverse()} /> : null}
          <IndustryBlock page={page} change={<Change page={page} />} />
        </Part>
        <Part id="cash" title="Where the cash went">
          <CashPicture rows={PICTURE.flatMap((id) => cash.find((row) => row.id === id) ?? [])} periods={years} />
        </Part>
      </article>
      <div id="peers" className={JUMP}>
        <PeersBlock peers={peers} />
      </div>
      <More page={page} />
    </div>
  );
}

function LookB(shown: Shown) {
  const { page, peers, formulas } = shown;
  const { charts, years } = page;
  const against = [charts.cashFlow, charts.profit].flatMap((row) => row ?? []);
  const few = [...page.main, ...page.oneOffs.named];
  const cash = page.cash.filter((row) => row.cells.some((c) => c.value !== null));
  const pair = cn(CARD_GRID, JUMP, "lg:grid-cols-2");
  return (
    <div className={CARD_GRID} data-look="b">
      <Top {...shown} />
      <section id="summary" aria-label="Summary" className={cn(CARD_GRID, JUMP)}>
        <div className="grid grid-cols-2 gap-[var(--card-gap)] lg:grid-cols-5" data-testid="key-figures">
          {keyFigures(page).map((tile) => (
            <KeyTile key={tile.row.id} tile={tile} opens={Boolean(formulas[tile.row.id])} />
          ))}
        </div>
        <NotTheBusiness found={page.notTheBusiness} />
        <FailedChecks failed={page.checks.failed} reports={page.reports} />
        <CardBlock title="In short">
          <Summary page={page} />
        </CardBlock>
      </section>
      <section id="business" aria-label="Business" className={pair}>
        <SectionCard label="Revenue" title="Revenue">{charts.revenue ? <RevenueBars row={charts.revenue} growth={charts.growth} periods={years} /> : null}</SectionCard>
        <SectionCard label="Margins" title="Margins">{charts.margins.length ? <Lines title="What is left of revenue" rows={charts.margins} periods={years} data-testid="margins-picture" /> : null}</SectionCard>
        {page.segments === null ? null : (
          <div className={cn(CARD, "lg:col-span-2")}>
            <div className={BARE}><SegmentsBlock segments={page.segments} /></div>
          </div>
        )}
      </section>
      <section id="quality" aria-label="Quality and debt" className={pair}>
        <SectionCard label="Cash against profit" title="Cash against profit">{against.length ? <Lines title="Does the profit arrive as cash?" rows={against} periods={years} data-testid="cash-profit-picture" /> : null}</SectionCard>
        <SectionCard label="Quality and debt" title="Quality and debt">
          {few.length ? <YearTable quiet label="Quality and debt" rows={few} periods={years.slice(-2).reverse()} /> : null}
        </SectionCard>
        <div className={cn(CARD, "lg:col-span-2")}>
          <div className={BARE}><IndustryBlock page={page} change={<Change page={page} />} /></div>
        </div>
      </section>
      <section id="cash" aria-label="Where the cash went" className={JUMP}>
        <SectionCard label="Where the cash went" title="Where the cash went">
          <CashPicture rows={PICTURE.flatMap((id) => cash.find((row) => row.id === id) ?? [])} periods={years} />
        </SectionCard>
      </section>
      <div id="peers" className={JUMP}>
        <PeersBlock peers={peers} />
      </div>
      <More page={page} />
    </div>
  );
}

export default function Look({ version, ...shown }: Shown & { version: "a" | "b" }) {
  const { page, peers } = shown;
  return (
    <ExplainFrame reports={peers ? [...page.reports, ...peers.reports] : page.reports}>
      <FormulaFrame formulas={shown.formulas}>{version === "a" ? <LookA {...shown} /> : <LookB {...shown} />}</FormulaFrame>
    </ExplainFrame>
  );
}
