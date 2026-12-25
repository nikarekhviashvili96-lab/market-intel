"use client";

// The line chart (Recharts, SVG — ADR-0100) on the shadcn/ui chart wrapper. Missing days simply have no point: the
// line joins the neighbouring days and never drops to 0 (AC-001). Colours come from the theme's variables.
import { useSyncExternalStore } from "react";
import { Area, AreaChart, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltipContent } from "@/components/ui/chart";
import { roundTicks } from "@/lib/chart-math";
import { formatPeriod, formatTick, formatValue } from "@/lib/format";
import type { Point } from "@/lib/observations";
import { timeTicksOf, toTime } from "@/lib/time-axis";
import { useMaxTimeTicks } from "@/lib/use-narrow";

type Props = {
  points: Point[];
  unitSymbol: string;
  label?: string;
  minStep?: number;
  /** The registry frequency: the tooltip names a monthly value "Oct 2026", a daily one "Nov 27, 2026". */
  frequency?: string;
  digits?: number;
  /** Every point is an IMF forecast: the line is dashed and the tooltip says "IMF forecast 2027". */
  forecast?: boolean;
};

// A touch screen (coarse pointer): Recharts opens its tooltip on hover or on a touch drag, never on a single tap, so
// there the tooltip follows a tap (a click) instead (D-016). A mouse keeps hover, and so does a browser without
// matchMedia.
const COARSE = "(pointer: coarse)";
const pointerQuery = () => (typeof window.matchMedia === "function" ? window.matchMedia(COARSE) : null);
function subscribePointer(onChange: () => void) {
  const query = pointerQuery();
  query?.addEventListener("change", onChange);
  return () => query?.removeEventListener("change", onChange);
}

const AXIS_TICK = { fontSize: 12 };

export default function SeriesChart({
  points,
  unitSymbol,
  label = "Value",
  minStep = 0.25,
  frequency = "Daily",
  digits = 2,
  forecast = false,
}: Props) {
  const coarse = useSyncExternalStore(subscribePointer, () => pointerQuery()?.matches ?? false, () => false);
  const values = points.map((p) => p.value);
  const ticks = roundTicks(Math.min(...values), Math.max(...values), minStep); // round steps, D-016; FX 0.05
  const maxTicks = useMaxTimeTicks();
  const time = timeTicksOf(points.map((p) => p.date), maxTicks); // calendar ticks, lib/time-axis.ts
  const rows = points.map((p) => ({ ...p, t: toTime(p.date) }));
  return (
    // overflow-x-clip: until the chart has measured its box it is drawn at `initialDimension`, which can be a pixel
    // wider than the box — for that first frame the page must not scroll sideways (AC-005; seen once the data
    // arrived sooner, D-084)
    <div data-testid="series-chart" className="overflow-x-clip">
      <ChartContainer
        config={{ value: { label, color: "var(--chart-1)" } }}
        className="h-64 sm:h-80"
        initialDimension={{ width: 343, height: 256 }}
      >
        <AreaChart data={rows} margin={{ top: 8, right: 28, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="series-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-value)" stopOpacity={0.16} />
              <stop offset="100%" stopColor="var(--color-value)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="t"
            type="number"
            scale="time"
            domain={time.domain}
            ticks={time.ticks}
            interval={0}
            tickFormatter={time.format}
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
            tickMargin={8}
          />
          <YAxis
            ticks={ticks}
            domain={[ticks[0], ticks[ticks.length - 1]]}
            interval={0}
            width={48}
            tickFormatter={(v: number) => formatTick(v, unitSymbol, ticks)}
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            trigger={coarse ? "click" : "hover"}
            cursor={{ strokeWidth: 1 }}
            content={({ active, payload, label: at }) => (
              <ChartTooltipContent
                active={active}
                payload={payload}
                label={at}
                labelFormatter={(l) => (forecast ? "IMF forecast " : "") + formatPeriod(new Date(Number(l)).toISOString().slice(0, 10), frequency)}
                valueFormatter={(v) => formatValue(v, unitSymbol, digits)}
              />
            )}
          />
          <Area
            type="linear"
            dataKey="value"
            name={label}
            stroke="var(--color-value)"
            strokeWidth={2}
            strokeDasharray={forecast ? "6 4" : undefined}
            fill="url(#series-fill)"
            baseValue={ticks[0]}
            dot={false}
            activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }}
            isAnimationActive={false}
          />
        </AreaChart>
      </ChartContainer>
    </div>
  );
}
