"use client";

// Payroll change as bars and the unemployment rate as a line (SPEC-0002 REQ-106), drawn as two panels on one time
// axis — one scale per panel, never two y-scales on one chart. On the shadcn/ui chart wrapper over Recharts.
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { roundTicks } from "@/lib/chart-math";
import { formatTick, formatValue, trueMinus } from "@/lib/format";
import { timeTicksOf, toTime } from "@/lib/time-axis";
import { useMaxTimeTicks } from "@/lib/use-narrow";

type Side = { key: string; name: string; unitSymbol: string; color: string; digits?: number };
type Props = { data: Record<string, string | number | null>[]; xKey: string; bars: Side; line: Side; testId?: string };

const tipDate = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
const HALF_MONTH = 15 * 86_400_000; // room for the first and last bar
const AXIS_TICK = { fontSize: 12 };

function ticksOf(data: Props["data"], key: string, withZero: boolean): number[] {
  const v = data.map((r) => r[key]).filter((x): x is number => typeof x === "number");
  if (v.length === 0) return [0, 1];
  return roundTicks(Math.min(...v, ...(withZero ? [0] : [])), Math.max(...v, ...(withZero ? [0] : [])));
}

const thousands = (v: number) => trueMinus(`${Math.round(v).toLocaleString("en-US")}K`);

export default function BarsLineChart({ data, xKey, bars, line, testId }: Props) {
  const left = ticksOf(data, bars.key, true);
  const right = ticksOf(data, line.key, false);
  // a real time scale (lib/time-axis.ts): ticks on Jan 1, one label per year; both panels share it
  const maxTicks = useMaxTimeTicks();
  const time = timeTicksOf(data.map((r) => String(r[xKey])), maxTicks);
  const domain: [number, number] = [time.domain[0] - HALF_MONTH, time.domain[1] + HALF_MONTH];
  const rows = data.map((r) => ({ ...r, __t: toTime(String(r[xKey])) }));
  const config: ChartConfig = {
    [bars.key]: { label: bars.name, color: bars.color },
    [line.key]: { label: line.name, color: line.color },
  };
  const xAxis = (show: boolean) => (
    <XAxis
      dataKey="__t"
      type="number"
      scale="time"
      domain={domain}
      ticks={time.ticks}
      interval={0}
      tickFormatter={time.format}
      tick={show ? AXIS_TICK : false}
      height={show ? 30 : 4}
      tickLine={false}
      axisLine={false}
      tickMargin={8}
    />
  );
  const tip = (key: string) => (
    <Tooltip
      cursor={key === bars.key ? { fillOpacity: 0.6 } : { strokeWidth: 1 }}
      content={({ active, payload, label }) => (
        <ChartTooltipContent
          active={active}
          payload={payload}
          label={label}
          labelFormatter={(l) => tipDate.format(new Date(Number(l)))}
          valueFormatter={(v) => (key === bars.key ? thousands(v) : formatValue(v, line.unitSymbol, line.digits ?? 2))}
        />
      )}
    />
  );
  return (
    <div className="flex flex-col gap-1" data-testid={testId}>
      <p className="px-2 text-xs font-medium text-muted-foreground">{bars.name}, thousands</p>
      <ChartContainer config={config} className="h-40 sm:h-48">
        <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} syncId={testId}>
          <CartesianGrid vertical={false} />
          {xAxis(false)}
          <YAxis
            ticks={left}
            domain={[left[0], left[left.length - 1]]}
            interval={0}
            width={52}
            tickFormatter={(v: number) => `${formatTick(v, "", left)}K`}
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
          />
          <ReferenceLine y={0} stroke="var(--muted-foreground)" strokeOpacity={0.5} />
          {tip(bars.key)}
          <Bar dataKey={bars.key} name={bars.name} fill={`var(--color-${bars.key})`} radius={[2, 2, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ChartContainer>
      <p className="mt-2 px-2 text-xs font-medium text-muted-foreground">{line.name}, %</p>
      <ChartContainer config={config} className="h-36 sm:h-40">
        <LineChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} syncId={testId}>
          <CartesianGrid vertical={false} />
          {xAxis(true)}
          <YAxis
            ticks={right}
            domain={[right[0], right[right.length - 1]]}
            interval={0}
            width={52}
            tickFormatter={(v: number) => formatTick(v, line.unitSymbol, right)}
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
          />
          {tip(line.key)}
          <Line
            type="linear"
            dataKey={line.key}
            name={line.name}
            stroke={`var(--color-${line.key})`}
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }}
            connectNulls
            isAnimationActive={false}
          />
        </LineChart>
      </ChartContainer>
    </div>
  );
}
