// A figure's tile (SPEC-0002 REQ-105, SPEC-0003; the KPI tile of DESIGN.md section 5): title, latest value and its period,
// stale mark, the two changes (arrow and signed value, up, down or grey) and a 1-year sparkline. The whole tile opens
// the series' chart. Every tile has the same fixed height (D-039, owner 2026-12-08): a long title is cut to one line and
// shown whole on hover. Light: no box, a 1 px strong top line, a serif value. Dark: a 1 px box with a 10 px radius and a
// mono value.
import Link from "next/link";
import { TickerLogo } from "./Logo";
import Sparkline from "./Sparkline";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { keepCase } from "@/lib/keep-case";
import type { Change, Tile } from "@/lib/overview";
import { cn } from "@/lib/utils";

const VARIANT = { 1: "up", 0: "flat", [-1]: "down" } as const;
const ARROW = { 1: "▲", 0: "", [-1]: "▼" } as const;

/** A change: its label, then the signed value with an arrow (▲ ▼ at 0.75em) in the up or down colour; zero is grey. */
export function ChangeBadge({ change }: { change: Change }) {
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
      <Badge variant={change.sign === null ? "flat" : VARIANT[change.sign]}>
        {change.sign === 1 || change.sign === -1 ? (
          <span aria-hidden="true" className="text-[0.75em]">
            {ARROW[change.sign]}
          </span>
        ) : null}
        {change.text}
      </Badge>
    </span>
  );
}

export default function TileCard({ tile }: { tile: Tile }) {
  return (
    <Link
      href={tile.href}
      data-testid="tile"
      title={tile.title}
      className="group flex h-44 min-w-0 flex-col gap-1.5 overflow-hidden border-t border-t-[var(--rule-strong)] bg-transparent px-0 pt-3 pb-3 text-card-foreground transition-colors hover:bg-hover/60 focus-visible:bg-hover/60 dark:rounded-panel dark:border dark:bg-card dark:p-4 dark:hover:border-[var(--ctl-border-hover)]"
    >
      <span className="flex min-w-0 items-start justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          {tile.ticker ? <TickerLogo ticker={tile.ticker} profile={tile.logo} size={20} /> : null}
          <span
            className={cn(
              "truncate text-xs leading-snug font-semibold text-ink-2 group-hover:text-foreground dark:text-[11px] dark:font-normal dark:tracking-[0.04em] dark:text-ink-3 dark:uppercase",
              keepCase(tile.title),
            )}
          >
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
            <span data-testid="tile-value" className="font-serif text-[34px] leading-none font-semibold tracking-tight tabular-nums dark:text-[22px] dark:font-bold">
              {tile.value}
            </span>
            <span className="truncate text-xs text-ink-3">{tile.date}</span>
          </span>
          <span className="flex flex-wrap gap-x-2 gap-y-1 text-xs tabular-nums">
            {tile.changes.map((c) => (
              <ChangeBadge key={c.label} change={c} />
            ))}
          </span>
          <span className="mt-auto flex items-end gap-2 pt-1">
            <span className="pb-0.5 text-[10px] font-medium tracking-wider text-ink-3 uppercase">1Y</span>
            <Sparkline points={tile.spark} />
          </span>
        </>
      )}
    </Link>
  );
}
