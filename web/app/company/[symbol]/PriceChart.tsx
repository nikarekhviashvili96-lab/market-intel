"use client";

// The company page's price chart (SPEC-0011 REQ-1112): eight range tabs, each showing its return, the previous close as
// a dashed line on 1D, and the listing's own currency with a USD toggle (official rates; shown only when a rate is
// stored). One series, one axis, a thin line (the dataviz skill's mark specs); the tooltip gives the time and price.
import { useMemo } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { localMoney } from "@/lib/fx";
import { signedPctOf, signOfChange } from "@/lib/company/format";
import type { ChartData, RangeKey } from "@/lib/company/ranges";
import { useUrlChoice } from "@/lib/use-url-state";
import { cn } from "@/lib/utils";

const CONFIG: ChartConfig = { v: { label: "Price", color: "var(--chart-1)" } };
const AXIS_TICK = { fontSize: 12 };

const timeFmt = (tz: string) => new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: tz });
const dayFmt = (tz: string) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: tz });
const monthFmt = new Intl.DateTimeFormat("en-US", { month: "short", year: "2-digit", timeZone: "UTC" });
const yearFmt = new Intl.DateTimeFormat("en-US", { year: "numeric", timeZone: "UTC" });
const fullFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

function safeTz(tz: string | null): string {
  if (!tz) return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return "UTC";
  }
}

export default function PriceChart({ chart, timeZone, isIndex }: { chart: ChartData; timeZone: string | null; isIndex: boolean }) {
  // range and currency are in the address (?range=1Y&ccy=usd; SPEC-0016 REQ-1621), replacing the current entry
  const [range, setRange] = useUrlChoice<RangeKey>("range", chart.ranges.map((x) => x.key), "1D");
  const hasUsd = !isIndex && chart.currency !== "USD" && (chart.series.daily.usd?.length ?? 0) > 0;
  const [money, setMoney] = useUrlChoice<"local" | "usd">("ccy", ["local", "usd"], "local");
  const usd = hasUsd && money === "usd";
  const ccy = usd ? "USD" : chart.currency;
  const tz = safeTz(timeZone);
  const r = chart.ranges.find((x) => x.key === range)!;

  const rows = useMemo(() => {
    const s = chart.series[r.series];
    const pts = (usd ? s.usd : s.local) ?? [];
    return pts.filter((p) => p.t >= r.from).map((p, i) => ({ i, t: p.t, v: p.v }));
  }, [chart, r, usd]);

  const level = (v: number) => (isIndex ? v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : localMoney(v, ccy));
  const intraday = r.series === "1d" || r.series === "5d";
  const tickText = (t: number) => {
    if (r.series === "1d") return timeFmt(tz).format(t);
    if (r.series === "5d") return dayFmt(tz).format(t);
    if (r.series === "monthly" || range === "5Y") return yearFmt.format(t);
    return monthFmt.format(t);
  };
  const tipText = (t: number) => (intraday ? `${dayFmt(tz).format(t)}, ${timeFmt(tz).format(t)}` : fullFmt.format(t));
  const ticks = rows.length > 1 ? [0, 1, 2, 3, 4].map((k) => Math.round((k * (rows.length - 1)) / 4)) : [];
  const values = rows.map((x) => x.v);
  const prevClose = range === "1D" ? (usd ? r.usdBase : r.base) : null;
  const lo = Math.min(...values, ...(prevClose !== null ? [prevClose] : []));
  const hi = Math.max(...values, ...(prevClose !== null ? [prevClose] : []));
  const pad = (hi - lo) * 0.08 || hi * 0.01 || 1;
  const ret = usd ? r.usdRet : r.ret;

  return (
    // on a computer the chart takes the height its row has (the taller Key statistics stand beside it), as the country
    // template's line chart does: "No large empty areas"
    <div className="flex flex-col gap-3 lg:flex-1" data-testid="price-chart">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Range" className="grid w-full grid-cols-4 gap-1 sm:flex sm:w-auto sm:gap-0">
          {chart.ranges.map((x) => {
            const rr = usd ? x.usdRet : x.ret;
            const sign = signOfChange(rr);
            return (
              <button
                key={x.key}
                type="button"
                aria-pressed={x.key === range}
                onClick={() => setRange(x.key)}
                data-testid={`range-${x.key}`}
                className={cn(
                  "flex min-h-11 min-w-12 shrink-0 flex-col items-center justify-center rounded-ctl px-2 text-xs transition-colors hover:bg-hover",
                  x.key === range ? "bg-hover font-semibold text-foreground" : "text-muted-foreground",
                )}
              >
                <span>{x.key}</span>
                <span className={cn("tabular-nums", !isIndex && sign === 1 && "text-[var(--up)]", !isIndex && sign === -1 && "text-[var(--down-text)]")}>{signedPctOf(rr)}</span>
              </button>
            );
          })}
        </div>
        {hasUsd ? (
          <div role="group" aria-label="Currency" className="flex rounded-ctl border p-0.5 text-xs">
            {[chart.currency, "USD"].map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={(c === "USD") === usd}
                onClick={() => setMoney(c === "USD" ? "usd" : "local")}
                className={cn("min-h-11 min-w-12 rounded px-2 font-medium", (c === "USD") === usd ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-hover")}
              >
                {c}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <p className="sr-only" aria-live="polite">
        {range}: {signedPctOf(ret)}{usd ? " in US dollars" : ""}.
      </p>
      {rows.length > 1 ? (
        <ChartContainer config={CONFIG} className="h-60 sm:h-80 lg:h-auto lg:min-h-80 lg:flex-1" role="img" aria-label={`Price chart, ${range}, ${signedPctOf(ret)}`}>
          <LineChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="i" type="number" domain={[0, Math.max(rows.length - 1, 1)]} ticks={ticks} tickFormatter={(i: number) => tickText(rows[i]?.t ?? 0)} tick={AXIS_TICK} tickLine={false} axisLine={false} tickMargin={8} />
            <YAxis
              domain={[lo - pad, hi + pad]}
              tickFormatter={(v: number) => (isIndex ? v.toLocaleString("en-US", { maximumFractionDigits: 0 }) : localMoney(v, ccy).replace(/\.\d+$/, ""))}
              width={64}
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              tickCount={5}
            />
            {prevClose !== null ? (
              <ReferenceLine
                y={prevClose}
                stroke="var(--muted-foreground)"
                strokeDasharray="4 4"
                strokeOpacity={0.8}
                label={{ value: `Prev close ${level(prevClose)}`, position: "insideTopLeft", fill: "var(--muted-foreground)", fontSize: 11 }}
              />
            ) : null}
            <Tooltip
              cursor={{ strokeWidth: 1 }}
              content={({ active, payload }) => (
                <ChartTooltipContent
                  active={active}
                  payload={payload}
                  label={payload?.[0] ? (payload[0].payload as { t: number }).t : undefined}
                  labelFormatter={(l) => tipText(Number(l))}
                  valueFormatter={(v) => level(v)}
                />
              )}
            />
            <Line type="linear" dataKey="v" name="Price" stroke="var(--color-v)" strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }} isAnimationActive={false} />
          </LineChart>
        </ChartContainer>
      ) : (
        <p className="flex h-60 items-center justify-center text-sm text-muted-foreground sm:h-80">No prices for this range from Yahoo.</p>
      )}
    </div>
  );
}
