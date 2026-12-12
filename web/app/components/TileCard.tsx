// A figure's tile (SPEC-0002 REQ-105, SPEC-0003): title, latest value and its period, stale mark, the two changes
// (green up, red down, grey flat) and a 1-year sparkline. The whole tile opens the series' chart. Every tile has the
// same fixed height (D-039, owner 2026-12-08): a long title is cut to one line and shown whole on hover.
import Link from "next/link";
import { TickerLogo } from "./Logo";
import Sparkline from "./Sparkline";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Change, Tile } from "@/lib/overview";

const VARIANT = { 1: "up", 0: "flat", [-1]: "down" } as const;

function ChangeBadge({ change }: { change: Change }) {
  return (
    <span className="flex items-center gap-1.5">
      {change.short ? (
        <span className="text-muted-foreground">
          <span className="sm:hidden">{change.short}</span>
          <span className="hidden sm:inline">{change.label}</span>
        </span>
      ) : (
        <span className="text-muted-foreground">{change.label}</span>
      )}
      <Badge variant={change.sign === null ? "flat" : VARIANT[change.sign]}>{change.text}</Badge>
    </span>
  );
}

export default function TileCard({ tile }: { tile: Tile }) {
  return (
    <Link
      href={tile.href}
      data-testid="tile"
      title={tile.title}
      className="group flex h-44 min-w-0 flex-col gap-1.5 overflow-hidden rounded-xl border bg-card p-4 text-card-foreground shadow-xs transition-colors hover:border-primary/50 focus-visible:border-primary"
    >
      <span className="flex min-w-0 items-start justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          {tile.ticker ? <TickerLogo ticker={tile.ticker} profile={tile.logo} size={20} /> : null}
          <span className="truncate text-sm leading-snug font-medium text-muted-foreground group-hover:text-foreground">
            {tile.title}
          </span>
        </span>
        {tile.stale ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Badge variant="warn" tabIndex={-1}>
                stale
              </Badge>
            </TooltipTrigger>
            <TooltipContent>The newest value is older than this series usually is. Open the chart for details.</TooltipContent>
          </Tooltip>
        ) : null}
      </span>
      {tile.value === null ? (
        <span className="mt-auto text-sm text-muted-foreground">{tile.note}</span>
      ) : (
        <>
          <span className="flex items-baseline justify-between gap-2">
            <span className="text-2xl font-semibold tracking-tight tabular-nums">{tile.value}</span>
            <span className="truncate text-xs text-muted-foreground">{tile.date}</span>
          </span>
          <span className="flex flex-wrap gap-x-2 gap-y-1 text-xs tabular-nums">
            {tile.changes.map((c) => (
              <ChangeBadge key={c.label} change={c} />
            ))}
          </span>
          <span className="mt-auto flex items-end gap-2 pt-1">
            <span className="pb-0.5 text-[10px] font-medium tracking-wider text-muted-foreground uppercase">1Y</span>
            <Sparkline points={tile.spark} />
          </span>
        </>
      )}
    </Link>
  );
}
