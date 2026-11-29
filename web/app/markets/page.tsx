// Overview, /markets (SPEC-0002 REQ-105; was /): the Treasury yield curve today, about a month and a year ago, and a tile per series
// or derived figure, grouped. Read per request as the logged-in user through row-level security; labels from the
// registry.
import { Suspense } from "react";
import LinesChart from "@/app/components/LinesChart";
import { ChartCard, NoAccess, NoData, PageHeader, SourcesFooter, TileGrid } from "@/app/components/Page";
import TileCard from "@/app/components/TileCard";
import { formatDate } from "@/lib/format";
import { loadMany, type SeriesData } from "@/lib/load-many";
import { buildTile, DAILY_IDS, SLOW_IDS, TENORS, TILE_GROUPS } from "@/lib/overview";
import { createClient } from "@/lib/supabase/server";
import { curveDates as curveDatesOf } from "@/lib/transforms";

export default function Overview() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <OverviewPage />
    </Suspense>
  );
}

function daysBefore(now: Date, days: number): string {
  return new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10);
}

async function OverviewPage() {
  const supabase = await createClient(); // request time first (connection()), then the clock
  const now = new Date();
  const loaded = await loadMany(supabase, [
    { ids: DAILY_IDS, since: daysBefore(now, 400) },
    // a YoY tile's 1Y change needs the YoY of a year earlier, which needs the index a year before that: 3 years + slack
    { ids: SLOW_IDS, since: daysBefore(now, 1200) },
  ]);
  if (loaded.kind === "no-role") return <NoAccess />;
  // an ETF tile without data is left out, not shown empty (owner, 2026-11-29)
  const groups = TILE_GROUPS.map((g) => ({
    title: g.title,
    tiles: g.tiles
      .map((def) => ({ def, tile: buildTile(def, loaded.series, loaded.role, now) }))
      .filter(({ def, tile }) => def.derive !== "price" || tile.value !== null)
      .map(({ tile }) => tile),
  })).filter((g) => g.tiles.length > 0);
  const credits = [...new Set([...loaded.series.values()].map((s) => s.row.credit_line))].sort();
  return (
    <main className="flex flex-col gap-8">
      <PageHeader title="Overview" description="US rates and markets at a glance, with the latest inflation and labour figures." />
      <Curve series={loaded.series} />
      {groups.map((g) => (
        <TileGrid key={g.title} label={g.title === "Markets" ? "Latest figures" : g.title} title={g.title}>
          {g.tiles.map((t) => (
            <TileCard key={t.key} tile={t} />
          ))}
        </TileGrid>
      ))}
      <SourcesFooter credits={credits} fred />
    </main>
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
        { key: "latest", name: `Latest (${formatDate(dates.latest)})`, color: "var(--chart-1)" },
        ...(dates.monthAgo
          ? [{ key: "monthAgo", name: `1M ago (${formatDate(dates.monthAgo)})`, color: "var(--chart-2)" }]
          : []),
        ...(dates.yearAgo
          ? [{ key: "yearAgo", name: `1Y ago (${formatDate(dates.yearAgo)})`, color: "var(--muted-foreground)", dashed: true }]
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
