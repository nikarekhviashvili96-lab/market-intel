"use client";

// Several lines on one chart (SPEC-0002): the yield curve (tenors on the x-axis) and the Economy page's series over
// time. Colours come from the theme's CSS variables; a missing value is joined by its neighbours, never drawn as 0.
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { roundTicks } from "@/lib/chart-math";
import { formatValue } from "@/lib/format";
import { timeTicksOf, toTime } from "@/lib/time-axis";

// `step`: a rate that holds until the next decision is drawn as steps, never as a slope between them
export type LineDef = { key: string; name: string; color: string; dashed?: boolean; step?: boolean };
type Row = Record<string, string | number | null>;
type Props = {
  data: Row[];
  xKey: string;
  lines: LineDef[];
  unitSymbol: string;
  xFormat?: "date" | "category";
  testId?: string;
};

const tipDate = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

export default function LinesChart({ data, xKey, lines, unitSymbol, xFormat = "category", testId }: Props) {
  const values = data.flatMap((r) => lines.map((l) => r[l.key])).filter((v): v is number => typeof v === "number");
  const ticks = values.length ? roundTicks(Math.min(...values), Math.max(...values)) : [0, 1];
  // A date axis is a real time scale (lib/time-axis.ts): ticks on Jan 1, one label per year.
  const isDate = xFormat === "date";
  const time = timeTicksOf(isDate ? data.map((r) => String(r[xKey])) : []);
  const rows = isDate ? data.map((r) => ({ ...r, __t: toTime(String(r[xKey])) })) : data;
  return (
    <div className="h-64 w-full" data-testid={testId}>
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 343, height: 256 }}>
        <LineChart data={rows} margin={{ top: 8, right: isDate ? 20 : 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--line)" vertical={false} />
          {isDate ? (
            <XAxis
              dataKey="__t"
              type="number"
              scale="time"
              domain={time.domain}
              ticks={time.ticks}
              interval={0}
              tickFormatter={time.format}
              tick={{ fill: "var(--muted)", fontSize: 12 }}
              stroke="var(--line)"
            />
          ) : (
            <XAxis
              dataKey={xKey}
              minTickGap={4}
              tick={{ fill: "var(--muted)", fontSize: 12 }}
              stroke="var(--line)"
            />
          )}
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
            labelFormatter={(label) => (isDate ? tipDate.format(new Date(Number(label))) : String(label))}
            formatter={(v, name) => [formatValue(Number(v), unitSymbol), String(name)]}
            contentStyle={{ background: "var(--background)", borderColor: "var(--line)", color: "var(--foreground)" }}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} itemSorter={null} />
          {lines.map((l) => (
            <Line
              key={l.key}
              type={l.step ? "stepAfter" : "linear"}
              dataKey={l.key}
              name={l.name}
              stroke={l.color}
              strokeWidth={2}
              strokeDasharray={l.dashed ? "4 3" : undefined}
              dot={xFormat === "category"}
              connectNulls
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
