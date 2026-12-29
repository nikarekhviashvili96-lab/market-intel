// A figure of a country page, in the look of the owner's order of 2026-12-26 (design/OWNER-ORDER-2026-12-26.md):
// "Row 1: four key figures side by side, small line beside the figure, the change in one line of words", and
// "Economy figures and exchange rates are neutral grey with their sign, because higher is not better there" — so a
// change here is never green or red: its arrow and its sign say which way it went, in the grey of the text around it,
// and the 1-year line has no coloured dot. It shows everything the tile it replaces showed (components/TileCard.tsx):
// the title, the "stale" mark, the value, its period, every change and the 1-year line; the whole figure opens the
// series' page. Two sizes: a card of the key line, and a row inside a card (rows are parted by the card's 1 px line).
import Link from "next/link";
import { CARD } from "./CardBlock";
import { changeTone, type FigureTone } from "./Figure";
import Sparkline from "./Sparkline";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { keepCase } from "@/lib/keep-case";
import type { Change, Tile } from "@/lib/overview";
import { cn } from "@/lib/utils";

const ARROW = { 1: "▲", 0: "", [-1]: "▼" } as const;

/** A change in words: its label, then an arrow and the signed value — in neutral grey whatever the sign. On a narrow phone
 *  the value may move under its label: the arrow is drawn in the font of the device, and some are wider than ours. */
function NeutralChange({ change, tone }: { change: Change; tone: FigureTone }) {
  const sign = change.sign ?? 0;
  return (
    <span data-testid="economy-change" data-sign={sign} data-tone={tone} className="inline-flex max-w-full flex-wrap items-baseline gap-x-1">
      <span className="whitespace-nowrap text-ink-3">
        {change.short ? (
          <>
            <span className="sm:hidden">{change.short}</span>
            <span className="hidden sm:inline">{change.label}</span>
          </>
        ) : (
          change.label
        )}
      </span>
      <span className={cn("inline-flex items-baseline gap-1 font-medium whitespace-nowrap tabular-nums", changeTone(tone, sign))}>
        {sign !== 0 ? (
          <span aria-hidden="true" className="text-[0.75em]">
            {ARROW[sign]}
          </span>
        ) : null}
        {change.text}
      </span>
    </span>
  );
}

/** What a figure holds, in the order a reader of the page's text meets it: title, "stale", value, period, changes,
 *  the 1-year line. On screen the line stands beside the value from 640 px, under the changes on a phone.
 *  `first`: only the first change (the short row of key figures showed one). */
function Body({ tile, size, first, tone = "neutral" }: { tile: Tile; size: "card" | "row"; first: boolean; tone?: FigureTone }) {
  const changes = first ? tile.changes.slice(0, 1) : tile.changes;
  return (
    <>
      <span className="col-span-2 flex min-w-0 items-start justify-between gap-2">
        <span data-testid="tile-title" className={cn("type-meta min-w-0 font-medium break-words text-ink-2", keepCase(tile.title))}>
          {tile.title}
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
        <span className="type-body col-span-2 text-muted-foreground">{tile.note}</span>
      ) : (
        <>
          <span className="col-span-2 flex min-w-0 flex-col gap-0.5 sm:col-span-1 sm:col-start-1">
            <span data-testid="tile-value" className={cn("min-w-0 tabular-nums text-foreground", size === "card" ? "text-[24px] leading-tight font-semibold sm:type-figure" : "text-[20px] leading-tight font-semibold")}>
              {tile.value}
            </span>
            <span data-testid="tile-date" className="type-meta text-ink-3">
              {tile.date}
            </span>
          </span>
          {changes.length ? (
            <span data-testid="economy-changes" className="type-meta col-span-2 flex flex-wrap gap-x-3 gap-y-0.5">
              {changes.map((c) => (
                <NeutralChange key={c.label} change={c} tone={tone} />
              ))}
            </span>
          ) : null}
          {tile.spark.length ? (
            <span className="col-span-2 flex items-end gap-2 sm:col-span-1 sm:col-start-2 sm:row-start-2 sm:w-24 sm:self-end">
              {first ? null : <span className="pb-0.5 text-[11px] font-medium tracking-wider text-ink-3 uppercase">1Y</span>}
              <Sparkline points={tile.spark} neutral />
            </span>
          ) : null}
        </>
      )}
    </>
  );
}

const GRID = "grid min-w-0 grid-cols-[minmax(0,1fr)_auto] content-start gap-x-3 gap-y-1.5 transition-colors";

/** A key figure: a card of its own. `first`: with its first change only, and no "1Y" beside the line. */
export function FigureCard({ tile, first = false }: { tile: Tile; first?: boolean }) {
  return (
    <Link href={tile.href} data-testid="tile" title={tile.title} className={cn(CARD, GRID, "h-full max-sm:p-4 hover:bg-hover/60 focus-visible:bg-hover/60")}>
      <Body tile={tile} size="card" first={first} />
    </Link>
  );
}

/** A figure as a row inside a card. `tone` "owned": the return of something one can own (a fund's portfolio) — its
 *  changes are green or red, with the same arrow and sign ("green and red only for prices of things one can own"). */
export function FigureRow({ tile, tone = "neutral" }: { tile: Tile; tone?: FigureTone }) {
  return (
    <Link href={tile.href} data-testid="tile" data-tone={tone} title={tile.title} className={cn(GRID, "min-h-11 hover:bg-hover/60 focus-visible:bg-hover/60")}>
      <Body tile={tile} size="row" first={false} tone={tone} />
    </Link>
  );
}
