// Paging for News and the Radar (SPEC-0013 REQ-1314): 10 items a page, the page number in the address with every
// filter, and a numbered pager "← 1 2 3 … 9 →". Counts, chips and the donut use every matching item; only the list is
// cut into pages.

export const PAGE_SIZE = 10;

/** `?page=` → a page number from 1 to `pages`; anything else (missing, not a number, out of range) is the nearest. */
export function pageOf(asked: string | string[] | undefined, pages: number): number {
  const n = Number.parseInt(Array.isArray(asked) ? (asked[0] ?? "") : (asked ?? ""), 10);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(n, Math.max(pages, 1));
}

export function pageCount(total: number, size: number = PAGE_SIZE): number {
  return Math.max(1, Math.ceil(total / size));
}

/** The items on one page. */
export function pageSlice<T>(items: readonly T[], page: number, size: number = PAGE_SIZE): T[] {
  return items.slice((page - 1) * size, page * size);
}

/** The numbers a pager shows: always the first and the last, the current page with one on each side, and "…" for a
 *  gap of two or more (a gap of one shows that page instead). 1 … 4 5 6 … 12; 1 2 3 4 … 12; 1 … 9 10 11 12. */
export function pageList(page: number, pages: number): (number | "…")[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const keep = new Set([1, pages, page - 1, page, page + 1]);
  if (page <= 4) [2, 3, 4, 5].forEach((n) => keep.add(n));
  if (page >= pages - 3) [pages - 4, pages - 3, pages - 2, pages - 1].forEach((n) => keep.add(n));
  const shown = [...keep].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const out: (number | "…")[] = [];
  shown.forEach((n, i) => {
    const prev = shown[i - 1];
    if (prev !== undefined && n - prev === 2) out.push(prev + 1);
    else if (prev !== undefined && n - prev > 2) out.push("…");
    out.push(n);
  });
  return out;
}
