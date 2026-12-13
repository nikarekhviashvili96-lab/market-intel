"use client";

// SPEC-0007 REQ-707: the portfolio (time-weighted, as in the Performance chart) against its blended benchmark and SPY
// (faded), each = 100 at the start of 1Y / 3Y / 5Y. The lines are computed on the server; this only switches and draws.
import { LinesChart } from "@/app/components/lazy-charts";
import PillRow from "@/app/components/PillRow";
import type { LineDef } from "@/app/components/LinesChart";
import { signedPct } from "@/lib/money-format";
import type { Point } from "@/lib/observations";
import { mergeLines } from "@/lib/portfolio-math";
import { useUrlChoice } from "@/lib/use-url-state";
import { WINDOWS, type Window } from "@/lib/wm/series";

export type BenchmarkLines = Record<Window, { portfolio: Point[]; benchmark: Point[]; spy: Point[] }>;

const DEFS: LineDef[] = [
  { key: "portfolio", name: "Portfolio (time-weighted)", color: "var(--foreground)", digits: 1 },
  { key: "benchmark", name: "Blended benchmark", color: "var(--chart-1)", digits: 1 },
  { key: "spy", name: "SPY", color: "var(--muted-foreground)", digits: 1, faded: true },
];

const SEGMENT =
  "min-h-11 min-w-12 rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-xs sm:min-h-9";

export default function BenchmarkChart({ lines }: { lines: BenchmarkLines }) {
  // in the address (?bm=3Y; SPEC-0016 REQ-1621), replacing the current entry
  const [period, setPeriod] = useUrlChoice<Window>("bm", WINDOWS, "1Y");
  const chosen = lines[period];
  const data = mergeLines(DEFS.map((d) => ({ key: d.key, points: chosen[d.key as keyof typeof chosen] })));
  const back = (p: Point[]) => (p.length > 1 ? p[p.length - 1].value / p[0].value * 100 - 100 : null);
  return (
    <div className="flex flex-col gap-4" data-testid="benchmark-chart">
      <PillRow as="div" role="group" label="Benchmark period" tone="muted" className="w-fit rounded-lg bg-muted p-1" listClassName="gap-1">
        {WINDOWS.map((w) => (
          <button key={w} type="button" aria-pressed={period === w} onClick={() => setPeriod(w)} className={SEGMENT}>
            {w}
          </button>
        ))}
      </PillRow>
      {data.length > 1 ? (
        <LinesChart data={data} xKey="date" xFormat="date" lines={DEFS} unitSymbol="" digits={1} />
      ) : (
        <p className="py-10 text-center text-sm text-muted-foreground">No prices for this period yet.</p>
      )}
      <p className="text-xs text-muted-foreground tabular-nums">
        Over {period}: portfolio {signedPct(back(chosen.portfolio))} · benchmark {signedPct(back(chosen.benchmark))} · SPY{" "}
        {signedPct(back(chosen.spy))}. The benchmark is today&apos;s mix applied to history, rebalanced daily.
      </p>
    </div>
  );
}
