"use client";

// Bars on the left axis and a line on the right one (SPEC-0002 REQ-106: payroll change and the unemployment rate).
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { roundTicks } from "@/lib/chart-math";
import { formatValue } from "@/lib/format";
import { timeTicksOf, toTime } from "@/lib/time-axis";

type Side = { key: string; name: string; unitSymbol: string; color: string };
type Props = { data: Record<string, string | number | null>[]; xKey: string; bars: Side; line: Side; testId?: string };

const tipDate = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

const HALF_MONTH = 15 * 86_400_000; // room for the first and last bar

function ticksOf(data: Props["data"], key: string, withZero: boolean): number[] {
  const v = data.map((r) => r[key]).filter((x): x is number => typeof x === "number");
  if (v.length === 0) return [0, 1];
  return roundTicks(Math.min(...v, ...(withZero ? [0] : [])), Math.max(...v, ...(withZero ? [0] : [])));
}

export default function BarsLineChart({ data, xKey, bars, line, testId }: Props) {
  const left = ticksOf(data, bars.key, true);
  const right = ticksOf(data, line.key, false);
  // a real time scale (lib/time-axis.ts): ticks on Jan 1, one label per year
  const time = timeTicksOf(data.map((r) => String(r[xKey])));
  const rows = data.map((r) => ({ ...r, __t: toTime(String(r[xKey])) }));
  const fmt: Record<string, string> = { [bars.name]: bars.unitSymbol, [line.name]: line.unitSymbol };
  return (
    <div className="h-64 w-full" data-testid={testId}>
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 343, height: 256 }}>
        <ComposedChart data={rows} margin={{ top: 8, right: 0, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--line)" vertical={false} />
          <XAxis
            dataKey="__t"
            type="number"
            scale="time"
            domain={[time.domain[0] - HALF_MONTH, time.domain[1] + HALF_MONTH]}
            ticks={time.ticks}
            interval={0}
            tickFormatter={time.format}
            tick={{ fill: "var(--muted)", fontSize: 12 }}
            stroke="var(--line)"
          />
          <YAxis
            yAxisId="bars"
            ticks={left}
            domain={[left[0], left[left.length - 1]]}
            interval={0}
            width={52}
            tickFormatter={(v: number) => `${Math.round(v).toLocaleString("en-US")}${bars.unitSymbol}`}
            tick={{ fill: "var(--muted)", fontSize: 12 }}
            stroke="var(--line)"
          />
          <YAxis
            yAxisId="line"
            orientation="right"
            ticks={right}
            domain={[right[0], right[right.length - 1]]}
            interval={0}
            width={44}
            tickFormatter={(v: number) => formatValue(v, line.unitSymbol)}
            tick={{ fill: "var(--muted)", fontSize: 12 }}
            stroke="var(--line)"
          />
          <Tooltip
            labelFormatter={(label) => tipDate.format(new Date(Number(label)))}
            formatter={(v, name) => [
              fmt[String(name)] === "K" ? `${Math.round(Number(v)).toLocaleString("en-US")}K` : formatValue(Number(v), fmt[String(name)] ?? ""),
              String(name),
            ]}
            contentStyle={{ background: "var(--background)", borderColor: "var(--line)", color: "var(--foreground)" }}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} itemSorter={null} />
          <Bar yAxisId="bars" dataKey={bars.key} name={bars.name} fill={bars.color} isAnimationActive={false} />
          <Line
            yAxisId="line"
            type="linear"
            dataKey={line.key}
            name={line.name}
            stroke={line.color}
            strokeWidth={2}
            dot={false}
            connectNulls
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
