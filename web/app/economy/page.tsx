// Economy (US) (SPEC-0002 REQ-106): inflation against the Fed funds rate over 10 years, and monthly payroll change
// with the unemployment rate over 5 years. Read per request as the logged-in user through row-level security.
import { Suspense } from "react";
import AppNav, { AccountLinks } from "@/app/components/AppNav";
import BarsLineChart from "@/app/components/BarsLineChart";
import LinesChart from "@/app/components/LinesChart";
import { formatDate } from "@/lib/format";
import { loadMany } from "@/lib/load-many";
import type { Point } from "@/lib/observations";
import { FRED_API_NOTICE, FRED_TERMS_URL, TERMS_ACCEPTANCE } from "@/lib/registry";
import { createClient } from "@/lib/supabase/server";
import { difference, monthlyAverage, monthsBefore, yoy } from "@/lib/transforms";

const IDS = ["CPIAUCSL", "CPILFESL", "DFF", "PAYEMS", "UNRATE"];

export default function Economy() {
  return (
    <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
      <EconomyPage />
    </Suspense>
  );
}

/** Rows by date for a chart: one key per series, null where a series has no value that month. */
function byDate(series: Record<string, Point[]>, from: string): Record<string, string | number | null>[] {
  const rows = new Map<string, Record<string, string | number | null>>();
  for (const [key, points] of Object.entries(series)) {
    for (const p of points) {
      if (p.date < from) continue;
      const row = rows.get(p.date) ?? { date: p.date };
      row[key] = p.value;
      rows.set(p.date, row);
    }
  }
  return [...rows.values()]
    .map((r) => ({ ...Object.fromEntries(Object.keys(series).map((k) => [k, null])), ...r }))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
}

async function EconomyPage() {
  const supabase = await createClient(); // request time first (connection()), then the clock
  const today = new Date().toISOString().slice(0, 10);
  const loaded = await loadMany(supabase, [{ ids: IDS, since: monthsBefore(today, 12 * 11 + 1) }]);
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
  const latest = (id: string) => {
    const p = pts(id);
    return p.length ? formatDate(p[p.length - 1].date) : "no data";
  };

  const inflation = byDate(
    { cpi: yoy(pts("CPIAUCSL")), core: yoy(pts("CPILFESL")), ff: monthlyAverage(pts("DFF")) },
    monthsBefore(today, 12 * 10),
  );
  // "Latest" names the newest point the chart draws (a YoY value needs the month a year earlier too), not the raw
  // index's newest month.
  const lastPlotted = (rows: Record<string, string | number | null>[], key: string) => {
    for (let i = rows.length - 1; i >= 0; i--) if (typeof rows[i][key] === "number") return formatDate(String(rows[i].date));
    return "no data";
  };
  const labour = byDate({ jobs: difference(pts("PAYEMS")), unrate: pts("UNRATE") }, monthsBefore(today, 12 * 5));
  const credits = [...new Set(IDS.map((id) => s.get(id)?.row.credit_line).filter(Boolean))].sort() as string[];

  return (
    <main className="flex flex-col gap-6">
      <AppNav current="/economy" />
      <h1 className="text-lg font-semibold">Economy (US)</h1>

      <section aria-label="Inflation and the Fed funds rate" className="flex flex-col gap-2">
        <h2 className="font-semibold">Inflation vs the Fed funds rate</h2>
        <p className="text-xs text-muted">
          {title("CPIAUCSL")} and {title("CPILFESL")}, year-on-year %; {title("DFF")}, monthly average. 10 years.
          Latest: CPI {lastPlotted(inflation, "cpi")}, Fed funds {latest("DFF")}.
        </p>
        {inflation.length ? (
          <LinesChart
            data={inflation}
            xKey="date"
            xFormat="date"
            unitSymbol="%"
            testId="inflation-chart"
            lines={[
              { key: "cpi", name: "CPI YoY", color: "var(--accent)" },
              { key: "core", name: "Core CPI YoY", color: "var(--series-2)" },
              { key: "ff", name: "Fed funds", color: "var(--series-3)", dashed: true },
            ]}
          />
        ) : (
          <p className="text-sm text-muted">No data has been loaded yet.</p>
        )}
      </section>

      <section aria-label="Payrolls and unemployment" className="flex flex-col gap-2">
        <h2 className="font-semibold">Payrolls and unemployment</h2>
        <p className="text-xs text-muted">
          {title("PAYEMS")}, change on the month in thousands (bars); {title("UNRATE")}, % (line). 5 years. Latest:{" "}
          {latest("PAYEMS")}.
        </p>
        {labour.length ? (
          <BarsLineChart
            data={labour}
            xKey="date"
            testId="labour-chart"
            bars={{ key: "jobs", name: "Payrolls change", unitSymbol: "K", color: "var(--accent)" }}
            line={{ key: "unrate", name: "Unemployment rate", unitSymbol: "%", color: "var(--series-2)" }}
          />
        ) : (
          <p className="text-sm text-muted">No data has been loaded yet.</p>
        )}
      </section>

      <Footer credits={credits} />
      <AccountLinks />
    </main>
  );
}

function Footer({ credits }: { credits: string[] }) {
  return (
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
  );
}

