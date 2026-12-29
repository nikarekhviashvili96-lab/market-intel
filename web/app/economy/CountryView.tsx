// The country template (SPEC-0017 REQ-1703): one page shape for every country of lib/economy/countries.ts, drawn from
// the country's entry alone. The blocks come in one order, the owner's of 2026-12-25 (it replaces the order of SPEC-0018
// REQ-1801): the place of "What is happening", the key figures in one line, all the data — every group of figures and
// every chart, open on the page — the news, the sources, and last the calendar line. The order is written here and only
// here: an entry can neither move a block nor fold one. A block with nothing stored says so in one plain line
// (REQ-1705). This file knows tile kinds, line transforms and caption parts, which are code; it names no country — a
// country is data.
import Link from "next/link";
import { AccountLinks } from "@/app/components/AppNav";
import { CARD, CARD_GRID, CARD_ROWS } from "@/app/components/CardBlock";
import CountryAnalysisCard from "@/app/components/CountryAnalysisCard";
import { FigureCard, FigureRow } from "@/app/components/EconomyFigure";
import FeedCards, { type CardItem } from "@/app/components/FeedCards";
import { BarsLineChart, LinesChart } from "@/app/components/lazy-charts";
import { NoData } from "@/app/components/Page";
import PhotoCredits, { BandCredit } from "@/app/components/PhotoCredits";
import { CardSkeleton, RowsSkeleton, TilesSkeleton } from "@/app/components/Skeleton";
import { KEY_LINE, type CaptionPart, type ChartSpec, type Country, type GroupSpec, type LineSpec, type NewsSpec, type PolicyRateSpec, type TileSpec } from "@/lib/economy/countries";
import { policyDate, policyStale } from "@/lib/economy/policy-rate";
import { formatDate, formatPeriod, formatValue, periodOf, RATE_DIGITS } from "@/lib/format";
import { keepCase } from "@/lib/keep-case";
import { FRED_API_NOTICE, FRED_TERMS_URL, TERMS_ACCEPTANCE } from "@/lib/registry";
import { headlineOf } from "@/lib/headline";
import { figuresChanged, type CountryAnalysis } from "@/lib/load-country-analysis";
import { newsFrom } from "@/lib/load-country-news";
import type { FeedItem } from "@/lib/load-feed";
import type { SeriesData } from "@/lib/load-many";
import { firstTab } from "@/lib/menu-list";
import { withoutAdverts } from "@/lib/news-adverts";
import { categorize, NO_TOPIC } from "@/lib/news-category";
import { newsHref, REGIONS } from "@/lib/news-regions";
import type { Point } from "@/lib/observations";
import { buildTile, type Tile } from "@/lib/overview";
import { withOwnPictures } from "@/lib/story-picture";
import { photoTopic, withPhotos } from "@/lib/topic-photo";
import { netAssetsTile, participantsTile, PORTFOLIOS, portfolioTile, weekly } from "@/lib/pension";
import { difference, monthlyAverage, monthlyStep, monthsBefore, rowsByDate, yoy } from "@/lib/transforms";

type Role = "owner" | "viewer";
type Data = { series: Map<string, SeriesData>; role: Role; now: Date; today: string; frequency: boolean; leaveOut: boolean; policyRead: string | null; policyReadFailed: boolean; ownerOnly: Set<string> };
type Rows = ReturnType<typeof rowsByDate>;

const PLAIN_LINE = "text-sm text-muted-foreground";

const since = (from: { months: number } | { since: string }, today: string) => ("months" in from ? monthsBefore(today, from.months) : from.since);

/** The windows of the entry's one read of series, as lib/cached.ts cachedMany takes them. `owner`: the reader is the
 *  owner, as the database said — only then are a window's owner-only series asked for. */
export function windowsOf(entry: Country, today: string, owner = false): { ids: string[]; since: string }[] {
  return entry.reads.map((r) => ({ ids: owner && r.owner ? [...r.ids, ...r.owner] : r.ids, since: since(r, today) }));
}

