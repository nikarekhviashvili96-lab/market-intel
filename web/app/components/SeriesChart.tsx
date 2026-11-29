"use client";

// The line chart (Recharts, SVG — ADR-0100). Missing days simply have no point: the line joins the neighbouring
// days and never drops to 0 (AC-001). Colours come from the theme's CSS variables, so dark mode follows.
import { useSyncExternalStore } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { roundTicks } from "@/lib/chart-math";
import { formatDate, formatValue } from "@/lib/format";
import type { Point } from "@/lib/observations";
import { timeTicksOf, toTime } from "@/lib/time-axis";

type Props = { points: Point[]; unitSymbol: string; label?: string; minStep?: number };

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

export default function SeriesChart({ points, unitSymbol, label = "Value", minStep = 0.25 }: Props) {
  const coarse = useSyncExternalStore(subscribePointer, () => pointerQuery()?.matches ?? false, () => false);
  const values = points.map((p) => p.value);
  const ticks = roundTicks(Math.min(...values), Math.max(...values), minStep); // round steps, D-016; FX 0.05
  const time = timeTicksOf(points.map((p) => p.date)); // calendar ticks, lib/time-axis.ts
  const rows = points.map((p) => ({ ...p, t: toTime(p.date) }));
  return (
    <div className="h-60 w-full" data-testid="series-chart">
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 343, height: 240 }}>
        <LineChart data={rows} margin={{ top: 8, right: 24, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--line)" vertical={false} />
          <XAxis
            dataKey="t"
            type="number"
            scale="time"
            domain={time.domain}
            ticks={time.ticks}
            interval={0}
            tickFormatter={time.format}
            tick={{ fill: "var(--muted)", fontSize: 12 }}
            stroke="var(--line)"
          />
          <YAxis
            ticks={ticks}
            domain={[ticks[0], ticks[ticks.length - 1]]}
            interval={0}
            width={48}
            tickFormatter={(v: number) => formatValue(v, unitSymbol)}
            tick={{ fill: "var(--muted)", fontSize: 12 }}
            stroke="var(--line)"
          />
          <Tooltip
            trigger={coarse ? "click" : "hover"}
            labelFormatter={(label) => formatDate(new Date(Number(label)).toISOString().slice(0, 10))}
            formatter={(v) => [formatValue(Number(v), unitSymbol), label]}
            contentStyle={{ background: "var(--background)", borderColor: "var(--line)", color: "var(--foreground)" }}
          />
          <Line
            type="linear"
            dataKey="value"
            stroke="var(--accent)"
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
