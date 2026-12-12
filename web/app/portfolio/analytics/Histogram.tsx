"use client";

// D-064 item 6: the monthly returns of the window in 1 % bins, with their skew and excess kurtosis.
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";
import { ChartContainer, type ChartConfig } from "@/components/ui/chart";
import type { Bin } from "@/lib/wm/metrics";
import { num } from "./fmt";

const CONFIG: ChartConfig = { count: { label: "Months", color: "var(--chart-1)" } };
const AXIS_TICK = { fontSize: 12 };
const edge = (v: number) => `${v < -1e-9 ? "−" : ""}${Math.abs(Math.round(v * 100))}%`;

export default function Histogram({ bins, skew, kurtosis, months }: { bins: Bin[]; skew: number; kurtosis: number; months: number }) {
  if (!bins.length) return <p className="py-6 text-center text-sm text-muted-foreground">Needs at least one whole month.</p>;
  const rows = bins.map((b) => ({ label: `${edge(b.from)} to ${edge(b.to)}`, mid: edge(b.from), count: b.count }));
  return (
    <div className="flex flex-col gap-3" data-testid="histogram">
      <p className="text-xs text-muted-foreground tabular-nums">
        {months} whole months · skew <span className="font-semibold text-foreground">{num(skew)}</span> · excess kurtosis{" "}
        <span className="font-semibold text-foreground">{num(kurtosis)}</span>
      </p>
      <ChartContainer config={CONFIG} className="h-56">
        <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap={2}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="mid" tick={AXIS_TICK} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={16} />
          <YAxis allowDecimals={false} tick={AXIS_TICK} tickLine={false} axisLine={false} width={32} />
          <Tooltip
            cursor={{ fillOpacity: 0.4 }}
            content={({ payload }) => {
              const r = payload?.[0]?.payload as (typeof rows)[number] | undefined;
              return r ? (
                <div className="rounded-md border bg-popover px-2.5 py-1.5 text-xs shadow-md tabular-nums">
                  {r.label}: <span className="font-semibold">{r.count}</span> {r.count === 1 ? "month" : "months"}
                </div>
              ) : null;
            }}
          />
          <Bar dataKey="count" fill="var(--color-count)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ChartContainer>
    </div>
  );
}