/** The series of the entry that are the owner's alone to ask for. */
const ownerOnlyIds = (entry: Country) => new Set(entry.reads.flatMap((r) => r.owner ?? []));

/** The region of lib/news-regions.ts whose stored news the entry shows (its sources and its credit line); null for an
 *  entry with no news, or with one country's own. */
export function newsRegionOf(entry: Country) {
  const spec = entry.news;
  return spec && "region" in spec ? (REGIONS.find((r) => r.id === spec.region) ?? null) : null;
}

/** What was read for the entry's news block. */
export type StoredNews = { kind: "no-role" } | { kind: "readable"; items: FeedItem[] };

/** The headlines the block shows: of the last 30 days, the newest first, as many as the entry says. A region's carry
 *  their topic, and those of none — or of one the entry does not show — are left out; one country's were chosen when
 *  they were stored (lib/load-country-news.ts) and carry none. Each has its own picture or a photo for its topic, a
 *  country with a set of its own from that set (D-739); an advertisement is not shown. */
function headlinesOf(spec: NewsSpec | null, news: StoredNews | null, now: Date): CardItem[] {
  if (!spec || news?.kind !== "readable") return [];
  const from = newsFrom(now).getTime();
  const recent = withoutAdverts(withOwnPictures(news.items)).filter((it) => Date.parse(it.published_at) >= from);
  if ("country" in spec) return withPhotos(recent.map((it) => ({ ...it, label: "" })), (it) => photoTopic("", it.title)).slice(0, spec.shown);
  const ofTopic = recent.flatMap((it) => {
    const topic = categorize(it.title, spec.topics);
    return topic === NO_TOPIC.name || (spec.only && !spec.only.includes(topic)) ? [] : [{ ...it, label: topic }];
  });
  return withPhotos(ofTopic, (it) => photoTopic(it.label, it.title)).slice(0, spec.shown);
}

/** The one line of a block with no news, the same for every country (SPEC-0018 §3); `all`: where its link leads. */
function NoNews({ all }: { all: string | null }) {
  return (
    <p className={PLAIN_LINE}>
      No country news in the last 30 days
      {all ? (
        <>
          {" "}
          <Link href={all} className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-2">
            News
          </Link>
        </>
      ) : null}
    </p>
  );
}

/** One year's forecast: its value and "IMF forecast 2027". No change, no 1-year line and no stale mark, which are about
 *  what was measured. */
function forecastTile(spec: Extract<TileSpec, { kind: "forecast" }>, d: Data): Tile {
  const base = shown(spec.base, d) ? d.series.get(spec.base) : undefined;
  const year = String(Number(d.today.slice(0, 4)) + spec.ahead);
  const point = base?.points.find((p) => p.date.startsWith(year));
  const tile = { key: `${spec.base}-forecast-${spec.ahead}`, title: base?.row.short_title ?? spec.base, ticker: null, logo: {}, href: `/series/${spec.base}`, changes: [], spark: [], stale: false };
  if (!base || !point) return { ...tile, value: null, date: null, note: "No forecast has been loaded yet" };
  const { digits } = headlineOf(spec.base, base.row.units, base.row.unit_symbol);
  return { ...tile, value: formatValue(point.value, base.row.unit_symbol, digits), date: `IMF forecast ${year}`, note: null };
}

/** The tile, with its series' frequency after its period where the entry asks for it. */
function tileOf(spec: TileSpec, d: Data): Tile {
  const tile = plainTile(spec, d);
  // (a policy rate's date says what it is by itself: "in force from …", "read …")
  const frequency = d.frequency && "base" in spec && spec.kind !== "policy-rate" ? d.series.get(spec.base)?.row.frequency : undefined;
  return frequency && tile.date ? { ...tile, date: `${tile.date}, ${periodOf(frequency)}` } : tile;
}

