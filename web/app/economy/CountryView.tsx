// The country template (SPEC-0017 REQ-1703): one page shape for every country of lib/economy/countries.ts, drawn from
// the country's entry alone. The blocks come in one order (SPEC-0018 REQ-1801): the key figures in one line, "Important
// news", then a closed "More data" that holds every other block — the entry's groups with their charts, More for this
// country (left out when the entry has none) and the calendar line — and below it, always visible, the sources. A
// block with nothing stored says so in one plain line (REQ-1705). This file knows tile kinds, line transforms and
// caption parts, which are code; it names no country — a country is data.
import Link from "next/link";
import FeedCards from "@/app/components/FeedCards";
import KeyFigures from "@/app/components/KeyFigures";
import { BarsLineChart, LinesChart } from "@/app/components/lazy-charts";
import { ChartCard, NoData, SourcesFooter, TileGrid } from "@/app/components/Page";
import { CardSkeleton, RowsSkeleton, TilesSkeleton } from "@/app/components/Skeleton";
import TileCard from "@/app/components/TileCard";
import { KEY_LINE, type CaptionPart, type ChartSpec, type Country, type GroupSpec, type LineSpec, type TileSpec } from "@/lib/economy/countries";
import { formatDate, formatPeriod } from "@/lib/format";
import type { LoadedFeed } from "@/lib/load-feed";
import type { SeriesData } from "@/lib/load-many";
import { firstTab } from "@/lib/menu-list";
import { categorize, OTHER } from "@/lib/news-category";
import { newsHref, REGIONS } from "@/lib/news-regions";
import type { Point } from "@/lib/observations";
import { buildTile, type Tile } from "@/lib/overview";
import { netAssetsTile, participantsTile, PORTFOLIOS, portfolioTile, weekly } from "@/lib/pension";
import { difference, monthlyAverage, monthlyStep, monthsBefore, rowsByDate, yoy } from "@/lib/transforms";

type Role = "owner" | "viewer";
type Data = { series: Map<string, SeriesData>; role: Role; now: Date; today: string };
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

/** The region of lib/news-regions.ts whose stored news the entry shows (its sources and its credit line). */
export function newsRegionOf(entry: Country) {
  return entry.news ? (REGIONS.find((r) => r.id === entry.news?.region) ?? null) : null;
}

function tileOf(spec: TileSpec, d: Data): Tile {
  switch (spec.kind) {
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
      const dates = part.newestDate.map((id) => points(id).at(-1)?.date).filter((x): x is string => Boolean(x));
      return dates.length ? formatDate(dates.sort().at(-1)!) : "no data";
    })
    .join("");
}

