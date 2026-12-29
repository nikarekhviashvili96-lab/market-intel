"use client";

// SPEC-0008 REQ-809: sentiment over time on the digest page — two small charts over the last 30 digests (the newest
// version of each data date), every value an engine number stored with its digest. The third, the news' net score
// around zero, was taken off by the owner's order of 2026-12-28 (the score stays stored; it followed the tone of
// business headlines, not the market). What is left: the VIX level over our bands (calm < 15, normal 15–20, elevated
// 20–30, stress > 30 — the same convention as the card), and breadth (how many of the 13 daily tiles rose). One series
// per chart, so no legend; a tooltip on every mark; the same values as a table below for screen readers and print.
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceArea, Tooltip, XAxis, YAxis } from "recharts";
import type { ReactNode } from "react";
import { ChartContainer, type ChartConfig } from "@/components/ui/chart";

export type TrendPoint = { date: string; label: string; vix: number | null; up: number | null; total: number | null };

const AXIS = { fontSize: 11 };
/** The size a chart is drawn at before it has measured its card: it must fit a 375 px phone's card (375 less the
 *  page's and the card's padding), or the page scrolls sideways for a moment. */
const FIRST = { width: 296, height: 160 };
const config: ChartConfig = {
  vix: { label: "VIX", color: "var(--chart-1)" },
  up: { label: "Tiles up", color: "var(--bar-fill)" },
};

function Tip({ active, payload, unit }: { active?: boolean; payload?: { payload: TrendPoint; value: number }[]; unit: (p: TrendPoint) => string }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-md border bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-sm tabular-nums">
      <div className="font-medium">{p.label}</div>
      <div>{unit(p)}</div>
    </div>
  );
}

function Panel({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    // each chart is a card of its own (the owner's order of 2026-12-26): card fill, 1 px line, radius 14
    <figure className="flex min-w-0 flex-col gap-2 rounded-panel border bg-card p-[var(--card-pad)] sm:p-[var(--card-pad-wide)]">
      <figcaption className="flex flex-col gap-0.5">
        <span className="type-card-title">{title}</span>
        <span className="type-meta text-ink-3">{note}</span>
      </figcaption>
      {children}
    </figure>
  );
}

export default function DigestTrends({ points }: { points: TrendPoint[] }) {
  const vixMax = Math.max(40, ...points.map((p) => p.vix ?? 0));
  const total = Math.max(1, ...points.map((p) => p.total ?? 0));
  return (
    <div className="flex flex-col gap-3" data-testid="digest-trends">
      <div className="grid grid-cols-1 gap-[var(--card-gap)] lg:grid-cols-2">
        <Panel title="VIX" note="Close level; shaded bands are our convention: calm < 15 · normal 15–20 · elevated 20–30 · stress > 30">
          <ChartContainer config={config} className="h-40 w-full" initialDimension={FIRST} data-testid="trend-vix">
            <LineChart data={points} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
              <ReferenceArea y1={0} y2={15} fill="var(--up)" fillOpacity={0.08} ifOverflow="hidden" />
              <ReferenceArea y1={20} y2={30} fill="var(--warn)" fillOpacity={0.1} ifOverflow="hidden" />
              <ReferenceArea y1={30} y2={vixMax} fill="var(--down)" fillOpacity={0.1} ifOverflow="hidden" />
              <CartesianGrid vertical={false} />
              <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} minTickGap={12} />
              <YAxis domain={[0, vixMax]} ticks={[0, 15, 20, 30, vixMax > 40 ? Math.ceil(vixMax) : 40]} width={34} tick={AXIS} tickLine={false} axisLine={false} />
              <Tooltip cursor={{ strokeWidth: 1 }} content={<Tip unit={(p) => `VIX ${p.vix ?? "—"}`} />} />
              <Line
                dataKey="vix"
                stroke="var(--color-vix)"
                strokeWidth={2}
                dot={points.length <= 12 ? { r: 3, strokeWidth: 0, fill: "var(--color-vix)" } : false}
                activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }}
                connectNulls
                isAnimationActive={false}
              />
            </LineChart>
          </ChartContainer>
        </Panel>
        <Panel title="Breadth" note={`How many of the Overview's ${total} daily tiles rose on the day`}>
          <ChartContainer config={config} className="h-40 w-full" initialDimension={FIRST} data-testid="trend-breadth">
            <BarChart data={points} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} minTickGap={12} />
              <YAxis domain={[0, total]} ticks={[0, Math.round(total / 2), total]} width={34} tick={AXIS} tickLine={false} axisLine={false} />
              <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.5 }} content={<Tip unit={(p) => (p.up === null ? "—" : `${p.up} of ${p.total} up`)} />} />
              <Bar dataKey="up" fill="var(--color-up)" radius={[4, 4, 0, 0]} maxBarSize={14} isAnimationActive={false} />
            </BarChart>
          </ChartContainer>
        </Panel>
      </div>
      <details className="text-xs text-muted-foreground">
        <summary className="inline-flex min-h-11 cursor-pointer items-center">The same figures as a table</summary>
        <div className="overflow-x-auto">
          <table className="w-full text-left tabular-nums">
            <thead>
              <tr>
                <th className="py-1 pr-3 font-medium">Close</th>
                <th className="py-1 pr-3 font-medium">VIX</th>
                <th className="py-1 font-medium">Breadth</th>
              </tr>
            </thead>
            <tbody>
              {[...points].reverse().map((p) => (
                <tr key={p.date} className="border-t">
                  <td className="py-1 pr-3">{p.label}</td>
                  <td className="py-1 pr-3">{p.vix ?? "—"}</td>
                  <td className="py-1">{p.up === null ? "—" : `${p.up} of ${p.total} up`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