/** A policy rate read from a central bank's own page (SPEC-0018 REQ-1820): the owner's alone — for anyone else it has
 *  no value whatever was read, and so no place on a page that leaves out what is missing; absent too while no accepted
 *  read is known. Its date and its "stale" mark follow the last accepted read (lib/economy/policy-rate.ts), never the
 *  registry's rule for the newest observation. */
function policyTile(spec: PolicyRateSpec, d: Data): Tile {
  const tile = buildTile({ base: spec.base, derive: "raw" }, d.series, d.role, d.now);
  const latest = d.series.get(spec.base)?.points.at(-1);
  // (a read of the runs that failed is not "never read": the stored rate then keeps its place, marked stale)
  if (d.role !== "owner" || tile.value === null || !latest || (!d.policyRead && !d.policyReadFailed)) {
    return { ...tile, value: null, date: null, changes: [], spark: [], stale: false, note: d.role === "owner" ? (tile.note ?? "No accepted read yet") : "This data is not available to viewers yet" };
  }
  return { ...tile, date: policyDate(spec.dated, latest.date, d.policyRead), stale: policyStale(d.policyRead, d.now) };
}

function plainTile(spec: TileSpec, d: Data): Tile {
  switch (spec.kind) {
    case "forecast":
      return forecastTile(spec, d);
    case "policy-rate":
      return policyTile(spec, d);
    case "series":
      return buildTile(spec, d.series, d.role, d.now);
    case "fund-net-assets":
      return netAssetsTile(d.series, d.role, d.now);
    case "fund-portfolio-return":
      return portfolioTile(PORTFOLIOS.find((p) => p.id === spec.portfolio) ?? PORTFOLIOS[0], d.series, d.role, d.now);
    case "fund-participants":
      return participantsTile(d.series, d.role, d.now);
  }
}

/** Whether anything of a series can be shown to this reader: it is stored, and its source is theirs to see. A series
 *  the entry asks for only for the owner is never a viewer's, whatever the rows say. */
function shown(id: string, d: Data): boolean {
  const s = d.series.get(id);
  return Boolean(s && s.points.length > 0 && (d.role === "owner" || (s.shareable && !d.ownerOnly.has(id))));
}

const linesOf = (chart: ChartSpec): LineSpec[] => (chart.kind === "lines" ? chart.lines : [chart.bars, chart.line]);

function drawn(line: LineSpec, d: Data): Point[] {
  const points = d.series.get(line.series)?.points ?? [];
  const t = line.transform;
  if (typeof t === "object") return monthlyStep(points, d.series.get(t.until)?.points.at(-1)?.date ?? d.today);
  switch (t) {
    case "raw":
      return points;
    case "yoy":
      return yoy(points);
    case "monthly-average":
      return monthlyAverage(points);
    case "difference":
      return difference(points);
    case "weekly":
      return weekly(points);
  }
}

/** How long a time the drawn periods cover, first and last included: yearly values as so many years, monthly ones as
 *  years from a year and a half on, as months below that. */
function spanOf(dates: string[]): string {
  if (dates.length === 0) return "no data";
  const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const month = (d: string) => 12 * Number(d.slice(0, 4)) + Number(d.slice(5, 7));
  const [first, last] = [dates[0], dates[dates.length - 1]];
  if (dates.every((d) => d.endsWith("-01-01"))) return count(Number(last.slice(0, 4)) - Number(first.slice(0, 4)) + 1, "year");
  const months = month(last) - month(first) + 1;
  return months < 18 ? count(months, "month") : count(Math.round(months / 12), "year");
}

