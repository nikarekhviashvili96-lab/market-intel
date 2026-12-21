"use client";

// The performance chart (SPEC-0005 REQ-507): periods 1M … 10Y; views Tickers (each ticker = 100, one small chart
// each), All (every ticker and the portfolio on one chart) and Portfolio (the time-weighted line alone). Total return
// on adjusted closes; the lines come from lib/portfolio-math.ts and the chart only draws them.
import { useMemo } from "react";
import { LinesChart } from "@/app/components/lazy-charts";
import type { LineDef } from "@/app/components/LinesChart";
import PillRow from "@/app/components/PillRow";
import Sparkline from "@/app/components/Sparkline";
import { formatDate } from "@/lib/format";
import { signedPct } from "@/lib/money-format";
import type { Point } from "@/lib/observations";
import { PERIODS, lineFromSteps, mergeLines, missingHistory, normalise, periodStart, type Lot, type Period, type Step } from "@/lib/portfolio-math";
import { useUrlChoice } from "@/lib/use-url-state";
import { OTHER_COLOR, colorAt } from "./colors";

const VIEWS = ["Tickers", "All", "Portfolio"] as const;
type View = (typeof VIEWS)[number];

const SEGMENT =
  "min-h-11 min-w-12 shrink-0 rounded-[8px] px-3 text-sm font-medium text-ink-2 transition-colors hover:text-ink aria-pressed:bg-accent aria-pressed:text-accent-on sm:min-h-9";

function Segments<T extends string>({ label, items, value, onChange }: { label: string; items: readonly T[]; value: T; onChange: (v: T) => void }) {
  return (
    <PillRow as="div" role="group" label={label} tone="muted" className="w-fit rounded-[11px] bg-[var(--seg-track)] p-[3px]" listClassName="gap-1">
      {items.map((key) => (
        <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)} className={SEGMENT}>
          {key}
        </button>
      ))}
    </PillRow>
  );
}

/** `steps`: the daily steps of the book with sales and entered prices (lib/wm/performance.ts bookSteps), built on the
 *  server — the portfolio line is chained from them, so it is the line the Analytics tab measures. */
export default function PerformanceChart({ lots, history, symbols, steps }: { lots: Lot[]; history: Record<string, Point[]>; symbols: string[]; steps: Step[] }) {
  // view and period are in the address (?view=All&period=5Y; SPEC-0016 REQ-1621), replacing the current entry
  const [period, setPeriod] = useUrlChoice<Period>("period", PERIODS, "1Y");
  const [view, setView] = useUrlChoice<View>("view", VIEWS, "Portfolio");
  const map = useMemo(() => new Map(Object.entries(history)), [history]);
  const latest = useMemo(
    () => Object.values(history).reduce<string | null>((m, pts) => {
      const d = pts[pts.length - 1]?.date ?? null;
      return d !== null && (m === null || d > m) ? d : m;
    }, null),
    [history],
  );
  const start = latest ? periodStart(latest, period) : null;
  const portfolio = useMemo(
    () => (start ? { points: lineFromSteps(steps, start), missing: missingHistory(lots, map, start) } : { points: [], missing: [] }),
    [lots, map, start, steps],
  );
  const tickers = useMemo(
    () => symbols.map((s, i) => ({ symbol: s, key: `t${i}`, color: colorAt(i), points: start ? normalise(map.get(s), start) : [] })),
    [symbols, map, start],
  );

  const lines: { def: LineDef; points: Point[] }[] = [];
  // DESIGN.md: five coloured lines plus Other. A ticker past the fifth colour slot is not drawn on this chart (it would be
  // an unlabelled grey line among others); the note under the chart names it, and the Tickers view shows every ticker.
  const folded = tickers.filter((t) => t.color === OTHER_COLOR).map((t) => t.symbol);
  if (view === "All") for (const t of tickers.filter((x) => x.color !== OTHER_COLOR)) lines.push({ def: { key: t.key, name: t.symbol, color: t.color, digits: 1 }, points: t.points });
  if (view !== "Tickers") {
    lines.push({ def: { key: "portfolio", name: "Portfolio (time-weighted)", color: "var(--foreground)", digits: 1, dashed: view === "All" }, points: portfolio.points });
  }
  const data = mergeLines(lines.map((l) => ({ key: l.def.key, points: l.points })));
  const back = (p: Point[]) => (p.length > 1 ? p[p.length - 1].value - 100 : null);

  return (
    <div className="flex flex-col gap-4" data-testid="performance">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segments label="View" items={VIEWS} value={view} onChange={setView} />
        <Segments label="Period" items={PERIODS} value={period} onChange={setPeriod} />
      </div>
      {view === "Tickers" ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {tickers.map((t) => (
            <li key={t.symbol} className="flex flex-col gap-1 rounded-panel border p-3">
              <span className="flex items-baseline justify-between gap-2 text-sm">
                <span className="font-semibold">{t.symbol}</span>
                <span className="text-xs tabular-nums text-muted-foreground">{signedPct(back(t.points))}</span>
              </span>
              {t.points.length > 1 ? <Sparkline points={t.points} /> : <span className="py-2 text-xs text-muted-foreground">no prices in this period</span>}
            </li>
          ))}
        </ul>
      ) : data.length > 1 ? (
        <LinesChart data={data} xKey="date" xFormat="date" lines={lines.map((l) => l.def)} unitSymbol="" digits={1} testId="performance-chart" />
      ) : (
        <p className="py-10 text-center text-sm text-muted-foreground">No prices for this period yet.</p>
      )}
      <div className="flex flex-col gap-1 text-xs text-muted-foreground">
        <p>
          Total return: closes adjusted for dividends and splits, each line = 100 at the start of the period
          {start ? ` (${formatDate(start)})` : ""}. The portfolio line is time-weighted — it uses the quantities you held
          each day, so a purchase or a sale never moves it; a lot starts from the price you entered, so on the
          portfolio&apos;s first day 100 is the money put in.
          {view === "All" && folded.length ? ` Not drawn here, as the palette has five colours: ${folded.join(", ")} (see Tickers).` : ""}
          {view !== "Tickers" && portfolio.points.length > 1 ? ` Portfolio over the period: ${signedPct(back(portfolio.points))}.` : ""}
        </p>
        {portfolio.missing.map((m) => (
          <p key={m.symbol} className="text-[var(--warn)]" data-testid="missing-history">
            {m.firstDate
              ? `History for ${m.symbol} starts ${formatDate(m.firstDate)}; before that the portfolio line leaves it out.`
              : `No prices for ${m.symbol} yet; the portfolio line leaves it out.`}
          </p>
        ))}
      </div>
    </div>
  );
}
