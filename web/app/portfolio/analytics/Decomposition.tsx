"use client";

// D-064 item 2: each holding's part of the portfolio's volatility and 1-day VaR (Euler contributions that add up to
// the totals), as bars — share of risk next to share of value — and a table.
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartLegendContent, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { trueMinus } from "@/lib/format";
import { money } from "@/lib/money-format";
import type { Contribution } from "@/lib/wm/risk";
import { pct } from "./fmt";

const CONFIG: ChartConfig = {
  share: { label: "Share of risk", color: "var(--chart-1)" },
  weight: { label: "Share of value", color: "var(--chart-3)" },
};
const AXIS_TICK = { fontSize: 12 };

export default function Decomposition({ parts, volatility, var95, var95Usd }: { parts: Contribution[]; volatility: number; var95: number; var95Usd: number }) {
  if (!parts.length) return <p className="py-6 text-center text-sm text-muted-foreground">No holding with a full window.</p>;
  const rows = parts.map((p) => ({ symbol: p.symbol, share: p.share * 100, weight: p.weight * 100 }));
  return (
    <div className="flex flex-col gap-4" data-testid="decomposition">
      <ChartLegendContent config={CONFIG} keys={["share", "weight"]} className="px-2" />
      {/* the height goes on a wrapper: ChartContainer's own style carries the series colours */}
      <div style={{ height: Math.max(160, rows.length * 44 + 40) }}>
      <ChartContainer config={CONFIG} className="h-full">
        <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 16, bottom: 0, left: 0 }} barGap={2}>
          <CartesianGrid horizontal={false} />
          <XAxis type="number" tick={AXIS_TICK} tickLine={false} axisLine={false} tickFormatter={(v) => `${trueMinus(String(v))}%`} />
          <YAxis type="category" dataKey="symbol" tick={AXIS_TICK} tickLine={false} axisLine={false} width={64} />
          <Tooltip cursor={{ fillOpacity: 0.4 }} content={<ChartTooltipContent labelFormatter={(l) => String(l)} valueFormatter={(v: number) => `${trueMinus(v.toFixed(1))}%`} />} />
          <Bar dataKey="share" fill="var(--color-share)" radius={[0, 4, 4, 0]} isAnimationActive={false} />
          <Bar dataKey="weight" fill="var(--color-weight)" radius={[0, 4, 4, 0]} isAnimationActive={false} />
        </BarChart>
      </ChartContainer>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[32rem] text-xs tabular-nums sm:text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b">
              <th scope="col" className="py-2 text-left font-medium">Holding</th>
              <th scope="col" className="py-2 text-right font-medium">Weight</th>
              <th scope="col" className="py-2 text-right font-medium">Volatility part</th>
              <th scope="col" className="py-2 text-right font-medium">Share of risk</th>
              <th scope="col" className="py-2 text-right font-medium">VaR part</th>
              <th scope="col" className="py-2 text-right font-medium">VaR part, $</th>
            </tr>
          </thead>
          <tbody>
            {parts.map((p) => (
              <tr key={p.symbol} className="border-b">
                <th scope="row" className="py-1.5 text-left font-semibold">{p.symbol}</th>
                <td className="py-1.5 text-right">{pct(p.weight, 1)}</td>
                <td className="py-1.5 text-right">{pct(p.volatility)}</td>
                <td className="py-1.5 text-right">{pct(p.share, 1)}</td>
                <td className="py-1.5 text-right">{pct(p.var95)}</td>
                <td className="py-1.5 text-right">{money(Number.isFinite(p.var95Usd) ? p.var95Usd : null)}</td>
              </tr>
            ))}
            <tr className="font-semibold" data-testid="decomposition-total">
              <th scope="row" className="py-1.5 text-left">Portfolio</th>
              <td className="py-1.5 text-right">100.0%</td>
              <td className="py-1.5 text-right">{pct(volatility)}</td>
              <td className="py-1.5 text-right">100.0%</td>
              <td className="py-1.5 text-right">{pct(var95)}</td>
              <td className="py-1.5 text-right">{money(var95Usd)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