function captionOf(parts: CaptionPart[], rows: Rows, d: Data): string {
  const points = (id: string) => d.series.get(id)?.points ?? [];
  return parts
    .map((part) => {
      if (typeof part === "string") return part;
      if ("title" in part) return d.series.get(part.title)?.row.short_title ?? part.title;
      if ("latest" in part) {
        const last = points(part.latest).at(-1);
        return last ? formatPeriod(last.date, d.series.get(part.latest)?.row.frequency ?? "") : "no data";
      }
      if ("plotted" in part) {
        // the newest point the chart draws (a change on a year needs the month a year earlier too), not the raw
        // series' newest month; the chart's rows are monthly
        for (let i = rows.length - 1; i >= 0; i--) {
          if (typeof rows[i][part.plotted] === "number") return formatPeriod(String(rows[i].date), "Monthly");
        }
        return "no data";
      }
      if ("lastDate" in part) {
        const last = points(part.lastDate).at(-1);
        return last ? formatDate(last.date) : "no data";
      }
      if ("firstDrawn" in part) {
        const first = rows.find((r) => typeof r[part.firstDrawn] === "number");
        return first ? formatDate(String(first.date)) : "no data";
      }
      if ("spanDrawn" in part) return spanOf(rows.filter((r) => typeof r[part.spanDrawn] === "number").map((r) => String(r.date)));
      const dates = part.newestDate.map((id) => points(id).at(-1)?.date).filter((x): x is string => Boolean(x));
      return dates.length ? formatDate(dates.sort().at(-1)!) : "no data";
    })
    .join("");
}

/** A chart's card: its title, the caption that says what is drawn and of which period, the chart. */
function ChartCard({ label, title, caption, fill, children }: { label: string; title: string; caption: string; fill: boolean; children: React.ReactNode }) {
  return (
    <section aria-label={label} data-slot="card" className={`${CARD} flex h-full flex-col gap-3`}>
      <div className="flex flex-col gap-1">
        <h2 className={`type-card-title ${keepCase(title)}`}>{title}</h2>
        <p data-slot="card-description" className="type-meta text-ink-3">
          {caption}
        </p>
      </div>
      {/* on a computer a chart of lines takes the height its row has (a taller card may stand beside it), so the card
          is not half empty: "No large empty areas" */}
      <div data-slot="card-content" className={fill ? "min-w-0 lg:flex lg:flex-1 lg:flex-col lg:[&>div]:flex-1 lg:[&_[data-slot=chart]]:h-auto lg:[&_[data-slot=chart]]:min-h-72 lg:[&_[data-slot=chart]]:flex-1" : "min-w-0"}>
        {children}
      </div>
    </section>
  );
}

function Chart({ chart, d }: { chart: ChartSpec; d: Data }) {
  const lines = linesOf(chart);
  const rows = rowsByDate(Object.fromEntries(lines.map((l) => [l.key, drawn(l, d)])), since(chart.from, d.today));
  const side = ({ key, name, unitSymbol, color, digits }: LineSpec & { unitSymbol: string }) => ({ key, name, unitSymbol, color, ...(digits === undefined ? {} : { digits }) });
  return (
    <ChartCard label={chart.label} title={chart.title} caption={captionOf(chart.caption, rows, d)} fill={chart.kind === "lines" && rows.length > 0}>
      {rows.length === 0 ? (
        <NoData />
      ) : chart.kind === "lines" ? (
        <LinesChart
          data={rows}
          xKey="date"
          xFormat="date"
          unitSymbol={chart.unitSymbol}
          testId={chart.testId}
          lines={chart.lines.map(({ key, name, color, dashed, step, digits }) => ({ key, name, color, dashed, step, digits }))}
        />
      ) : (
        <BarsLineChart data={rows} xKey="date" testId={chart.testId} bars={side(chart.bars)} line={side(chart.line)} />
      )}
    </ChartCard>
  );
}

/** A group's cards: its figures in one card, and each of its charts. `drawnAbove`: the keys of the figures the key line
 *  and the exchange-rate card show — "A figure appears once on a page". `main`: the chart of row 2, not drawn again. */
