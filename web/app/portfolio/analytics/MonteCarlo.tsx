"use client";

// SPEC-0007 panel 5: 1,000 paths of monthly steps, each month's return drawn with replacement from the portfolio's own
// historical monthly returns (no normal distribution), a fixed seed. Runs in the owner's browser as the sliders move.
import { useMemo, useState } from "react";
import { Area, CartesianGrid, ComposedChart, Line, Tooltip, XAxis, YAxis } from "recharts";
import { ChartContainer, type ChartConfig } from "@/components/ui/chart";
import { compactMoney, money } from "@/lib/money-format";
import { MC_PATHS, monteCarlo } from "@/lib/wm/simulate";

const CONFIG: ChartConfig = {
  band: { label: "10th–90th percentile", color: "var(--chart-1)" },
  p50: { label: "Median", color: "var(--foreground)" },
};
const AXIS_TICK = { fontSize: 12 };

export default function MonteCarlo({ monthly, start }: { monthly: number[]; start: number }) {
  const [contribution, setContribution] = useState(500);
  const [years, setYears] = useState(10);
  const mc = useMemo(() => monteCarlo(monthly, start, contribution, years * 12), [monthly, start, contribution, years]);
  if (!mc) return <p className="py-6 text-center text-sm text-muted-foreground">Needs at least one whole month of history.</p>;
  const rows = mc.fan.map((f) => ({ year: f.month / 12, base: f.p10, band: f.p90 - f.p10, p10: f.p10, p50: f.p50, p90: f.p90 }));
  const cards = [
    { label: "Median", value: money(mc.median) },
    { label: "Good case (90th)", value: money(mc.good) },
    { label: "Bad case (10th)", value: money(mc.bad) },
    { label: "Chance of ≥ 2× invested", value: `${Math.round(mc.doubled * 100)}%`, sub: `2 × ${money(mc.invested)}` },
  ];
  return (
    <div className="flex flex-col gap-4" data-testid="monte-carlo">
      <p className="w-fit rounded-md bg-[color-mix(in_oklab,var(--warn)_15%,transparent)] px-2 py-1 text-xs font-medium">Illustrative, not a forecast.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          Monthly contribution: <span className="text-sm text-foreground tabular-nums">{money(contribution)}</span>
          <input type="range" min={0} max={10000} step={100} value={contribution} onChange={(e) => setContribution(Number(e.target.value))} className="h-11 accent-[var(--primary)]" />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          Horizon: <span className="text-sm text-foreground tabular-nums">{years} years</span>
          <input type="range" min={1} max={40} step={1} value={years} onChange={(e) => setYears(Number(e.target.value))} className="h-11 accent-[var(--primary)]" />
        </label>
      </div>
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((c) => (
          <li key={c.label} className="flex flex-col gap-0.5 rounded-lg border p-3">
            <span className="text-xs text-muted-foreground">{c.label}</span>
            <span className="text-lg font-semibold tabular-nums">{c.value}</span>
            {c.sub ? <span className="text-xs text-muted-foreground tabular-nums">{c.sub}</span> : null}
          </li>
        ))}
      </ul>
      <ChartContainer config={CONFIG} className="h-64 sm:h-72">
        <ComposedChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="year" type="number" domain={[0, years]} tickCount={Math.min(years + 1, 9)} allowDecimals={false} tick={AXIS_TICK} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}y`} />
          <YAxis tickFormatter={(v) => compactMoney(Number(v)) || "$0"} tick={AXIS_TICK} tickLine={false} axisLine={false} width={64} />
          <Tooltip
            content={({ payload }) => {
              const r = payload?.[0]?.payload as (typeof rows)[number] | undefined;
              if (!r) return null;
              return (
                <div className="rounded-md border bg-card px-3 py-2 text-xs shadow-md tabular-nums">
                  <div className="font-semibold">Year {r.year.toFixed(1)}</div>
                  <div>90th {money(r.p90)}</div>
                  <div>Median {money(r.p50)}</div>
                  <div>10th {money(r.p10)}</div>
                </div>
              );
            }}
          />
          <Area dataKey="base" stackId="fan" stroke="none" fill="transparent" isAnimationActive={false} />
          <Area dataKey="band" stackId="fan" stroke="none" fill="var(--color-band)" fillOpacity={0.25} isAnimationActive={false} />
          <Line dataKey="p50" stroke="var(--color-p50)" strokeWidth={2} dot={false} isAnimationActive={false} />
        </ComposedChart>
      </ChartContainer>
      <p className="text-xs text-muted-foreground">
        {MC_PATHS.toLocaleString("en-US")} paths from {money(start)} today; each month&apos;s return is drawn at random from this
        window&apos;s {monthly.length} whole monthly returns of the portfolio (today&apos;s mix), then the contribution is added. Fixed seed:
        the same inputs always draw the same paths. Past returns repeat in no particular order — they do not predict the future.
      </p>
    </div>
  );
}
