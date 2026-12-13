// A short row of key numbers (SPEC-0016 REQ-1632): the Overview's blocks, and the strip at the top of US Economy. Each
// figure is a registry series built by the same buildTile as the full pages' tiles, so the numbers are the same.
import Link from "next/link";
import { ChangeBadge } from "./TileCard";
import { keepCase } from "@/lib/keep-case";
import type { Tile } from "@/lib/overview";
import { cn } from "@/lib/utils";

export default function KeyFigures({ tiles, label }: { tiles: Tile[]; label: string }) {
  return (
    <ul aria-label={label} className="grid grid-cols-2 gap-x-4 gap-y-4 lg:grid-cols-4">
      {tiles.map((t) => (
        <li
          key={t.key}
          data-testid="key-figure"
          data-figure={t.key}
          className="min-w-0 border-t border-t-[var(--rule-strong)] pt-2 dark:rounded-panel dark:border dark:bg-card dark:p-3"
        >
          <Link href={t.href} className="flex min-w-0 flex-col gap-1" title={t.title}>
            <span
              className={cn(
                "truncate text-xs font-semibold text-ink-2 dark:text-[11px] dark:font-normal dark:tracking-[0.04em] dark:text-ink-3 dark:uppercase",
                keepCase(t.title),
              )}
            >
              {t.title}
            </span>
            {t.value === null ? (
              <span className="text-sm text-muted-foreground">{t.note}</span>
            ) : (
              <>
                <span data-testid="key-value" className="font-serif text-[28px] leading-none font-semibold tabular-nums dark:text-[20px] dark:font-bold">
                  {t.value}
                </span>
                <span className="text-xs text-ink-3">{t.date}</span>
                {t.changes[0] ? (
                  <span className="text-xs tabular-nums">
                    <ChangeBadge change={t.changes[0]} />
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