function cardsOf(group: GroupSpec, d: Data, drawnAbove: Set<string>, main: string) {
  const tiles = group.tiles.map((spec) => tileOf(spec, d)).filter((t) => !drawnAbove.has(t.key) && !(d.leaveOut && t.value === null));
  // the return of a fund's portfolio is the return of something one owns: green and red; every other figure is neutral
  const owned = new Set(group.tiles.filter((spec) => spec.kind === "fund-portfolio-return").map((spec) => tileOf(spec, d).key));
  const charts = group.charts
    .filter((chart) => chart.testId !== main && (!d.leaveOut || linesOf(chart).every((l) => shown(l.series, d))))
    .map((chart) => <Chart key={chart.testId} chart={chart} d={d} />);
  return { key: group.label, figures: tiles.length ? <FiguresCard label={group.label} title={group.title ?? group.label} tiles={tiles} owned={owned} /> : null, charts };
}

/** Figures in one card, one under another, parted by the card's line. `homes`: for a card that mixes groups, the
 *  group each figure comes from (the mark the key line's figures carry too). */
function FiguresCard({ label, title, tiles, homes, owned }: { label: string; title: string; tiles: Tile[]; homes?: string[]; owned?: Set<string> }) {
  return (
    <section aria-label={label} className={`${CARD} flex h-full flex-col gap-3`}>
      <h2 className={`type-card-title ${keepCase(title)}`}>{title}</h2>
      <div className={CARD_ROWS}>
        {tiles.map((t, i) =>
          homes ? (
            <div key={t.key} data-group={homes[i]}>
              <FigureRow tile={t} />
            </div>
          ) : (
            <FigureRow key={t.key} tile={t} tone={owned?.has(t.key) ? "owned" : "neutral"} />
          ),
        )}
      </div>
    </section>
  );
}

const ROW = `${CARD_GRID} lg:grid-cols-3`;
const WIDE = "min-w-0 lg:col-span-2";
const STACK = "flex min-w-0 flex-col gap-[var(--card-gap)]";

/** The page's data in rows of cards (the owner's order of 2026-12-26). Row 2: "the main chart two thirds, exchange
 *  rates in one card one third", with the figure cards of the groups that have no chart left under it; where the entry has no exchange-rate card, the figure cards of its groups stand in
 *  that third, one under another, and with none of those the next chart (SPEC-0018 §9a "No exchange rate"). "Then the
 *  rest of the data in the same cards": a group's figures one third beside its chart two thirds; charts left over
 *  stand two to a row, a last one alone takes the row; figure cards left over share a row. On a phone every row is one
 *  column, in this order. Nothing is left out: every card made is placed exactly once. */