function Chart({ chart, d }: { chart: ChartSpec; d: Data }) {
  const lines = chart.kind === "lines" ? chart.lines : [chart.bars, chart.line];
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

/** A group under "More data". `drawnAbove`: the keys of the figures the key line shows — they are not drawn again. */
function Group({ group, d, drawnAbove }: { group: GroupSpec; d: Data; drawnAbove: Set<string> }) {
  const tiles = group.tiles.map((spec) => tileOf(spec, d)).filter((t) => !drawnAbove.has(t.key));
  const charts = group.charts.map((chart) => <Chart key={chart.testId} chart={chart} d={d} />);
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
  news: LoadedFeed | null;
  now: Date;
}) {
  const d: Data = { series, role, now, today: now.toISOString().slice(0, 10) };
  const spec = entry.news;
  const region = newsRegionOf(entry);
  const headlines =
    spec && news?.kind === "readable"
      ? news.items.map((it) => ({ ...it, label: categorize(it.title, spec.topics) })).filter((it) => it.label !== OTHER.name).slice(0, spec.shown)
      : [];
  const credits = [...new Set(entry.credits.series.map((id) => series.get(id)?.row.credit_line).filter(Boolean))].sort() as string[];

  // the key line: the first KEY_LINE candidates, each named with the group it belongs to under "More data"
  const groups = [...entry.indicators, ...entry.more];
  const keyTiles = entry.keyFigures.tiles.slice(0, KEY_LINE).map((spec) => {
    const tile = tileOf(spec, d);
    const home = groups.find((g) => g.tiles.some((other) => tileOf(other, d).key === tile.key));
    return { tile, group: home?.label ?? entry.keyFigures.label };
  });
  const drawnAbove = new Set(keyTiles.map((k) => k.tile.key));
  // the link of the empty news line: only for a reader whose menu has the News section (SPEC-0018 REQ-1818 — nobody
  // is sent to a section hidden from them), and to the first tab they see there
  const allNews = firstTab("/news", role);

  return (
    <>
      {/* the place of "What is happening" (SPEC-0018 REQ-1801, from step D): nothing is shown here yet */}

      <div data-block="key">
        {entry.keyFigures.look === "figures" ? (
          <KeyFigures label={entry.keyFigures.label} tiles={keyTiles.map((k) => k.tile)} />
        ) : (
          <section aria-label={entry.keyFigures.label} className={KEY_COLUMNS}>
            {keyTiles.map((k) => (
              <div key={k.tile.key} data-group={k.group} className="flex min-w-0 flex-col gap-1.5">
                {/* the figure's source, by name, for the reader: in "More data" its group's heading says it */}
                <p data-testid="tile-source" className="text-xs text-ink-3">
                  {k.group}
                </p>
                <TileCard tile={k.tile} roomy />
              </div>
            ))}
          </section>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <h2 data-block="news" className={BLOCK_HEADING}>
          Important news
        </h2>
        {spec && region ? (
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
            {headlines.length ? (
              <FeedCards items={headlines} now={now} label={spec.heading} pictures={false} />
            ) : (
              <NoData>{role === "viewer" ? spec.empty.viewer : spec.empty.owner}</NoData>
            )}
          </section>
        ) : (
          <p className={PLAIN_LINE}>
            No country news in the last 30 days
            {allNews ? (
              <>
                {" "}
                <Link href={allNews} className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-2">
                  News
                </Link>
              </>
            ) : null}
          </p>
        )}
      </div>

      {/* every other block of the page: closed when the page opens, its content already in the page (REQ-1801) */}
      <details data-block="more-data">
        {/* the browser's own disclosure: its mark, the keyboard and no script; 44 px high for a finger */}
        <summary className={`${BLOCK_HEADING} min-h-11 cursor-pointer py-2`}>More data</summary>
        <div className="flex flex-col gap-8 pt-6">
          {entry.indicators.map((g) => (
            <Group key={g.label} group={g} d={d} drawnAbove={drawnAbove} />
          ))}

          {entry.more.length ? (
            <>
              <h2 data-block="more" className={BLOCK_HEADING}>
                More for this country
              </h2>
              {entry.more.map((g) => (
                <Group key={g.label} group={g} d={d} drawnAbove={drawnAbove} />
              ))}
            </>
          ) : null}

          <div className="flex flex-col gap-3">
            <h2 data-block="calendar" className={BLOCK_HEADING}>
              Calendar
            </h2>
            <p className={PLAIN_LINE}>No calendar yet</p>
          </div>
        </div>
      </details>

      <SourcesFooter credits={headlines.length && region ? [...credits, region.credit] : credits} fred={entry.credits.fred} />
    </>
  );
}

/** Grey placeholders of about the page's shape, from the entry, until its data arrives (SPEC-0016 REQ-1606): the key
 *  line, the news and the one closed line of "More data" — the page's new order (SPEC-0018 REQ-1801). */
export function CountrySkeleton({ entry }: { entry: Country }) {
  return (
    <>
      <TilesSkeleton count={Math.min(KEY_LINE, entry.keyFigures.tiles.length)} label={entry.keyFigures.label} />
      <RowsSkeleton rows={entry.news ? entry.news.shown : 1} label="news" />
      <CardSkeleton label="more data" className="h-11" />
    </>
  );
}
