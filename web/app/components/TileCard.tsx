// A figure's tile on the Markets overview (SPEC-0002 REQ-105, SPEC-0003): title, latest value and its period, stale
// mark, the two changes (arrow and signed value) and a 1-year sparkline. The whole tile opens the series' chart. Every
// tile has the same fixed height (D-039, owner 2026-12-08): a long title is cut to one line and shown whole on hover.
// The look is the card of the owner's order of 2026-12-26 (components/CardBlock.tsx), the same in both themes: card
// fill, a 1 px line on all four sides, radius 14, the figure at 30/600. The colour of a change follows the order's
// rule: "green and red only for prices of things one can own (stocks, funds, gold, portfolio). Economy figures and
// exchange rates are neutral grey with their sign" — a tile with a ticker is a fund or a stock; every other tile (a
// rate, an index of fear, an economy figure) is neutral.
import Link from "next/link";
import { CARD } from "./CardBlock";
import type { FigureTone } from "./Figure";
import { TickerLogo } from "./Logo";
import Sparkline from "./Sparkline";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { keepCase } from "@/lib/keep-case";
import type { Change, Tile } from "@/lib/overview";
import { cn } from "@/lib/utils";

const VARIANT = { 1: "up", 0: "flat", [-1]: "down" } as const;
const ARROW = { 1: "▲", 0: "", [-1]: "▼" } as const;

/** A change: its label, then the signed value with an arrow (▲ ▼ at 0.75em). `tone` "owned": the up or down colour,
 *  for the price of a thing one can own; "neutral" (an economy figure, a rate): grey whatever the sign — the arrow and
 *  the sign say which way it went. Zero is grey in both. */
export function ChangeBadge({ change, tone = "neutral" }: { change: Change; tone?: FigureTone }) {
  return (
    <span className="flex items-center gap-1.5" data-testid="tile-change" data-tone={tone}>
      {change.short ? (
        <span className="text-ink-2">
          <span className="sm:hidden">{change.short}</span>
          <span className="hidden sm:inline">{change.label}</span>
        </span>
      ) : (
        <span className="text-ink-2">{change.label}</span>
      )}
      <Badge variant={change.sign === null || tone === "neutral" ? "flat" : VARIANT[change.sign]}>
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

/** What a tile's change is the change of: the price of a thing one can own, or not. */
export const toneOf = (tile: Tile): FigureTone => (tile.ticker ? "owned" : "neutral");

/** `roomy`: a tile that is at least the fixed height and grows with what it holds: a long title takes a second line
 *  (D-132), and the date goes under the value when the two do not fit one row. Every other tile keeps the fixed height
 *  (D-039). */
export default function TileCard({ tile, roomy = false }: { tile: Tile; roomy?: boolean }) {
  // a value alone (a forecast has no change and no 1-year line) has no fixed height
  const alone = tile.value !== null && tile.changes.length === 0 && tile.spark.length === 0;
  // such a tile, like a roomy one, puts its date under the value when the two do not fit one row
  const wraps = roomy || alone;
  const tone = toneOf(tile);
  return (
    <Link
      href={tile.href}
      data-testid="tile"
      data-tone={tone}
      title={tile.title}
      className={cn(
        CARD,
        "group flex flex-col gap-1.5 overflow-hidden transition-colors [--spark-surface:var(--card)] hover:bg-hover/60 focus-visible:bg-hover/60",
        // a value alone takes the room it needs, not an empty box
        roomy ? "min-h-48 flex-1" : alone ? "" : "h-48",
      )}
    >
      <span className="flex min-w-0 items-start justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          {tile.ticker ? <TickerLogo ticker={tile.ticker} profile={tile.logo} size={20} /> : null}
          <span data-testid="tile-title" className={cn(roomy ? "min-w-0 break-words" : "truncate", "type-meta font-medium text-ink-2 group-hover:text-foreground", keepCase(tile.title))}>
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
        <span className="type-body mt-auto text-ink-2">{tile.note}</span>
      ) : (
        <>
          <span className={cn("flex items-baseline justify-between", wraps ? "flex-wrap gap-x-2 gap-y-1" : "gap-2")}>
            <span data-testid="tile-value" className="type-figure tabular-nums">
              {tile.value}
            </span>
            <span data-testid="tile-date" className={cn("type-meta text-ink-3", wraps ? "whitespace-nowrap" : "truncate")}>
              {tile.date}
            </span>
          </span>
          <span className="type-meta flex flex-wrap gap-x-2 gap-y-1 tabular-nums">
            {tile.changes.map((c) => (
              <ChangeBadge key={c.label} change={c} tone={tone} />
            ))}
          </span>
          {tile.spark.length ? (
            <span className="mt-auto flex items-end gap-2 pt-1">
              <span className="pb-0.5 text-[11px] font-medium tracking-wider text-ink-3 uppercase">1Y</span>
              <Sparkline points={tile.spark} neutral={tone === "neutral"} />
            </span>
          ) : null}
        </>
      )}
    </Link>
  );
}
