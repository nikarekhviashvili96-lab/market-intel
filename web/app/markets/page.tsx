// Overview, /markets (SPEC-0002 REQ-105; was /): the Treasury yield curve today, about a month and a year ago, and a tile per series
// or derived figure, grouped. Read per request as the logged-in user through row-level security; labels from the
// registry. Layout (D-039, owner 2026-12-08): the Markets cards on top; below them the curve on the left and the latest
// eight headlines on the right; then Rates and Economy on one grid. Every tile has the same height.
import { Suspense } from "react";
import DigestCard from "@/app/components/DigestCard";
import { LinesChart } from "@/app/components/lazy-charts";
import Link from "next/link";
import { ChartCard, NoAccessBody, NoData, PageHeader, SourcesFooter, TILE_COLUMNS, TileGrid } from "@/app/components/Page";
import { CardSkeleton, TilesSkeleton } from "@/app/components/Skeleton";
import TileCard from "@/app/components/TileCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate, timeAgo } from "@/lib/format";
import { cachedDigests as loadDigests, cachedFeed as loadFeed, cachedLastSuccess as loadLastSuccess, cachedMany as loadMany } from "@/lib/cached";
import Updated from "@/app/components/Updated";
import { NEWS_SOURCES, type FeedItem } from "@/lib/load-feed";
import type { SeriesData } from "@/lib/load-many";
import { seesTab } from "@/lib/menu-list";
import { buildTile, DAILY_IDS, DAILY_WINDOW_DAYS, daysBefore, GEORGIA_KEY_TILES, georgiaKeyWindows, SLOW_IDS, TENORS, tileGroups, US_KEY_TILES } from "@/lib/overview";
import { createClient } from "@/lib/supabase/server";
import { curveDates as curveDatesOf, monthsBefore } from "@/lib/transforms";
import KeyFigures from "@/app/components/KeyFigures";
import OverviewBlock from "@/app/components/OverviewBlock";

export default function Overview() {
  return (
    <main className="flex flex-col gap-8">
      {/* the frame first (SPEC-0016 REQ-1606): the title is in the first bytes, the data blocks stream in */}
      <PageHeader section="overview" title="Overview" description="US rates and markets at a glance, with the latest inflation and labour figures." />
      <Suspense
        fallback={
          <>
            <TilesSkeleton count={6} label="markets" />
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
              <div className="min-w-0 lg:col-span-3">
                <CardSkeleton label="yield curve" />
              </div>
              <div className="min-w-0 lg:col-span-2">
                <CardSkeleton label="headlines" />
              </div>
            </div>
            <TilesSkeleton count={8} label="rates and economy" />
          </>
        }
      >
        <OverviewPage />
      </Suspense>
    </main>
  );
}

async function OverviewPage() {
  const supabase = await createClient(); // request time first (connection()), then the clock
  const now = new Date();
  const [loaded, feed, digests, pricesAt] = await Promise.all([
    loadMany(supabase, [
      { ids: DAILY_IDS, since: daysBefore(now, DAILY_WINDOW_DAYS) },
      // a YoY tile's 1Y change needs the YoY of a year earlier, which needs the index a year before that: 3 years + slack
      { ids: SLOW_IDS, since: daysBefore(now, 1200) },
      // the Georgia block's four figures, read in the same call with the windows the Georgia page uses (REQ-1632)
      ...georgiaKeyWindows(now.toISOString().slice(0, 10), monthsBefore),
    ]),
    // the headlines are a side panel: if they cannot be read, the Overview still shows, with the panel's empty note
    loadFeed(supabase, "news", NEWS_SOURCES, 8).catch(() => null),
    // SPEC-0008: the newest good digest on top (owner only; nothing for anyone else, nor when it cannot be read)
    loadDigests(supabase, 1).catch(() => []),
    // SPEC-0013 REQ-1323: the prices-and-macro run (prices from Yahoo, rates and figures from FRED)
    loadLastSuccess(supabase, ["yahoo", "fred"]).catch(() => null),
  ]);
  if (loaded.kind === "no-role") return <NoAccessBody />;
  // an ETF tile without data is left out, not shown empty (owner, 2026-11-29) — lib/overview.ts tileGroups
  const groups = tileGroups(loaded.series, loaded.role, now);
  const [top, ...rest] = groups;
  const credits = [...new Set([...loaded.series.values()].map((s) => s.row.credit_line))].sort();
  const headlines = feed?.kind === "readable" ? feed.items : [];
  return (
    <>
      <div className="-mt-6">
        <Updated at={pricesAt} what="Prices updated" />
      </div>
      {digests[0] ? <DigestCard digest={digests[0]} title="Today's digest" archiveLink owner={loaded.role === "owner"} /> : null}
      {top ? (
        <TileGrid label={top.title === "Markets" ? "Latest figures" : top.title} title={top.title}>
          {top.tiles.map((t) => (
            <TileCard key={t.key} tile={t} />
          ))}
        </TileGrid>
      ) : null}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <div className="min-w-0 lg:col-span-3">
          <Curve series={loaded.series} />
        </div>
        <div className="min-w-0 lg:col-span-2">
          <Headlines items={headlines} now={now} all={seesTab(ALL_NEWS, loaded.role) ? ALL_NEWS : null} />
        </div>
      </div>
      <OverviewBlock id="us" title="US Economy" href="/economy/united-states">
        <KeyFigures label="US Economy key figures" tiles={US_KEY_TILES.map((def) => buildTile(def, loaded.series, loaded.role, now))} />
      </OverviewBlock>
      <OverviewBlock id="georgia" title="Georgia" href="/economy/georgia">
        <KeyFigures label="Georgia key figures" tiles={GEORGIA_KEY_TILES.map((def) => buildTile(def, loaded.series, loaded.role, now))} />
      </OverviewBlock>
      {rest.length ? (
        <div className={TILE_COLUMNS}>
          {rest.map((g) => (
            <section key={g.title} aria-label={g.title} className="contents">
              <h2 className="section-title col-span-full">
                {g.title}
              </h2>
              {g.tiles.map((t) => (
                <TileCard key={t.key} tile={t} />
              ))}
            </section>
          ))}
        </div>
      ) : null}
      <SourcesFooter
        credits={headlines.length ? [...credits, "Headlines: Finnhub (finnhub.io); each headline belongs to its publisher"] : credits}
        fred
      />
    </>
  );
}

