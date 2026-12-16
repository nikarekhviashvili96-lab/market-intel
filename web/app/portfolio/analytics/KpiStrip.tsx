// D-064 item 1: the KPI strip — the headline figures over the window, each with the blended benchmark's figure and
// the difference (portfolio − benchmark). Plain text, no colour judgement: a higher volatility is not "red" by itself.
// Owner's decision, 2026-12-15: Sharpe, Volatility, Max drawdown and VaR 95% are shown here only (they were repeated in
// the Risk block); their extra details — the risk-free rate, the drawdown's dates, VaR in dollars — sit under them.
import { formatDate } from "@/lib/format";
import { money } from "@/lib/money-format";
import type { BenchmarkMetrics, Extra, Metrics } from "@/lib/wm/analytics";
import { keepCase } from "@/lib/keep-case";
import { cn } from "@/lib/utils";
import { num, pct, pp, signedNum } from "./fmt";

type Kpi = { label: string; value: string; bench: string; diff: string; detail?: string };

export function kpis(m: Metrics, x: Extra, b: BenchmarkMetrics): Kpi[] {
  const dd = m.maxDrawdown;
  return [
    { label: "Return, a year", value: pct(m.portfolioReturn), bench: pct(b.ret), diff: pp(m.portfolioReturn - b.ret) },
    { label: "Volatility", value: pct(m.volatility), bench: pct(b.volatility), diff: pp(m.volatility - b.volatility) },
    { label: "Sharpe", value: num(m.sharpe), bench: num(b.sharpe), diff: signedNum(m.sharpe - b.sharpe), detail: `Rf ${pct(m.riskFree)} (avg 3M T-bill)` },
    { label: "Sortino", value: num(x.sortino), bench: num(b.sortino), diff: signedNum(x.sortino - b.sortino) },
    {
      label: "Max drawdown", value: pct(dd.depth), bench: pct(b.maxDrawdown), diff: pp(dd.depth - b.maxDrawdown),
      detail: dd.depth < 0 ? `${formatDate(dd.peakDate)} → ${formatDate(dd.troughDate)}` : "none in the window",
    },
    { label: "VaR 95%, 1 day", value: pct(m.var95), bench: pct(b.var95), diff: pp(m.var95 - b.var95), detail: `${money(m.var95Usd)} in one day` },
  ];
}

export default function KpiStrip({ m, x, b }: { m: Metrics; x: Extra; b: BenchmarkMetrics }) {
  return (
    <ul className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 xl:grid-cols-6 dark:gap-3" data-testid="kpi-strip">
      {kpis(m, x, b).map((k) => (
        <li key={k.label} className="flex min-w-0 flex-col gap-0.5 border-t border-t-[var(--rule-strong)] pt-2 dark:rounded-panel dark:border dark:bg-card dark:p-3">
          <span className={cn("text-xs font-semibold text-ink-2 dark:text-ink-3", keepCase(k.label))}>{k.label}</span>
          <span className="font-serif text-[26px] leading-tight font-semibold tracking-tight whitespace-nowrap tabular-nums sm:text-[34px]" data-testid="kpi-value">{k.value}</span>
          <span className="text-xs text-muted-foreground tabular-nums" data-testid="kpi-diff">
            <span className="font-medium text-foreground">{k.diff}</span> vs benchmark {k.bench}
          </span>
          {k.detail ? <span className="text-xs text-muted-foreground" data-testid="kpi-detail">{k.detail}</span> : null}
        </li>
      ))}
    </ul>
  );
}
