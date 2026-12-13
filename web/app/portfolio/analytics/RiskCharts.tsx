"use client";

// D-064 item 5: the underwater (drawdown) chart of the portfolio and its benchmark, and the rolling 1-year volatility,
// Sharpe and beta — computed on the server (lib/wm/drawdowns.ts), drawn here with the site's line chart.
import { LinesChart } from "@/app/components/lazy-charts";
import type { LineDef } from "@/app/components/LinesChart";
import type { Point } from "@/lib/observations";
import { mergeLines } from "@/lib/portfolio-math";
import type { RollingPoint } from "@/lib/wm/drawdowns";

const toPct = (ps: Point[]) => ps.map((p) => ({ date: p.date, value: p.value * 100 }));

export function Underwater({ portfolio, benchmark }: { portfolio: Point[]; benchmark: Point[] }) {
  const lines: LineDef[] = [
    { key: "portfolio", name: "Portfolio", color: "var(--chart-1)", digits: 1 },
    { key: "benchmark", name: "Blended benchmark", color: "var(--muted-foreground)", digits: 1, faded: true },
  ];
  const data = mergeLines([
    { key: "portfolio", points: toPct(portfolio) },
    { key: "benchmark", points: toPct(benchmark) },
  ]);
  return <LinesChart data={data} xKey="date" xFormat="date" lines={lines} unitSymbol="%" digits={1} testId="underwater" />;
}

const ROLLING: { key: keyof Omit<RollingPoint, "date">; name: string; unit: string; scale: number }[] = [
  { key: "volatility", name: "Rolling 1Y volatility", unit: "%", scale: 100 },
  { key: "sharpe", name: "Rolling 1Y Sharpe", unit: "", scale: 1 },
  { key: "beta", name: "Rolling 1Y beta vs blended benchmark", unit: "", scale: 1 },
];

export function Rolling({ points }: { points: RollingPoint[] }) {
  if (points.length < 2) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground" data-testid="rolling">
        Rolling 1-year figures need more than a year of returns: choose 3Y or 5Y.
      </p>
    );
  }
  return (
    <div className="grid gap-6 xl:grid-cols-3" data-testid="rolling">
      {ROLLING.map((r) => (
        <LinesChart
          key={r.key}
          data={points.map((p) => ({ date: p.date, [r.key]: Number.isFinite(p[r.key]) ? p[r.key] * r.scale : null }))}
          xKey="date"
          xFormat="date"
          lines={[{ key: r.key, name: r.name, color: "var(--chart-1)", digits: 2 }]}
          unitSymbol={r.unit}
        />
      ))}
    </div>
  );
}
