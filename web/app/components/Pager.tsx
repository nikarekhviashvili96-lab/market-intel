// The numbered pager of News and the Radar (SPEC-0013 REQ-1314): "← 1 2 3 … 9 →", each a link that keeps every filter,
// the current page marked. Server-rendered links, so it works without script; 44-pixel targets on a phone.
import Link from "next/link";
import { pageList } from "@/lib/pager";
import { cn } from "@/lib/utils";

const CELL =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-2 text-sm tabular-nums sm:min-h-9 sm:min-w-9";

export default function Pager({ page, pages, href, total, size }: { page: number; pages: number; href: (page: number) => string; total: number; size: number }) {
  if (pages <= 1) return null;
  const first = (page - 1) * size + 1;
  const last = Math.min(page * size, total);
  return (
    <nav aria-label="Pages" className="flex flex-col items-center gap-2">
      <ul className="flex flex-wrap items-center justify-center gap-1">
        <li>
          {page > 1 ? (
            <Link href={href(page - 1)} scroll={false} className={cn(CELL, "text-muted-foreground hover:bg-muted hover:text-foreground")} aria-label="Previous page">
              ←
            </Link>
          ) : (
            <span className={cn(CELL, "text-muted-foreground/50")} aria-hidden="true">
              ←
            </span>
          )}
        </li>
        {pageList(page, pages).map((n, i) =>
          n === "…" ? (
            <li key={`gap-${i}`} aria-hidden="true" className={cn(CELL, "min-w-6 text-muted-foreground")}>
              …
            </li>
          ) : (
            <li key={n}>
              <Link
                href={href(n)}
                scroll={false}
                aria-label={`Page ${n}`}
                aria-current={n === page ? "page" : undefined}
                className={cn(
                  CELL,
                  "text-muted-foreground hover:bg-muted hover:text-foreground",
                  "aria-[current=page]:bg-primary aria-[current=page]:font-semibold aria-[current=page]:text-primary-foreground",
                )}
              >
                {n}
              </Link>
            </li>
          ),
        )}
        <li>
          {page < pages ? (
            <Link href={href(page + 1)} scroll={false} className={cn(CELL, "text-muted-foreground hover:bg-muted hover:text-foreground")} aria-label="Next page">
              →
            </Link>
          ) : (
            <span className={cn(CELL, "text-muted-foreground/50")} aria-hidden="true">
              →
            </span>
          )}
        </li>
      </ul>
      <p className="text-xs text-muted-foreground tabular-nums">
        {first}–{last} of {total}
      </p>
    </nav>
  );
}
