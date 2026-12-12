// The News page's region switch (SPEC-0012 REQ-1207): one link per region in lib/news-regions.ts, the current one
// marked, each keeping the page's donut mode. A segmented control, not a chip row, so it reads as "which News" rather
// than as a filter of the list below; server-rendered links, so the region is in the address and works without script.
import Link from "next/link";
import { cn } from "@/lib/utils";

export default function RegionToggle({ regions }: { regions: { href: string; label: string; current: boolean }[] }) {
  return (
    <nav aria-label="Region">
      <ul className="inline-flex gap-1 rounded-lg border bg-muted p-1">
        {regions.map((r) => (
          <li key={r.href} className="flex">
            <Link
              href={r.href}
              scroll={false}
              aria-current={r.current ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 min-w-24 items-center justify-center rounded-md px-4 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground sm:min-h-9",
                "aria-[current=page]:bg-card aria-[current=page]:text-foreground aria-[current=page]:shadow-xs",
              )}
            >
              {r.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
