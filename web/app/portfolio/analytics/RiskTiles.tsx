"use client";

// SPEC-0007 panel 1: the risk tiles. Each tile names its method in a tooltip (hover, keyboard focus, or a finger's tap
// on the "i" — the shared Tooltip of components/ui/tooltip.tsx; e2e/tap-reasons.spec.ts).
// Owner's decision, 2026-12-15: Sharpe, Volatility, Max drawdown and VaR 95% are not repeated here — they are in the
// top row (KpiStrip.tsx), which also carries their details (risk-free rate, drawdown dates, VaR in dollars).
import { keepCase } from "@/lib/keep-case";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Metrics } from "@/lib/wm/analytics";
import { num, pct } from "./fmt";

export default function RiskTiles({ m }: { m: Metrics }) {
  const tiles = [
    { label: "Alpha", value: pct(m.alpha), sub: "Jensen's, a year", method: "Jensen's alpha, annualised: Rp − [Rf + β × (Rb − Rf)], with geometric annual returns of the portfolio (Rp) and the blended benchmark (Rb)." },
    { label: "Beta", value: num(m.beta), sub: "vs blended benchmark", method: "Covariance of the portfolio's daily returns with the benchmark's ÷ the variance of the benchmark's (sample statistics)." },
    { label: "Tracking error", value: pct(m.trackingError), sub: "a year", method: "Standard deviation of the daily active returns (portfolio − benchmark) × √252." },
    { label: "Information ratio", value: num(m.informationRatio), sub: `benchmark ${pct(m.benchmarkReturn)} a year`, method: "Annualised active return (Rp − Rb) ÷ tracking error." },
  ];
  return (
    <ul className="grid grid-cols-2 gap-x-6 gap-y-4 lg:grid-cols-4" data-testid="risk-tiles">
      {tiles.map((t) => (
        <li key={t.label}>
          {/* a figure inside the Risk card: no card of its own, no rule above it */}
          <div className="flex h-full min-w-0 flex-col gap-1">
            <span className={cn("type-meta flex items-center justify-between gap-2 font-semibold text-ink-2", keepCase(t.label))}>
              {t.label}
              <Tooltip>
                <TooltipTrigger asChild>
                  <button type="button" aria-label={`How ${t.label} is computed`} className="inline-flex size-6 items-center justify-center rounded-full border border-ctl-border text-[11px] hover:text-foreground">
                    i
                  </button>
                </TooltipTrigger>
                <TooltipContent className="max-w-64">{t.method}</TooltipContent>
              </Tooltip>
            </span>
            <span className="text-[22px] leading-tight font-semibold whitespace-nowrap tabular-nums" data-testid="kpi-value">{t.value}</span>
            <span className="text-xs text-muted-foreground tabular-nums">{t.sub}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}