function DataRows({ main, rates, groups }: { main: React.ReactNode; rates: React.ReactNode; groups: { key: string; figures: React.ReactNode; charts: React.ReactNode[] }[] }) {
  const rows: React.ReactNode[] = [];
  const charts: React.ReactNode[] = [];
  const figures: React.ReactNode[] = [];
  let side: React.ReactNode = rates;
  let rest = groups;
  if (main && side) {
    // under the exchange-rate card, in the same third: the figure cards of the groups that have no chart left to stand
    // beside — so a short card of rates does not leave most of its third empty ("No large empty areas"), and those
    // figures need no row of their own
    const under = groups.filter((g) => g.figures && g.charts.length === 0);
    if (under.length) {
      side = <div className={`${STACK} h-full`}>{[side, ...under.map((g) => g.figures)].map((c, i) => <div key={i} className="flex-1">{c}</div>)}</div>;
      rest = groups.map((g) => (under.includes(g) ? { ...g, figures: null } : g));
    }
  } else if (main && !side) {
    const cards = groups.flatMap((g) => (g.figures ? [g.figures] : []));
    if (cards.length) {
      side = cards.length > 1 ? <div className={STACK}>{cards.map((c, i) => <div key={i} className="flex-1">{c}</div>)}</div> : cards[0];
      rest = groups.map((g) => ({ ...g, figures: null }));
    } else {
      const next = groups.find((g) => g.charts.length);
      if (next) {
        side = next.charts[0];
        rest = groups.map((g) => (g === next ? { ...g, charts: g.charts.slice(1) } : g));
      }
    }
  }
  if (main) {
    rows.push(
      <div key="main" data-row="main" className={side ? ROW : CARD_GRID}>
        <div data-testid="main-chart" className={side ? WIDE : "min-w-0"}>{main}</div>
        {side ? <div data-testid="beside-main" className="min-w-0">{side}</div> : null}
      </div>,
    );
  } else if (side) figures.push(side);
  for (const g of rest) {
    if (g.figures && g.charts.length) {
      rows.push(
        <div key={g.key} data-row="group" className={ROW}>
          <div data-testid="group-figures" className="min-w-0">{g.figures}</div>
          <div data-testid="group-chart" className={WIDE}>{g.charts[0]}</div>
        </div>,
      );
      charts.push(...g.charts.slice(1));
    } else {
      if (g.figures) figures.push(g.figures);
      charts.push(...g.charts);
    }
  }
  for (let i = 0; i < charts.length; i += 2) {
    const pair = charts.slice(i, i + 2);
    rows.push(
      <div key={`charts-${i}`} data-row="charts" className={pair.length > 1 ? `${CARD_GRID} lg:grid-cols-2` : CARD_GRID}>
        {pair.map((c, j) => <div key={j} className="min-w-0">{c}</div>)}
      </div>,
    );
  }
  if (figures.length) {
    rows.push(
      <div key="figures" data-row="figures" className={`${CARD_GRID} ${figures.length > 2 ? "lg:grid-cols-3" : figures.length > 1 ? "lg:grid-cols-2" : ""}`}>
        {figures.map((c, j) => <div key={j} className="min-w-0">{c}</div>)}
      </div>,
    );
  }
  return <>{rows}</>;
}

/** The key line's columns on a computer: as many equal cards as it has figures (SPEC-0018 §9a "Three key figures");
 *  on a phone always two by two. */
const KEY_COLUMNS: Record<number, string> = { 1: "lg:grid-cols-1", 2: "lg:grid-cols-2", 3: "lg:grid-cols-3", 4: "lg:grid-cols-4" };

