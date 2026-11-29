// A figure's tile (SPEC-0002 REQ-105, SPEC-0003): title, latest value and date, stale mark, changes, 1-year sparkline.
import Link from "next/link";
import Sparkline from "./Sparkline";
import type { Tile } from "@/lib/overview";

export default function TileCard({ tile }: { tile: Tile }) {
  return (
    <Link
      href={tile.href}
      className="flex flex-col gap-1 rounded-md border border-line p-3 text-sm hover:border-accent"
      data-testid="tile"
    >
      <span className="font-medium leading-tight">{tile.title}</span>
      {tile.value === null ? (
        <span className="text-muted">{tile.note}</span>
      ) : (
        <>
          <span className="text-xl font-semibold tabular-nums">{tile.value}</span>
          <span className="text-xs text-muted">
            {tile.date}
            {tile.stale ? <span className="ml-1 text-warn">· stale</span> : null}
          </span>
          <span className="flex gap-3 text-xs tabular-nums">
            {tile.changes.map((c) => (
              <span key={c.label}>
                {c.label} {c.text}
              </span>
            ))}
          </span>
          <span className="flex items-center gap-2">
            <span className="text-[10px] uppercase tracking-wide text-muted">1Y</span>
            <Sparkline points={tile.spark} />
          </span>
        </>
      )}
    </Link>
  );
}
