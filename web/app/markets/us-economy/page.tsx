// US Economy, /markets/us-economy (SPEC-0002 REQ-106; was /economy): inflation against the Fed funds rate over 10 years, and monthly payroll change
// with the unemployment rate over 5 years. Read per request as the logged-in user through row-level security.
import { Suspense } from "react";
import { BarsLineChart, LinesChart } from "@/app/components/lazy-charts";
import { ChartCard, NoAccessBody, NoData, PageHeader, SourcesFooter } from "@/app/components/Page";
import KeyFigures from "@/app/components/KeyFigures";
import { CardSkeleton } from "@/app/components/Skeleton";
import { buildTile, US_KEY_TILES } from "@/lib/overview";
import { formatPeriod } from "@/lib/format";
import { cachedMany as loadMany } from "@/lib/cached";
import { createClient } from "@/lib/supabase/server";
import { difference, monthlyAverage, monthsBefore, rowsByDate as byDate, yoy } from "@/lib/transforms";

const IDS = ["CPIAUCSL", "CPILFESL", "DFF", "PAYEMS", "UNRATE"];

export default function Economy() {
  return (
    <main className="flex flex-col gap-8">
      {/* the frame first (SPEC-0016 REQ-1606) */}
      <PageHeader section="us-economy" title="US Economy" description="Inflation against the policy rate, and the labour market." />
      <Suspense
        fallback={
          <div className="grid gap-6 lg:grid-cols-2">
            <CardSkeleton label="inflation chart" className="h-96" />
            <CardSkeleton label="labour chart" className="h-96" />
          </div>
        }
      >
        <EconomyPage />
      </Suspense>
    </main>
  );
}

async function EconomyPage() {
  const supabase = await createClient(); // request time first (connection()), then the clock
  const today = new Date().toISOString().slice(0, 10);
  const loaded = await loadMany(supabase, [{ ids: IDS, since: monthsBefore(today, 12 * 11 + 1) }]);
  if (loaded.kind === "no-role") return <NoAccessBody />;
  const s = loaded.series;
  const pts = (id: string) => s.get(id)?.points ?? [];
  const title = (id: string) => s.get(id)?.row.short_title ?? id;
  const frequency = (id: string) => s.get(id)?.row.frequency ?? "";
  const latest = (id: string) => {
    const p = pts(id);
    return p.length ? formatPeriod(p[p.length - 1].date, frequency(id)) : "no data";
  };

  const inflation = byDate(
    { cpi: yoy(pts("CPIAUCSL")), core: yoy(pts("CPILFESL")), ff: monthlyAverage(pts("DFF")) },
    monthsBefore(today, 12 * 10),
  );
  // "Latest" names the newest point the chart draws (a YoY value needs the month a year earlier too), not the raw
  // index's newest month; the chart's rows are monthly.
  const lastPlotted = (rows: Record<string, string | number | null>[], key: string) => {
    for (let i = rows.length - 1; i >= 0; i--) {
      if (typeof rows[i][key] === "number") return formatPeriod(String(rows[i].date), "Monthly");
    }
    return "no data";
  };
  const labour = byDate({ jobs: difference(pts("PAYEMS")), unrate: pts("UNRATE") }, monthsBefore(today, 12 * 5));
  const credits = [...new Set(IDS.map((id) => s.get(id)?.row.credit_line).filter(Boolean))].sort() as string[];

  return (
    <>
      <KeyFigures label="US Economy key figures" tiles={US_KEY_TILES.map((def) => buildTile(def, s, loaded.role, new Date()))} />
      <div className="grid gap-6 lg:grid-cols-2">
        <ChartCard
          label="Inflation and the Fed funds rate"
          title="Inflation vs the Fed funds rate"
          caption={
            <>
              {title("CPIAUCSL")} and {title("CPILFESL")}, year-on-year %; {title("DFF")}, monthly average. 10 years.
              Latest: CPI {lastPlotted(inflation, "cpi")}, Fed funds {latest("DFF")}.
            </>
          }
        >
          {inflation.length ? (
            <LinesChart
              data={inflation}
              xKey="date"
              xFormat="date"
              unitSymbol="%"
              testId="inflation-chart"
              lines={[
                { key: "cpi", name: "CPI YoY", color: "var(--chart-1)", digits: 1 },
                { key: "core", name: "Core CPI YoY", color: "var(--chart-2)", digits: 1 },
                { key: "ff", name: "Fed funds", color: "var(--chart-3)", dashed: true },
              ]}
            />
          ) : (
            <NoData />
          )}
        </ChartCard>

        <ChartCard
          label="Payrolls and unemployment"
          title="Payrolls and unemployment"
          caption={
            <>
              {title("PAYEMS")}, change on the month in thousands; {title("UNRATE")}, %. 5 years. Latest:{" "}
              {latest("PAYEMS")}.
            </>
          }
        >
          {labour.length ? (
            <BarsLineChart
              data={labour}
              xKey="date"
              testId="labour-chart"
              bars={{ key: "jobs", name: "Payrolls change", unitSymbol: "K", color: "var(--chart-1)" }}
              line={{ key: "unrate", name: "Unemployment rate", unitSymbol: "%", color: "var(--chart-2)", digits: 1 }}
            />
          ) : (
            <NoData />
          )}
        </ChartCard>
      </div>

      <SourcesFooter credits={credits} fred />
    </>
  );
}