/** A country's blocks, from its entry and what was read for it. `news`: null when the entry shows no news. */
export default function CountryView({
  entry,
  series,
  role,
  news,
  analysis = null,
  policyRead = null,
  policyReadFailed = false,
  now,
}: {
  entry: Country;
  series: Map<string, SeriesData>;
  role: Role;
  news: StoredNews | null;
  /** what was read for "What is happening"; null for a page with no analysis */
  analysis?: CountryAnalysis | null;
  /** when the page of the entry's policy rate last gave an accepted read (an ISO time), asked for the owner alone;
   *  null when the entry has no such rate, the reader is not the owner, or none is known */
  policyRead?: string | null;
  /** the runs could not be read just now: the last accepted read is not known, which is not "never read" */
  policyReadFailed?: boolean;
  now: Date;
}) {
  const d: Data = { series, role, now, today: now.toISOString().slice(0, 10), frequency: entry.frequency === true, leaveOut: entry.leaveOut === true, policyRead: role === "owner" ? policyRead : null, policyReadFailed: role === "owner" && policyReadFailed, ownerOnly: ownerOnlyIds(entry) };
  const spec = entry.news;
  const region = newsRegionOf(entry);
  const headlines = headlinesOf(spec, news, now);
  // whose headlines they are: the region's own line, or the outlets shown here and no other
  const newsCredit = region ? region.credit : `News: ${[...new Set(headlines.map((it) => it.publisher))].sort().join(", ")}; each headline belongs to its publisher`;
  const credits = [...new Set(entry.credits.series.filter((id) => !d.leaveOut || shown(id, d)).map((id) => series.get(id)?.row.credit_line).filter(Boolean))].sort() as string[];

  // the key line: the first KEY_LINE candidates, each named with the group it belongs to in the data below
  const groups = [...entry.indicators, ...entry.more];
  const homeOf = (tile: Tile, fallback: string) => groups.find((g) => g.tiles.some((other) => tileOf(other, d).key === tile.key))?.label ?? fallback;
  const keyTiles = entry.keyFigures.tiles.slice(0, KEY_LINE).map((spec) => {
    const tile = tileOf(spec, d);
    return { tile, group: homeOf(tile, entry.keyFigures.label) };
  }).filter((k) => !d.leaveOut || k.tile.value !== null);
  // the exchange-rate card: each rate the page's data holds, with four decimals unless its entry says otherwise — it is
  // an exchange rate by standing here, not by a word in its unit
  const rateTiles = (entry.exchangeRates?.tiles ?? []).filter((spec) => series.has(spec.base)).map((spec) => tileOf({ ...spec, digits: spec.digits ?? RATE_DIGITS }, d)).filter((t) => !d.leaveOut || t.value !== null);
  const drawnAbove = new Set([...keyTiles.map((k) => k.tile.key), ...rateTiles.map((t) => t.key)]);
  const mainSpec = groups.flatMap((g) => g.charts).find((c) => c.testId === entry.mainChart);
  const main = mainSpec && (!d.leaveOut || linesOf(mainSpec).every((l) => shown(l.series, d))) ? <Chart chart={mainSpec} d={d} /> : null;
  const ratesLabel = entry.exchangeRates?.label ?? "";
  const rates = rateTiles.length ? <FiguresCard label={ratesLabel} title={ratesLabel} tiles={rateTiles} homes={rateTiles.map((t) => homeOf(t, ratesLabel))} /> : null;
  // the link of the empty news line: only for a reader whose menu has the News section (SPEC-0018 REQ-1818 — nobody
  // is sent to a section hidden from them), and to the first tab they see there
  const allNews = firstTab("/news", role);
  const sources = headlines.length ? [...credits, newsCredit] : credits;

  return (
    <>
      {/* "What is happening" (SPEC-0018 step D; PLAN-0014 T7) stays at the top of the page (the owner, 2026-12-25). The
          owner's alone until the viewer's rule is merged (PLAN-0014 §5 line 3): for anyone else nothing of it is drawn
          or sent, whatever was read. */}
      {analysis && role === "owner" ? <CountryAnalysisCard analysis={analysis} changed={analysis.text ? figuresChanged(analysis.text, series, analysis.others) : false} /> : null}

      {/* row 1: the key figures side by side, two by two on a phone */}
      <div data-block="key">
        <section aria-label={entry.keyFigures.label} className={`${CARD_GRID} grid-cols-2 ${KEY_COLUMNS[keyTiles.length] ?? "lg:grid-cols-4"}`}>
          {keyTiles.map((k) => (
            <div key={k.tile.key} data-group={k.group} className="min-w-0">
              <FigureCard tile={k.tile} first={entry.keyFigures.look === "figures"} />
            </div>
          ))}
        </section>
      </div>

      <div data-block="data" className={STACK}>
        <DataRows main={main} rates={rates} groups={groups.map((g) => cardsOf(g, d, drawnAbove, entry.mainChart))} />
      </div>

      <div className={`${CARD} flex flex-col gap-3 [&_[data-slot=card]]:rounded-none [&_[data-slot=card]]:border-0 [&_[data-slot=card]]:bg-transparent [&_li]:px-0`}>
        <h2 data-block="news" className="type-card-title">
          Important news
        </h2>
        {!spec ? (
          <NoNews all={allNews} />
        ) : "country" in spec ? (
          <section aria-label={spec.label}>{headlines.length ? <FeedCards items={headlines} now={now} label={spec.label} /> : <NoNews all={allNews} />}</section>
        ) : region ? (
          <section aria-label={spec.label} className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-0.5">
                <h2 className="type-body font-semibold">{spec.heading}</h2>
                {/* which topics the list shows, where the entry shows some only: the page's description said it once */}
                {spec.only ? (
                  <p data-testid="news-topics" className="type-meta text-ink-3">
                    {`${spec.only.join(" and ")} only`}
                  </p>
                ) : null}
              </div>
              <Link
                href={newsHref(region.id, null, "category")}
                className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-2 hover:underline"
              >
                {spec.all}
              </Link>
            </div>
            {/* its own link to all of its news stands above, so the empty line has none */}
            {headlines.length ? <FeedCards items={headlines} now={now} label={spec.heading} /> : <NoNews all={null} />}
          </section>
        ) : null}
      </div>

      {/* after the news and above the sources, so that the sources end the page (SPEC-0018 REQ-1801) */}
      <div className="type-meta flex flex-wrap items-baseline gap-x-2 text-ink-3">
        <h2 data-block="calendar" className="font-semibold text-ink-2">
          Calendar
        </h2>
        <p>No calendar yet</p>
      </div>

      {/* "sources go in one small line at the end of the page": every source's credit line, each once */}
      <footer className="type-meta flex flex-col gap-2 text-ink-3 sm:flex-row sm:items-start sm:justify-between">
        {/* each credit line is a sentence of its own, as before; they run on in one line */}
        <div data-testid="sources" className="max-w-3xl [&>p]:mr-1.5 [&>p]:inline">
          {sources.map((c) => (
            <p key={c}>{c}.</p>
          ))}
          <BandCredit slug={entry.slug} />
          <PhotoCredits photos={headlines.flatMap((it) => it.photo ?? [])} />
          {entry.credits.fred ? (
            <>
              <p>{FRED_API_NOTICE}</p>
              <p>
                {TERMS_ACCEPTANCE}{" "}
                <a href={FRED_TERMS_URL} className="inline-flex min-h-11 items-center text-primary underline underline-offset-2 sm:min-h-0" rel="noopener noreferrer">
                  FRED Terms of Use
                </a>
                .
              </p>
            </>
          ) : null}
        </div>
        <AccountLinks />
      </footer>
    </>
  );
}

