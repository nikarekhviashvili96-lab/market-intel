// The newest stored close of a company's ticker, with its day (the owner's order of 2027-01-01, D-783): the one place Companies reads
// "today's price" from. A company's stored measures keep the close of the day the Companies job last read the company, so a price taken
// from them is as old as that reading; the daily closes themselves are stored every trading day (markets.price_basis_latest: the newest
// word on each day). The close goes on as the database writes it, a text: nothing is rounded here.
//
// The job's own rule (ingest/companies/store.py, `close`): the newest day of the ticker's own price series, in US dollars.
// One rule is added for a read that is newer than the figures it meets: a raw close after a share split never stands beside a count of
// shares from before that split. Where a split lies after the day of the last stored count and up to the newest close, the close is the
// last one BEFORE that split, with its own day.
import type { SupabaseClient } from "@supabase/supabase-js";
import { readAllRows } from "@/lib/paged";

export type NewestClose = { close: string; day: string };
/** `counted`: the day of the company's last stored count of shares; null where no count meets the close. */
export type Priced = { ticker: string | null; counted: string | null };

/** The characters of a registered ticker (lib/load-portfolio.ts): the only text that goes into a filter of the prices. */
export const TICKER = /^[A-Za-z0-9.^=_-]{1,20}$/;
/** A close is stored after every US trading day: the newest one of a living series lies within these days, holidays included. */
const NEWEST_WITHIN_DAYS = 14;
const DAY_MS = 86_400_000;
const before = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) - days * DAY_MS).toISOString().slice(0, 10);

type Row = { series_id: string; observation_date: string; raw_close: string | number; split_ratio?: string | number };
const COLUMNS = "series_id, observation_date, raw_close::text, split_ratio::text";
const view = (supabase: SupabaseClient) => supabase.schema("markets").from("price_basis_latest");
const newestOf = (rows: readonly Row[]): Row | undefined => [...rows].sort((a, b) => b.observation_date.localeCompare(a.observation_date))[0];
const isSplit = (row: Row) => Number(row.split_ratio) !== 1;

/** The last stored close of one ticker before a day (`until` itself not among them), or the newest of all. */
async function lastClose(supabase: SupabaseClient, ticker: string, until: string | null): Promise<Row | undefined> {
  const query = view(supabase).select(COLUMNS).eq("series_id", ticker);
  const { data, error } = await (until ? query.lt("observation_date", until) : query).order("observation_date", { ascending: false }).limit(1);
  if (error || !Array.isArray(data)) throw new Error("could not read the daily closes");
  // the filter and the order are repeated here: whatever answered, the row is of this ticker, before that day, and the newest of them
  return newestOf((data as Row[]).filter((row) => row.series_id === ticker && (!until || row.observation_date < until)));
}

/** Of these tickers those that are certainly not quoted in US dollars. A registry that cannot be read says nothing: no ticker is taken away. */
async function notDollars(supabase: SupabaseClient, tickers: string[]): Promise<Set<string>> {
  try {
    const { data, error } = await supabase.schema("core").from("series").select("id, currency").in("id", tickers);
    if (error || !Array.isArray(data)) return new Set();
    return new Set((data as { id: string; currency: string | null }[]).filter((row) => typeof row.currency === "string" && row.currency !== "USD").map((row) => row.id));
  } catch {
    return new Set();
  }
}

/** The newest stored close of each of these tickers, by the ticker. None for a ticker that is no text a filter may hold, for a series that
 *  is not in US dollars, and for one that has no stored close. All tickers of a page are read together: the closes of the last days in one
 *  read and the splits since the counts in another; a ticker whose newest close is older than those days, or lies after a split, costs one
 *  read more of its own. Throws when the closes cannot be read. */
export async function newestCloses(supabase: SupabaseClient, wanted: readonly Priced[], today: string = new Date().toISOString().slice(0, 10)): Promise<Map<string, NewestClose>> {
  const counted = new Map<string, string | null>();
  for (const { ticker, counted: day } of wanted) if (ticker !== null && TICKER.test(ticker)) counted.set(ticker, day);
  const found = new Map<string, NewestClose>();
  if (!counted.size) return found;
  const all = [...counted.keys()].sort();
  const withCount = all.filter((ticker) => counted.get(ticker));
  const [recent, splits, other] = await Promise.all([
    readAllRows<Row>((first, last, counts) => view(supabase).select(COLUMNS, counts ? { count: "exact" } : undefined).in("series_id", all).gte("observation_date", before(today, NEWEST_WITHIN_DAYS))
      .order("series_id", { ascending: true }).order("observation_date", { ascending: true }).range(first, last), "the daily closes"),
    withCount.length
      ? readAllRows<Row>((first, last, counts) => view(supabase).select(COLUMNS, counts ? { count: "exact" } : undefined).in("series_id", withCount).neq("split_ratio", 1)
          .gte("observation_date", withCount.map((ticker) => counted.get(ticker)!).sort()[0]).order("series_id", { ascending: true }).order("observation_date", { ascending: true }).range(first, last), "the splits")
      : [],
    notDollars(supabase, all),
  ]);
  await Promise.all(all.filter((ticker) => !other.has(ticker)).map(async (ticker) => {
    let newest = newestOf(recent.filter((row) => row.series_id === ticker)) ?? (await lastClose(supabase, ticker, null));
    if (!newest) return;
    const since = counted.get(ticker);
    // the first split after the count and up to the newest close: the close before it is the last one that is a price of shares as counted
    const split = since ? splits.filter((row) => row.series_id === ticker && isSplit(row) && row.observation_date > since && row.observation_date <= newest!.observation_date).sort((a, b) => a.observation_date.localeCompare(b.observation_date))[0] : undefined;
    if (split) newest = newestOf(recent.filter((row) => row.series_id === ticker && row.observation_date < split.observation_date)) ?? (await lastClose(supabase, ticker, split.observation_date));
    if (newest) found.set(ticker, { close: String(newest.raw_close), day: newest.observation_date });
  }));
  return found;
}

/** The newest stored close of one ticker: see `newestCloses`. */
export const newestClose = async (supabase: SupabaseClient, ticker: string | null, counted: string | null, today?: string): Promise<NewestClose | null> =>
  (await newestCloses(supabase, [{ ticker, counted }], today)).get(ticker ?? "") ?? null;

/** What the registry itself says of a ticker's series: in US dollars or with a currency that is not told ("fits"), in another one, no such
 *  series; "unread": the registry did not answer. */
export async function registered(supabase: SupabaseClient, ticker: string | null): Promise<"fits" | "other" | "none" | "unread"> {
  if (ticker === null || !TICKER.test(ticker)) return "none";
  try {
    const { data, error } = await supabase.schema("core").from("series").select("id, currency").in("id", [ticker]);
    if (error || !Array.isArray(data)) return "unread";
    const row = (data as { id: string; currency: string | null }[]).find((one) => one.id === ticker);
    return !row ? "none" : row.currency === null || row.currency === undefined || row.currency === "USD" ? "fits" : "other";
  } catch {
    return "unread";
  }
}

/** Whether the daily update can bring this ticker its first price: a series the registry itself answers with ("fits"), and no close of it
 *  stored yet. Only then is "the price comes with the next update" true. A close that is stored and could not be used (every one of them lies
 *  after a split the count of shares does not know) is not mended by one day more. */
export async function canBePriced(supabase: SupabaseClient, ticker: string | null): Promise<boolean> {
  if ((await registered(supabase, ticker)) !== "fits") return false;
  try {
    return (await lastClose(supabase, ticker!, null)) === undefined;
  } catch {
    return false;
  }
}
