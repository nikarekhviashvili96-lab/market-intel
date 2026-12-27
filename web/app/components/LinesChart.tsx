"use client";

// Several lines on one chart (SPEC-0002): the yield curve (tenors on the x-axis) and the Economy pages' series over
// time, on the shadcn/ui chart wrapper over Recharts. Colours come from the theme's chart variables; a missing value
// is joined by its neighbours, never drawn as 0.
import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartLegendContent, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { roundTicks } from "@/lib/chart-math";
import { formatTick, formatValue } from "@/lib/format";
import { timeTicksOf, toTime } from "@/lib/time-axis";
import { useMaxTimeTicks } from "@/lib/use-narrow";

// `step`: a rate that holds until the next decision is drawn as steps, never as a slope between them
// `faded`: a reference line drawn thinner and paler (SPEC-0007: SPY behind the portfolio and its benchmark)
// `dash`: a dash pattern of its own, where several lines must be told apart without colour (Today's comparison chart)
export type LineDef = { key: string; name: string; color: string; dashed?: boolean; dash?: string; step?: boolean; digits?: number; faded?: boolean };
type Row = Record<string, string | number | null>;
type Props = {
  data: Row[];
  xKey: string;
  lines: LineDef[];
  unitSymbol: string;
  xFormat?: "date" | "category";
  testId?: string;
  /** Decimals in the tooltip unless a line sets its own (a one-decimal headline such as CPI YoY: 1). */
  digits?: number;
  /** The chart stands in a narrow column on a wide screen too (one of three in a row): its time axis gets the number
   *  of labels a phone gets, so that month labels do not run into each other (D-714). */
  narrow?: boolean;
};

const tipDate = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
const AXIS_TICK = { fontSize: 12 };

export default function LinesChart({ data, xKey, lines, unitSymbol, xFormat = "category", testId, digits = 2, narrow = false }: Props) {
  const values = data.flatMap((r) => lines.map((l) => r[l.key])).filter((v): v is number => typeof v === "number");
  const ticks = values.length ? roundTicks(Math.min(...values), Math.max(...values)) : [0, 1];
  // A date axis is a real time scale (lib/time-axis.ts): ticks on Jan 1, one label per year.
  const isDate = xFormat === "date";
  const maxTicks = useMaxTimeTicks(narrow);
  const time = timeTicksOf(isDate ? data.map((r) => String(r[xKey])) : [], maxTicks);
  const rows = isDate ? data.map((r) => ({ ...r, __t: toTime(String(r[xKey])) })) : data;
  const config: ChartConfig = Object.fromEntries(
    lines.map((l) => [l.key, { label: l.name, color: l.color, dashed: l.dashed, dash: l.dash }]),
  );
  return (
    <div className="flex flex-col gap-3" data-testid={testId}>
      <ChartLegendContent config={config} keys={lines.map((l) => l.key)} className="px-2" />
      <ChartContainer config={config} className="h-64 sm:h-72">
        <LineChart data={rows} margin={{ top: 8, right: isDate ? 24 : 12, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} />
          {isDate ? (
            <XAxis
              dataKey="__t"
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
          ) : (
            <XAxis dataKey={xKey} minTickGap={4} tick={AXIS_TICK} tickLine={false} axisLine={false} tickMargin={8} />
          )}
          <YAxis
            ticks={ticks}
            domain={[ticks[0], ticks[ticks.length - 1]]}
            interval={0}
            width={44}
            tickFormatter={(v: number) => formatTick(v, unitSymbol, ticks)}
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            cursor={{ strokeWidth: 1 }}
            content={({ active, payload, label }) => (
              <ChartTooltipContent
                active={active}
                payload={payload}
                label={label}
                labelFormatter={(l) => (isDate ? tipDate.format(new Date(Number(l))) : String(l))}
                valueFormatter={(v, k) => formatValue(v, unitSymbol, lines.find((l) => l.key === k)?.digits ?? digits)}
              />
            )}
          />
          {lines.map((l) => (
            <Line
              key={l.key}
              type={l.step ? "stepAfter" : "linear"}
              dataKey={l.key}
              name={l.name}
              stroke={`var(--color-${l.key})`}
              strokeWidth={l.faded ? 1.5 : 2}
              strokeOpacity={l.faded ? 0.45 : 1}
              strokeDasharray={l.dash ?? (l.dashed ? "4 3" : undefined)}
              dot={xFormat === "category" ? { r: 3, strokeWidth: 0, fill: `var(--color-${l.key})` } : false}
              activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }}
              connectNulls
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ChartContainer>
    </div>
  );
}