const ALL_NEWS = "/news/global";

/** The latest eight headlines beside the curve (D-039), each opening on the publisher's site. `all`: the link to the News
 *  page, for a reader whose menu has it (SPEC-0018 REQ-1818: nothing of a hidden entry is in a viewer's page). */
function Headlines({ items, now, all }: { items: FeedItem[]; now: Date; all: string | null }) {
  return (
    <section aria-label="Latest headlines" className="h-full">
      <Card className="h-full gap-3">
        <CardHeader className="flex flex-row items-baseline justify-between gap-2">
          <CardTitle>
            <h2 className="section-title">Latest headlines</h2>
          </CardTitle>
          {all ? (
            <Link href={all} className="inline-flex min-h-11 items-center text-xs text-primary underline-offset-2 hover:underline">
              All news
            </Link>
          ) : null}
        </CardHeader>
        <CardContent>
          {items.length ? (
            <ul className="flex flex-col divide-y">
              {items.map((it) => (
                <li key={it.link} className="flex flex-col gap-0.5 py-2 first:pt-0 last:pb-0 lg:py-1.5">
                  <a
                    href={it.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={it.title}
                    className="line-clamp-2 text-sm leading-snug font-medium lg:line-clamp-1 decoration-primary/60 underline-offset-2 hover:underline"
                  >
                    {it.title}
                  </a>
                  <span className="text-xs text-muted-foreground">
                    {it.publisher} · <time dateTime={it.published_at}>{timeAgo(it.published_at, now)}</time>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <NoData>No headlines have been loaded yet.</NoData>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

function Curve({ series }: { series: Map<string, SeriesData> }) {
  const tenors = TENORS.map(([id, label]) => ({ label, points: series.get(id)?.points ?? [] }));
  const dates = curveDatesOf(tenors.map((t) => t.points));
  const at = (points: { date: string; value: number }[], date: string | null) =>
    date === null ? null : (points.find((p) => p.date === date)?.value ?? null);
  const data = dates
    ? tenors.map((t) => ({
        tenor: t.label,
        latest: at(t.points, dates.latest),
        monthAgo: at(t.points, dates.monthAgo),
        yearAgo: at(t.points, dates.yearAgo),
      }))
    : [];
  const lines = dates
    ? [
        // legend in this order: latest → about a month ago → about a year ago
        { key: "latest", name: `Latest (${formatDate(dates.latest)})`, color: "var(--ink)" },
        ...(dates.monthAgo
          ? [{ key: "monthAgo", name: `1M ago (${formatDate(dates.monthAgo)})`, color: "var(--line-2)" }]
          : []),
        ...(dates.yearAgo
          ? [{ key: "yearAgo", name: `1Y ago (${formatDate(dates.yearAgo)})`, color: "var(--ink-3)", dashed: true }]
          : []),
      ]
    : [];
  return (
    <ChartCard
      label="US Treasury yield curve"
      title="US Treasury yield curve"
      caption="Constant-maturity yields from 1 month to 30 years, %: the latest day against about a month and a year earlier."
    >
      {dates ? (
        <LinesChart data={data} xKey="tenor" lines={lines} unitSymbol="%" testId="yield-curve" />
      ) : (
        <NoData>The yield curve has no data for every tenor yet.</NoData>
      )}
    </ChartCard>
  );
}
