// Reads every row of one ordered query although the data API answers at most PAGE rows per request (Supabase's
// default `max_rows`, supabase/config.toml). The first page asks for the exact row count as well; when there is more,
// the remaining pages are asked side by side instead of one after another (D-084, SPEC-0016 REQ-1606). No row is
// dropped: the pages are checked against the count, and a read that does not add up is repeated page by page.
export const PAGE = 1000;

export type PageAnswer<T> = { data: T[] | null; error: { message: string } | null; count?: number | null };

/** One page of the query: rows `from`..`to` in its fixed order; `counted` asks for the exact total too. */
export type AskPage<T> = (from: number, to: number, counted: boolean) => PromiseLike<PageAnswer<T>>;

function rowsOf<T>(answer: PageAnswer<T>, what: string): T[] {
  if (answer.error || !answer.data) throw new Error(`could not read ${what}: ${answer.error?.message ?? "no data"}`);
  return answer.data;
}

/** One page after another until a page comes back short — the way every read worked before the count was asked. */
async function readSerially<T>(ask: AskPage<T>, what: string, step: number): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += step) {
    const rows = rowsOf(await ask(from, from + step - 1, false), what);
    out.push(...rows);
    if (rows.length < step) return out;
  }
}

/** Every row of the query, in its order. `what` names the read in an error ("the observations"). */
export async function readAllRows<T>(ask: AskPage<T>, what: string, page: number = PAGE): Promise<T[]> {
  const first = await ask(0, page - 1, true);
  const rows = rowsOf(first, what);
  const total = first.count;
  if (typeof total !== "number") {
    // no count in the answer: nothing says how much is left, so go on page by page
    return rows.length < page ? rows : [...rows, ...(await readSerially((from, to, c) => ask(from + page, to + page, c), what, page))];
  }
  if (rows.length >= total) return rows;
  if (rows.length === 0) throw new Error(`could not read ${what}: the count says ${total} rows, the first page holds none`);
  // the server may answer fewer rows per request than asked for: its own page length is the step
  const step = rows.length;
  const starts: number[] = [];
  for (let from = step; from < total; from += step) starts.push(from);
  const rest = await Promise.all(starts.map((from) => ask(from, from + step - 1, false)));
  const out = [...rows];
  for (const answer of rest) out.push(...rowsOf(answer, what));
  // rows were added or removed while the pages were read: read again, one page after another
  return out.length === total ? out : readSerially(ask, what, step);
}

/** `items` in groups of at most `size`, in order. */
export function chunked<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += Math.max(1, size)) out.push(items.slice(i, i + Math.max(1, size)));
  return out;
}
