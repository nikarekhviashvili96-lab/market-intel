"use client";

// SPEC-0007 panel 3: risk (annualised volatility, x) vs return (annualised, y); a holding's bubble grows with its
// weight; the portfolio and the blended benchmark are two extra, labelled points. Each point is labelled by name.
import { CartesianGrid, LabelList, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from "recharts";
import { ChartContainer, type ChartConfig } from "@/components/ui/chart";
import type { ScatterPoint } from "@/lib/wm/analytics";
import { pct as pctOf } from "./fmt";

const CONFIG: ChartConfig = {
  holding: { label: "Holdings (bubble = weight)", color: "var(--chart-1)" },
  portfolio: { label: "Portfolio", color: "var(--foreground)" },
  benchmark: { label: "Blended benchmark", color: "var(--chart-3)" },
};
const pct = (v: number) => pctOf(v, 1);
const AXIS_TICK = { fontSize: 12 };

export default function RiskReturn({ points }: { points: ScatterPoint[] }) {
  const rows = points.map((p) => ({ ...p, x: p.volatility, y: p.ret, z: p.kind === "holding" ? Math.max(p.weight, 2) : 6 }));
  const by = (kind: ScatterPoint["kind"]) => rows.filter((r) => r.kind === kind);
  return (
    <div className="flex flex-col gap-3" data-testid="scatter">
      <ul className="flex flex-wrap gap-x-4 gap-y-1 px-2 text-xs text-muted-foreground">
        {Object.entries(CONFIG).map(([k, c]) => (
          <li key={k} className="flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: c.color }} />
            {c.label}
          </li>
        ))}
      </ul>
      <ChartContainer config={CONFIG} className="h-72 sm:h-80">
        {/* top: the name above the highest point is drawn whole — its bubble's radius, 8 px and a line of 11 px (D-714) */}
        <ScatterChart margin={{ top: 36, right: 24, bottom: 8, left: 0 }}>
          <CartesianGrid />
          <XAxis type="number" dataKey="x" name="Volatility" tickFormatter={pct} tick={AXIS_TICK} tickLine={false} axisLine={false} domain={[0, "auto"]} />
          <YAxis type="number" dataKey="y" name="Return" tickFormatter={pct} tick={AXIS_TICK} tickLine={false} axisLine={false} width={52} />
          <ZAxis type="number" dataKey="z" range={[60, 900]} domain={[0, 100]} />
          <Tooltip
            cursor={{ strokeDasharray: "3 3" }}
            content={({ payload }) => {
              const p = payload?.[0]?.payload as (typeof rows)[number] | undefined;
              if (!p) return null;
              return (
                <div className="rounded-ctl border bg-card px-3 py-2 text-xs">
                  <div className="font-semibold">{p.label}</div>
                  <div>Return {pct(p.ret)} a year · volatility {pct(p.volatility)}</div>
                  {p.kind === "holding" ? <div>Weight {p.weight.toFixed(1)}%</div> : null}
                </div>
              );
            }}
          />
          {(["holding", "benchmark", "portfolio"] as const).map((kind) => (
            <Scatter
              key={kind}
              data={by(kind)}
              fill={CONFIG[kind].color}
              fillOpacity={kind === "holding" ? 0.55 : 1}
              stroke="var(--card)"
              strokeWidth={2}
              shape={kind === "holding" ? "circle" : "diamond"}
              isAnimationActive={false}
            >
              <LabelList dataKey="label" position="top" offset={8} style={{ fontSize: 11, fill: "var(--foreground)" }} />
            </Scatter>
          ))}
        </ScatterChart>
      </ChartContainer>
    </div>
  );
}