/** Grey placeholders of about the page's shape, from the entry, until its data arrives (SPEC-0016 REQ-1606): the key
 *  line, each group's other figures and its charts, the news — in the page's order. */
export function CountrySkeleton({ entry }: { entry: Country }) {
  const above = [...entry.keyFigures.tiles.slice(0, KEY_LINE), ...(entry.exchangeRates?.tiles ?? [])].map((t) => JSON.stringify(t));
  // the placeholders are sent before the reader's role is known: nothing of what is the owner's alone has a shape or
  // a name among them
  const ownerOnly = ownerOnlyIds(entry);
  const open = (t: TileSpec) => !("base" in t && ownerOnly.has(t.base));
  return (
    <>
      <TilesSkeleton count={entry.keyFigures.tiles.slice(0, KEY_LINE).filter(open).length} label={entry.keyFigures.label} />
      {[...entry.indicators, ...entry.more].map((g) => {
        const rest = g.tiles.filter((t) => open(t) && !above.includes(JSON.stringify(t))).length;
        const charts = g.charts.filter((c) => linesOf(c).every((l) => !ownerOnly.has(l.series)));
        if (!rest && !charts.length) return null;
        return (
          <div key={g.label} className={STACK}>
            {rest ? <TilesSkeleton count={rest} label={g.label} /> : null}
            {charts.map((c) => (
              <CardSkeleton key={c.testId} label={c.label} />
            ))}
          </div>
        );
      })}
      <RowsSkeleton rows={entry.news ? entry.news.shown : 1} label="news" />
    </>
  );
}
