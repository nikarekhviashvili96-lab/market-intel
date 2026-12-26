// The country template (SPEC-0017 REQ-1703): one page shape for every country of lib/economy/countries.ts, drawn from
// the country's entry alone. The blocks come in one order, the owner's of 2026-12-25 (it replaces the order of SPEC-0018
// REQ-1801): the place of "What is happening", the key figures in one line, all the data — every group of figures and
// every chart, open on the page — the news, the sources, and last the calendar line. The order is written here and only
// here: an entry can neither move a block nor fold one. A block with nothing stored says so in one plain line
// (REQ-1705). This file knows tile kinds, line transforms and caption parts, which are code; it names no country — a
// country is data.
import Link from "next/link";
import FeedCards, { type CardItem } from "@/app/components/FeedCards";
import KeyFigures from "@/app/components/KeyFigures";
import { BarsLineChart, LinesChart } from "@/app/components/lazy-charts";
import { ChartCard, NoData, SourcesFooter, TileGrid } from "@/app/components/Page";
import { CardSkeleton, RowsSkeleton, TilesSkeleton } from "@/app/components/Skeleton";
import TileCard from "@/app/components/TileCard";
import { KEY_LINE, type CaptionPart, type ChartSpec, type Country, type GroupSpec, type LineSpec, type NewsSpec, type TileSpec } from "@/lib/economy/countries";
import { formatDate, formatPeriod, formatValue, periodOf } from "@/lib/format";
import { headlineOf } from "@/lib/headline";
import { newsFrom } from "@/lib/load-country-news";
import type { FeedItem } from "@/lib/load-feed";
import type { SeriesData } from "@/lib/load-many";
import { firstTab } from "@/lib/menu-list";
import { categorize, OTHER } from "@/lib/news-category";
import { newsHref, REGIONS } from "@/lib/news-regions";
import type { Point } from "@/lib/observations";
import { buildTile, type Tile } from "@/lib/overview";
import { netAssetsTile, participantsTile, PORTFOLIOS, portfolioTile, weekly } from "@/lib/pension";
import { difference, monthlyAverage, monthlyStep, monthsBefore, rowsByDate, yoy } from "@/lib/transforms";

type Role = "owner" | "viewer";
type Data = { series: Map<string, SeriesData>; role: Role; now: Date; today: string; frequency: boolean; leaveOut: boolean };
type Rows = ReturnType<typeof rowsByDate>;

const BLOCK_HEADING = "font-serif text-2xl leading-tight font-semibold";
const PLAIN_LINE = "text-sm text-muted-foreground";
const GROUP_GAP = { tiles: "gap-4", figures: "gap-8" } as const;
/** The key line of full tiles: two rows of two on a phone, one row of four from 1024 px (SPEC-0018 REQ-1801). The
 *  tiles of a row are as tall as the tallest of them (the grid stretches them; TileCard `roomy`). */
const KEY_COLUMNS = "grid grid-cols-2 gap-3 lg:grid-cols-4";

const since = (from: { months: number } | { since: string }, today: string) => ("months" in from ? monthsBefore(today, from.months) : from.since);

/** The windows of the entry's one read of series, as lib/cached.ts cachedMany takes them. */
export function windowsOf(entry: Country, today: string): { ids: string[]; since: string }[] {
  return entry.reads.map((r) => ({ ids: r.ids, since: since(r, today) }));
}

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
 *  they were stored (lib/load-country-news.ts) and carry none. */
function headlinesOf(spec: NewsSpec | null, news: StoredNews | null, now: Date): CardItem[] {
  if (!spec || news?.kind !== "readable") return [];
  const from = newsFrom(now).getTime();
  const recent = news.items.filter((it) => Date.parse(it.published_at) >= from);
  if ("country" in spec) return recent.map((it) => ({ ...it, label: "" })).slice(0, spec.shown);
  return recent
    .flatMap((it) => {
      const topic = categorize(it.title, spec.topics);
      return topic === OTHER.name || (spec.only && !spec.only.includes(topic)) ? [] : [{ ...it, label: topic }];
    })
    .slice(0, spec.shown);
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
  const frequency = d.frequency && "base" in spec ? d.series.get(spec.base)?.row.frequency : undefined;
  return frequency && tile.date ? { ...tile, date: `${tile.date}, ${periodOf(frequency)}` } : tile;
}

