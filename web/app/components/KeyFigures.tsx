// A short row of key numbers (SPEC-0016 REQ-1632): the Overview's two country blocks. Each figure is a registry series
// built by the same buildTile as the full pages' tiles, so the numbers are the same. They stand inside the block's card
// (the owner's order of 2026-12-26), so a figure has no box of its own; they are economy figures, so a change is
// neutral grey with its arrow and sign ("because higher is not better there").
import Link from "next/link";
import { ChangeBadge } from "./TileCard";
import { Badge } from "@/components/ui/badge";
import { keepCase } from "@/lib/keep-case";
import type { Tile } from "@/lib/overview";
import { cn } from "@/lib/utils";

/** `columns`: the grid's columns (two on a phone, four from 1024 px unless given); `stale`: mark a figure whose newest
 *  value is older than its series usually is, as the Overview's tile does. */
export default function KeyFigures({
  tiles,
  label,
  columns = "grid-cols-2 lg:grid-cols-4",
  stale = false,
}: {
  tiles: Tile[];
  label: string;
  columns?: string;
  stale?: boolean;
}) {
  return (
    <ul aria-label={label} className={cn("grid gap-x-6 gap-y-4", columns)}>
      {tiles.map((t) => (
        <li key={t.key} data-testid="key-figure" data-figure={t.key} className="min-w-0">
          <Link href={t.href} className="flex min-h-11 min-w-0 flex-col gap-1 rounded-md hover:bg-hover/60 focus-visible:bg-hover/60" title={t.title}>
            {/* a long title takes a second line: on a phone nothing shows a cut title's `title` (D-714) */}
            <span className={cn("type-meta font-medium break-words text-ink-2", keepCase(t.title))}>{t.title}</span>
            {t.value === null ? (
              <span className="type-body text-ink-2">{t.note}</span>
            ) : (
              <>
                <span data-testid="key-value" className="text-[24px] leading-tight font-semibold tabular-nums">
                  {t.value}
                </span>
                <span className="type-meta flex flex-wrap items-center gap-x-2 gap-y-1 text-ink-3">
                  {t.date}
                  {stale && t.stale ? <Badge variant="warn">stale</Badge> : null}
                </span>
                {t.changes[0] ? (
                  <span className="type-meta tabular-nums">
                    <ChangeBadge change={t.changes[0]} tone="neutral" />
                  </span>
                ) : null}
              </>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}
