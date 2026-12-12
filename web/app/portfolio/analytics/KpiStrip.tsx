// D-064 item 1: the KPI strip — the headline figures over the window, each with the blended benchmark's figure and
// the difference (portfolio − benchmark). Plain text, no colour judgement: a higher volatility is not "red" by itself.
import type { BenchmarkMetrics, Extra, Metrics } from "@/lib/wm/analytics";
import { num, pct, pp, signedNum } from "./fmt";

type Kpi = { label: string; value: string; bench: string; diff: string };

export default function KpiStrip({ m, x, b }: { m: Metrics; x: Extra; b: BenchmarkMetrics }) {
  const kpis: Kpi[] = [
    { label: "Return, a year", value: pct(m.portfolioReturn), bench: pct(b.ret), diff: pp(m.portfolioReturn - b.ret) },
    { label: "Volatility", value: pct(m.volatility), bench: pct(b.volatility), diff: pp(m.volatility - b.volatility) },
    { label: "Sharpe", value: num(m.sharpe), bench: num(b.sharpe), diff: signedNum(m.sharpe - b.sharpe) },
    { label: "Sortino", value: num(x.sortino), bench: num(b.sortino), diff: signedNum(x.sortino - b.sortino) },
    { label: "Max drawdown", value: pct(m.maxDrawdown.depth), bench: pct(b.maxDrawdown), diff: pp(m.maxDrawdown.depth - b.maxDrawdown) },
    { label: "VaR 95%, 1 day", value: pct(m.var95), bench: pct(b.var95), diff: pp(m.var95 - b.var95) },
  ];
  return (
    <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-3 xl:grid-cols-6" data-testid="kpi-strip">
      {kpis.map((k) => (
        <li key={k.label} className="flex flex-col gap-0.5 bg-card px-4 py-3">
          <span className="text-xs font-medium text-muted-foreground">{k.label}</span>
          <span className="font-serif text-2xl font-semibold tracking-tight tabular-nums">{k.value}</span>
          <span className="text-xs text-muted-foreground tabular-nums" data-testid="kpi-diff">
            <span className="font-medium text-foreground">{k.diff}</span> vs benchmark {k.bench}
          </span>
        </li>
      ))}
    </ul>
  );
}
