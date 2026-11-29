// Overview (SPEC-0002 REQ-105): the Treasury yield curve today, about a month and a year ago, and a tile per series
// or derived figure. Read per request as the logged-in user through row-level security; labels from the registry.
import { Suspense } from "react";
import AppNav, { AccountLinks } from "./components/AppNav";
import LinesChart from "./components/LinesChart";
import TileCard from "./components/TileCard";
import { formatDate } from "@/lib/format";
import { loadMany, type SeriesData } from "@/lib/load-many";
import { buildTile, DAILY_IDS, SLOW_IDS, TENORS, TILES } from "@/lib/overview";
import { FRED_API_NOTICE, FRED_TERMS_URL, TERMS_ACCEPTANCE } from "@/lib/registry";
import { createClient } from "@/lib/supabase/server";
import { curveDates as curveDatesOf } from "@/lib/transforms";

export default function Overview() {
  return (
    <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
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
  if (loaded.kind === "no-role") {
    return (
      <main className="flex flex-col gap-4">
        <p>Your account does not have access yet. Please ask the site owner.</p>
        <AccountLinks />
      </main>
    );
  }
  // an ETF tile without data is left out, not shown empty (owner, 2026-11-29)
  const tiles = TILES.map((def) => ({ def, tile: buildTile(def, loaded.series, loaded.role, now) }))
    .filter(({ def, tile }) => def.derive !== "price" || tile.value !== null)
    .map(({ tile }) => tile);
  const credits = [...new Set([...loaded.series.values()].map((s) => s.row.credit_line))].sort();
  return (
    <main className="flex flex-col gap-6">
      <AppNav current="/" />
      <h1 className="text-lg font-semibold">Overview</h1>
      <Curve series={loaded.series} />
      <section aria-label="Latest figures" className="grid grid-cols-2 gap-3">
        {tiles.map((t) => (
          <TileCard key={t.key} tile={t} />
        ))}
      </section>
      <footer className="flex flex-col gap-2 border-t border-line pt-4 text-xs text-muted">
        {credits.map((c) => (
          <p key={c}>{c}.</p>
        ))}
        <p>{FRED_API_NOTICE}</p>
        <p>
          {TERMS_ACCEPTANCE}{" "}
          <a href={FRED_TERMS_URL} className="inline-flex min-h-11 items-center underline" rel="noopener noreferrer">
            FRED Terms of Use
          </a>
          .
        </p>
      </footer>
      <AccountLinks />
    </main>
  );
}

function Curve({ series }: { series: Map<string, SeriesData> }) {
  const tenors = TENORS.map(([id, label]) => ({ label, points: series.get(id)?.points ?? [] }));
  const dates = curveDatesOf(tenors.map((t) => t.points));
  if (!dates) {
    return <p className="text-sm text-muted">The yield curve has no data for every tenor yet.</p>;
  }
  const at = (points: { date: string; value: number }[], date: string | null) =>
    date === null ? null : (points.find((p) => p.date === date)?.value ?? null);
  const data = tenors.map((t) => ({
    tenor: t.label,
    latest: at(t.points, dates.latest),
    monthAgo: at(t.points, dates.monthAgo),
    yearAgo: at(t.points, dates.yearAgo),
  }));
  const lines = [
    // legend in this order (the chart keeps it): latest → about a month ago → about a year ago
    { key: "latest", name: `Latest (${formatDate(dates.latest)})`, color: "var(--accent)" },
    ...(dates.monthAgo
      ? [{ key: "monthAgo", name: `1M ago (${formatDate(dates.monthAgo)})`, color: "var(--series-2)" }]
      : []),
    ...(dates.yearAgo
      ? [{ key: "yearAgo", name: `1Y ago (${formatDate(dates.yearAgo)})`, color: "var(--muted)", dashed: true }]
      : []),
  ];
  return (
    <section aria-label="US Treasury yield curve" className="flex flex-col gap-2">
      <h2 className="font-semibold">US Treasury yield curve</h2>
      <LinesChart data={data} xKey="tenor" lines={lines} unitSymbol="%" testId="yield-curve" />
    </section>
  );
}
