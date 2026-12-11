"use client";

// SPEC-0007 panel 1: the eight risk tiles. Each tile names its method in a tooltip (hover, or focus by keyboard / tap).
import { Card } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatDate } from "@/lib/format";
import { money } from "@/lib/money-format";
import type { Metrics } from "@/lib/wm/analytics";

const pct = (v: number, digits = 2) => (Number.isFinite(v) ? `${v < 0 ? "−" : ""}${Math.abs(v * 100).toFixed(digits)}%` : "—");
const num = (v: number) => (Number.isFinite(v) ? `${v < 0 ? "−" : ""}${Math.abs(v).toFixed(2)}` : "—");

export default function RiskTiles({ m }: { m: Metrics }) {
  const dd = m.maxDrawdown;
  const tiles = [
    { label: "Sharpe", value: num(m.sharpe), sub: `Rf ${pct(m.riskFree)} (avg 3M T-bill)`, method: "(annualised return − Rf) ÷ volatility. Rf = the average 3-month Treasury yield (FRED DGS3MO) over the window." },
    { label: "Alpha", value: pct(m.alpha), sub: "Jensen's, a year", method: "Jensen's alpha, annualised: Rp − [Rf + β × (Rb − Rf)], with geometric annual returns of the portfolio (Rp) and the blended benchmark (Rb)." },
    { label: "Beta", value: num(m.beta), sub: "vs blended benchmark", method: "Covariance of the portfolio's daily returns with the benchmark's ÷ the variance of the benchmark's (sample statistics)." },
    { label: "Tracking error", value: pct(m.trackingError), sub: "a year", method: "Standard deviation of the daily active returns (portfolio − benchmark) × √252." },
    { label: "Volatility", value: pct(m.volatility), sub: `return ${pct(m.portfolioReturn)} a year`, method: "Standard deviation of the daily returns × √252. Return: geometric, annualised ((Π(1 + r))^(252 / n) − 1)." },
    { label: "Max drawdown", value: pct(dd.depth), sub: dd.depth < 0 ? `${formatDate(dd.peakDate)} → ${formatDate(dd.troughDate)}` : "none in the window", method: "The deepest fall of the growth line from its previous high within the window, with the date of that high and of the low." },
    { label: "Information ratio", value: num(m.informationRatio), sub: `benchmark ${pct(m.benchmarkReturn)} a year`, method: "Annualised active return (Rp − Rb) ÷ tracking error." },
    { label: "VaR 95%", value: pct(m.var95), sub: `${money(m.var95Usd)} in one day`, method: `1-day historical value at risk: the loss at the 5th percentile of the window's daily returns (the ⌊0.05 · n⌋-th worst day). In USD: that share of today's market value of the holdings in this calculation (${money(m.includedValue)}) — holdings left out for too short a history are not in it.` },
  ];
  return (
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="risk-tiles">
      {tiles.map((t) => (
        <li key={t.label}>
          <Card className="h-full gap-1 px-4">
            <span className="flex items-center justify-between gap-2 text-sm font-medium text-muted-foreground">
              {t.label}
              <Tooltip>
                <TooltipTrigger asChild>
                  <button type="button" aria-label={`How ${t.label} is computed`} className="inline-flex size-6 items-center justify-center rounded-full border text-[11px] hover:text-foreground">
                    i
                  </button>
                </TooltipTrigger>
                <TooltipContent className="max-w-64">{t.method}</TooltipContent>
              </Tooltip>
            </span>
            <span className="text-xl font-semibold tracking-tight tabular-nums sm:text-2xl">{t.value}</span>
            <span className="text-xs text-muted-foreground tabular-nums">{t.sub}</span>
          </Card>
        </li>
      ))}
    </ul>
  );
}
