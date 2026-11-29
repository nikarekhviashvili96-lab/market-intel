// Economy (Georgia) (SPEC-0003): the NBG policy rate, the official GEL/USD and GEL/EUR rates and Georgia's annual
// inflation as tiles, and one chart — CPI year on year against the policy rate over 10 years. Read per request as the
// logged-in user through row-level security; labels and credit lines from the registry.
import { Suspense } from "react";
import AppNav, { AccountLinks } from "@/app/components/AppNav";
import LinesChart from "@/app/components/LinesChart";
import TileCard from "@/app/components/TileCard";
import { formatDate } from "@/lib/format";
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
    <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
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
  if (loaded.kind === "no-role") {
    return (
      <main className="flex flex-col gap-4">
        <p>Your account does not have access yet. Please ask the site owner.</p>
        <AccountLinks />
      </main>
    );
  }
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
    for (let i = rows.length - 1; i >= 0; i--) if (typeof rows[i][key] === "number") return formatDate(String(rows[i].date));
    return "no data";
  };
  const decisions = pts("NBGPOLICYRATE");
  const lastDecision = decisions.length ? formatDate(decisions[decisions.length - 1].date) : "no data";
  const credits = [...new Set(TILES.map((t) => s.get(t.base)?.row.credit_line).filter(Boolean))].sort() as string[];

  return (
    <main className="flex flex-col gap-6">
      <AppNav current="/georgia" />
      <h1 className="text-lg font-semibold">Economy (Georgia)</h1>

      <section aria-label="Latest figures" className="grid grid-cols-2 gap-3">
        {tiles.map((t) => (
          <TileCard key={t.key} tile={t} />
        ))}
      </section>

      <section aria-label="Inflation and the policy rate" className="flex flex-col gap-2">
        <h2 className="font-semibold">Inflation vs the policy rate</h2>
        <p className="text-xs text-muted">
          {title("GEOSTATCPIYOY")}, %; {title("NBGPOLICYRATE")}, the rate in force at each month&apos;s end. 10 years.
          Latest: CPI {lastPlotted("cpi")}, policy rate decision {lastDecision}.
        </p>
        {rows.length ? (
          <LinesChart
            data={rows}
            xKey="date"
            xFormat="date"
            unitSymbol="%"
            testId="georgia-chart"
            lines={[
              { key: "cpi", name: "CPI YoY", color: "var(--accent)" },
              { key: "rate", name: "Policy rate", color: "var(--series-3)", dashed: true, step: true },
            ]}
          />
        ) : (
          <p className="text-sm text-muted">No data has been loaded yet.</p>
        )}
      </section>

      <footer className="flex flex-col gap-2 border-t border-line pt-4 text-xs text-muted">
        {credits.map((c) => (
          <p key={c}>{c}.</p>
        ))}
      </footer>
      <AccountLinks />
    </main>
  );
}
