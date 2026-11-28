"use client";

// The line chart (Recharts, SVG — ADR-0100). Missing days simply have no point: the line joins the neighbouring
// days and never drops to 0 (AC-001). Colours come from the theme's CSS variables, so dark mode follows.
import { useSyncExternalStore } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { roundTicks } from "@/lib/chart-math";
import { formatAxisDate, formatDate, formatValue } from "@/lib/format";
import type { Point } from "@/lib/observations";

type Props = { points: Point[]; unitSymbol: string; label?: string };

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

export default function SeriesChart({ points, unitSymbol, label = "Value" }: Props) {
  const coarse = useSyncExternalStore(subscribePointer, () => pointerQuery()?.matches ?? false, () => false);
  const values = points.map((p) => p.value);
  const ticks = roundTicks(Math.min(...values), Math.max(...values)); // round steps, D-016
  return (
    <div className="h-60 w-full" data-testid="series-chart">
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 343, height: 240 }}>
        <LineChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--line)" vertical={false} />
          <XAxis
            dataKey="date"
            tickFormatter={formatAxisDate}
            minTickGap={48}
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
            labelFormatter={(label) => formatDate(String(label))}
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
