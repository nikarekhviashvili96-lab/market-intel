"use client";

// shadcn/ui Chart, trimmed to what this site uses: a container that turns a series config into `--color-<key>` CSS
// variables and styles Recharts' axes and grid with the theme, plus the tooltip and legend contents. Recharts stays
// the chart engine (ADR-0100).
import * as React from "react";
import { ResponsiveContainer } from "recharts";
import { cn } from "@/lib/utils";

export type ChartConfig = Record<string, { label: string; color: string; dashed?: boolean; dash?: string }>;

const ChartContext = React.createContext<ChartConfig | null>(null);

function useChart(): ChartConfig {
  const config = React.useContext(ChartContext);
  if (!config) throw new Error("useChart must be used within a <ChartContainer />");
  return config;
}

function ChartContainer({
  config,
  className,
  children,
  initialDimension = { width: 343, height: 256 },
  ...props
}: React.ComponentProps<"div"> & {
  config: ChartConfig;
  children: React.ReactElement;
  initialDimension?: { width: number; height: number };
}) {
  const vars = Object.fromEntries(Object.entries(config).map(([key, c]) => [`--color-${key}`, c.color]));
  return (
    <ChartContext.Provider value={config}>
      <div
        data-slot="chart"
        style={vars as React.CSSProperties}
        className={cn(
          "w-full text-xs [&_.recharts-cartesian-axis-tick_text]:fill-muted-foreground [&_.recharts-cartesian-grid_line]:stroke-[var(--chart-grid)] [&_.recharts-curve.recharts-tooltip-cursor]:stroke-border [&_.recharts-rectangle.recharts-tooltip-cursor]:fill-muted [&_.recharts-surface]:outline-hidden [&_.recharts-wrapper]:outline-hidden",
          className,
        )}
        {...props}
      >
        <ResponsiveContainer width="100%" height="100%" initialDimension={initialDimension}>
          {children}
        </ResponsiveContainer>
      </div>
    </ChartContext.Provider>
  );
}

type TipItem = { dataKey?: unknown; name?: unknown; value?: unknown; color?: string };

/** The tooltip box: the period on top, then one row per series — its swatch, name and value, figures aligned. */
function ChartTooltipContent({
  active,
  payload,
  label,
  labelFormatter,
  valueFormatter,
}: {
  active?: boolean;
  payload?: readonly TipItem[];
  label?: unknown;
  labelFormatter: (label: unknown) => string;
  valueFormatter: (value: number, key: string) => string;
}) {
  const config = useChart();
  const rows = (payload ?? []).filter((p) => typeof p.value === "number");
  if (!active || rows.length === 0) return null;
  return (
    <div className="grid min-w-36 gap-1.5 rounded-lg border bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-lg">
      <div className="font-medium">{labelFormatter(label)}</div>
      {rows.map((p) => {
        const key = String(p.dataKey);
        return (
          <div key={key} className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-[2px]" style={{ background: config[key]?.color ?? p.color }} />
            <span className="text-muted-foreground">{config[key]?.label ?? String(p.name)}</span>
            <span className="ml-auto pl-3 font-medium tabular-nums text-foreground">
              {valueFormatter(Number(p.value), key)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/**
 * The legend: a short line per series (dashed for a dashed series), in the given order, in text colours. It sits in
 * the page above the chart, outside the chart's own context, so it takes the config directly.
 */
function ChartLegendContent({ config, keys, className }: { config: ChartConfig; keys: string[]; className?: string }) {
  return (
    <ul className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground", className)}>
      {keys.map((key) => (
        <li key={key} className="flex items-center gap-1.5">
          <svg width="16" height="8" aria-hidden="true" className="shrink-0">
            <line
              x1="0"
              y1="4"
              x2="16"
              y2="4"
              stroke={config[key].color}
              strokeWidth="2.5"
              strokeDasharray={config[key].dash ?? (config[key].dashed ? "4 3" : undefined)}
            />
          </svg>
          {config[key].label}
        </li>
      ))}
    </ul>
  );
}

export { ChartContainer, ChartLegendContent, ChartTooltipContent, useChart };
