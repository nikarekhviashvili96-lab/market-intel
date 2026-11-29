// Georgia, /markets/georgia (SPEC-0003; was /georgia): the NBG policy rate, the official GEL/USD and GEL/EUR rates and Georgia's annual
// inflation as tiles, and one chart — CPI year on year against the policy rate over 10 years. Read per request as the
// logged-in user through row-level security; labels and credit lines from the registry. Geostat publishes annual
// inflation to one decimal, so the tile and the chart show it that way (lib/headline.ts).
import { Suspense } from "react";
import LinesChart from "@/app/components/LinesChart";
import { ChartCard, NoAccess, NoData, PageHeader, SourcesFooter, TileGrid } from "@/app/components/Page";
import TileCard from "@/app/components/TileCard";
import { formatDate, formatPeriod } from "@/lib/format";
import { loadMany } from "@/lib/load-many";
import { buildTile, type TileDef } from "@/lib/overview";
import { createClient } from "@/lib/supabase/server";
import { monthlyStep, monthsBefore, rowsByDate } from "@/lib/transforms";

const TILES: TileDef[] = [
  { base: "NBGPOLICYRATE", derive: "raw" },
  { base: "GEOSTATCPIYOY", derive: "raw" },
  { base: "NBGGELUSD", derive: "raw" },
  { base: "NBGGELEUR", derive: "raw" },
];

export default function Georgia() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <GeorgiaPage />
    </Suspense>
  );
}

async function GeorgiaPage() {
  const supabase = await createClient(); // request time first (connection()), then the clock
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const loaded = await loadMany(supabase, [
    // the policy rate from well before the chart starts, so its first month carries the rate then in force
    { ids: ["NBGPOLICYRATE", "GEOSTATCPIYOY"], since: monthsBefore(today, 12 * 12) },
    { ids: ["NBGGELUSD", "NBGGELEUR"], since: monthsBefore(today, 14) },
  ]);
  if (loaded.kind === "no-role") return <NoAccess />;
  const s = loaded.series;
  const pts = (id: string) => s.get(id)?.points ?? [];
  const title = (id: string) => s.get(id)?.row.short_title ?? id;
  const tiles = TILES.map((def) => buildTile(def, s, loaded.role, now));

  const cpi = pts("GEOSTATCPIYOY");
  const lastMonth = cpi.length ? cpi[cpi.length - 1].date : today;
  const rows = rowsByDate(
    { cpi, rate: monthlyStep(pts("NBGPOLICYRATE"), lastMonth) },
    monthsBefore(today, 12 * 10),
  );
  const lastPlotted = (key: string) => {
    for (let i = rows.length - 1; i >= 0; i--) {
      if (typeof rows[i][key] === "number") return formatPeriod(String(rows[i].date), "Monthly");
    }
    return "no data";
  };
  const decisions = pts("NBGPOLICYRATE");
  const lastDecision = decisions.length ? formatDate(decisions[decisions.length - 1].date) : "no data";
  const credits = [...new Set(TILES.map((t) => s.get(t.base)?.row.credit_line).filter(Boolean))].sort() as string[];

  return (
    <main className="flex flex-col gap-8">
      <PageHeader
        title="Georgia"
        description="The National Bank of Georgia's policy rate and official lari rates, and Geostat's annual inflation."
      />

      <TileGrid label="Latest figures">
        {tiles.map((t) => (
          <TileCard key={t.key} tile={t} />
        ))}
      </TileGrid>

      <ChartCard
        label="Inflation and the policy rate"
        title="Inflation vs the policy rate"
        caption={
          <>
            {title("GEOSTATCPIYOY")}, %; {title("NBGPOLICYRATE")}, the rate in force at each month&apos;s end. 10
            years. Latest: CPI {lastPlotted("cpi")}, policy rate decision {lastDecision}.
          </>
        }
      >
        {rows.length ? (
          <LinesChart
            data={rows}
            xKey="date"
            xFormat="date"
            unitSymbol="%"
            testId="georgia-chart"
            lines={[
              { key: "cpi", name: "CPI YoY", color: "var(--chart-1)", digits: 1 },
              { key: "rate", name: "Policy rate", color: "var(--chart-3)", dashed: true, step: true },
            ]}
          />
        ) : (
          <NoData />
        )}
      </ChartCard>

      <SourcesFooter credits={credits} fred={false} />
    </main>
  );
}