function plainTile(spec: TileSpec, d: Data): Tile {
  switch (spec.kind) {
    case "forecast":
      return forecastTile(spec, d);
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

/** Whether anything of a series can be shown to this reader: it is stored, and its source is theirs to see. */
function shown(id: string, d: Data): boolean {
  const s = d.series.get(id);
  return Boolean(s && s.points.length > 0 && (d.role === "owner" || s.shareable));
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

function Chart({ chart, d }: { chart: ChartSpec; d: Data }) {
  const lines = linesOf(chart);
  const rows = rowsByDate(Object.fromEntries(lines.map((l) => [l.key, drawn(l, d)])), since(chart.from, d.today));
  const side = ({ key, name, unitSymbol, color, digits }: LineSpec & { unitSymbol: string }) => ({ key, name, unitSymbol, color, ...(digits === undefined ? {} : { digits }) });
  return (
    <ChartCard label={chart.label} title={chart.title} caption={captionOf(chart.caption, rows, d)}>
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

/** A group of the data block. `drawnAbove`: the keys of the figures the key line shows — they are not drawn again. */
function Group({ group, d, drawnAbove }: { group: GroupSpec; d: Data; drawnAbove: Set<string> }) {
  const tiles = group.tiles.map((spec) => tileOf(spec, d)).filter((t) => !drawnAbove.has(t.key) && !(d.leaveOut && t.value === null));
  const charts = group.charts.filter((chart) => !d.leaveOut || linesOf(chart).every((l) => shown(l.series, d))).map((chart) => <Chart key={chart.testId} chart={chart} d={d} />);
  if (tiles.length === 0 && charts.length === 0) return null;
  return (
    <div className={`flex flex-col ${GROUP_GAP[group.look]}`}>
      {tiles.length === 0 ? null : group.look === "figures" ? (
        <KeyFigures label={group.label} tiles={tiles} />
      ) : (
        <TileGrid label={group.label} title={group.title}>
          {tiles.map((t) => (
            <TileCard key={t.key} tile={t} />
          ))}
        </TileGrid>
      )}
      {charts.length > 1 ? <div className="grid gap-6 lg:grid-cols-2">{charts}</div> : charts}
    </div>
  );
}

/** A country's blocks, from its entry and what was read for it. `news`: null when the entry shows no news. */
export default function CountryView({
  entry,
  series,
  role,
  news,
  now,
}: {
  entry: Country;
  series: Map<string, SeriesData>;
  role: Role;
  news: StoredNews | null;
  now: Date;
}) {
  const d: Data = { series, role, now, today: now.toISOString().slice(0, 10), frequency: entry.frequency === true, leaveOut: entry.leaveOut === true };
  const spec = entry.news;
  const region = newsRegionOf(entry);
  const headlines = headlinesOf(spec, news, now);
  // whose headlines they are: the region's own line, or the outlets shown here and no other
  const newsCredit = region ? region.credit : `News: ${[...new Set(headlines.map((it) => it.publisher))].sort().join(", ")}; each headline belongs to its publisher`;
  const credits = [...new Set(entry.credits.series.filter((id) => !d.leaveOut || shown(id, d)).map((id) => series.get(id)?.row.credit_line).filter(Boolean))].sort() as string[];

  // the key line: the first KEY_LINE candidates, each named with the group it belongs to in the data below
  const groups = [...entry.indicators, ...entry.more];
  const keyTiles = entry.keyFigures.tiles.slice(0, KEY_LINE).map((spec) => {
    const tile = tileOf(spec, d);
    const home = groups.find((g) => g.tiles.some((other) => tileOf(other, d).key === tile.key));
    return { tile, group: home?.label ?? entry.keyFigures.label };
  }).filter((k) => !d.leaveOut || k.tile.value !== null);
  const drawnAbove = new Set(keyTiles.map((k) => k.tile.key));
  // the link of the empty news line: only for a reader whose menu has the News section (SPEC-0018 REQ-1818 — nobody
  // is sent to a section hidden from them), and to the first tab they see there
  const allNews = firstTab("/news", role);

  return (
    <>
      {/* the place of "What is happening" (SPEC-0018 step D): the top of the page; nothing is shown here yet */}

      <div data-block="key">
        {entry.keyFigures.look === "figures" ? (
          <KeyFigures label={entry.keyFigures.label} tiles={keyTiles.map((k) => k.tile)} />
        ) : (
          <section aria-label={entry.keyFigures.label} className={KEY_COLUMNS}>
            {keyTiles.map((k) => (
              <div key={k.tile.key} data-group={k.group} className="flex min-w-0 flex-col gap-1.5">
                {/* the figure's source, by name, for the reader: in the data below its group's heading says it */}
                <p data-testid="tile-source" className="text-xs text-ink-3">
                  {k.group}
                </p>
                <TileCard tile={k.tile} roomy />
              </div>
            ))}
          </section>
        )}
      </div>

      <div data-block="data" className="flex flex-col gap-8">
        {groups.map((g) => (
          <Group key={g.label} group={g} d={d} drawnAbove={drawnAbove} />
        ))}
      </div>

      <div className="flex flex-col gap-3">
        <h2 data-block="news" className={BLOCK_HEADING}>
          Important news
        </h2>
        {!spec ? (
          <NoNews all={allNews} />
        ) : "country" in spec ? (
          <section aria-label={spec.label}>{headlines.length ? <FeedCards items={headlines} now={now} label={spec.label} pictures={false} /> : <NoNews all={allNews} />}</section>
        ) : region ? (
          <section aria-label={spec.label} className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="section-title">{spec.heading}</h2>
              <Link
                href={newsHref(region.id, null, "category")}
                className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-2 hover:underline"
              >
                {spec.all}
              </Link>
            </div>
            {/* its own link to all of its news stands above, so the empty line has none */}
            {headlines.length ? <FeedCards items={headlines} now={now} label={spec.heading} pictures={false} /> : <NoNews all={null} />}
          </section>
        ) : null}
      </div>

      <SourcesFooter credits={headlines.length ? [...credits, newsCredit] : credits} fred={entry.credits.fred} />

      {/* the very end of the page, below the sources (the owner, 2026-12-25) */}
      <div className="flex flex-col gap-3">
        <h2 data-block="calendar" className={BLOCK_HEADING}>
          Calendar
        </h2>
        <p className={PLAIN_LINE}>No calendar yet</p>
      </div>
    </>
  );
}

/** Grey placeholders of about the page's shape, from the entry, until its data arrives (SPEC-0016 REQ-1606): the key
 *  line, each group's other figures and its charts, the news — in the page's order. */
export function CountrySkeleton({ entry }: { entry: Country }) {
  const above = entry.keyFigures.tiles.slice(0, KEY_LINE).map((t) => JSON.stringify(t));
  return (
    <>
      <TilesSkeleton count={above.length} label={entry.keyFigures.label} />
      {[...entry.indicators, ...entry.more].map((g) => {
        const rest = g.tiles.filter((t) => !above.includes(JSON.stringify(t))).length;
        return (
          <div key={g.label} className="flex flex-col gap-4">
            {rest ? <TilesSkeleton count={rest} label={g.label} /> : null}
            {g.charts.map((c) => (
              <CardSkeleton key={c.testId} label={c.label} />
            ))}
          </div>
        );
      })}
      <RowsSkeleton rows={entry.news ? entry.news.shown : 1} label="news" />
    </>
  );
}
