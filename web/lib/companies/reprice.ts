// The figures made with a price, worked out again with the newest stored close (the owner's order of 2027-01-01, D-783: "the missing
// price is also a stale price"). A stored row that rests on a close keeps the close of the day the Companies job last read the company;
// here the newest period's rows are worked out again with the newest close of the ticker (./newest-close) and carry that close's day.
//
// There is no second formula: the definition's own stored `expression` is evaluated by ./formula from the stored figures. The order of trust:
//  1. A row is worked out with its OWN stored close first. Only if that gives its stored value (the tolerance of ./formula) are the figures
//     here proven to be the ones the job calculated with, and only then is it worked out again. Otherwise it stays, with its own day.
//  2. A row that is empty stays empty, with the reason the job gave: the job may have refused a count of shares that is not stored, so an
//     older count could be taken here where the job gives none. An empty row is better than a wrong one.
//  3. An older period is not touched: the last twelve months, the newest fiscal year and the newest quarter alone.
// A figure never mixes two closes: one that rests on another priced measure is worked out again only when that one was.
import type { SupabaseClient } from "@supabase/supabase-js";
import { parseExpression, reckoner, type Node } from "./formula";
import type { MeasureRow, QuarterRow, Stored } from "./load";
import { newestCloses, type NewestClose } from "./newest-close";
import type { Period } from "./view";

type Target = { id: string; /** Which period: rows of one period rest on each other. */ at: string; period: Period; view: "year" | "quarter"; day: string; row: MeasureRow | QuarterRow };

const priced = (row: MeasureRow | QuarterRow): boolean => row.value !== null && row.close_day !== null && row.close_price !== null;
const names = (node: Node): string[] => (node.is === "name" ? [node.name] : node.is === "op" ? [...names(node.left), ...names(node.right)] : node.is === "minus" ? names(node.of) : node.is === "call" ? node.args.flatMap(names) : []);

/** The rows the page shows as resting on today's price: those of the newest periods that have a value made with a stored close. */
function targets(stored: Stored): Target[] {
  const whole = stored.measures.filter((m) => m.segment === null);
  const year = Math.max(...whole.flatMap((m) => (m.basis === "fiscal year" && m.fiscal_year !== null ? [m.fiscal_year] : [])));
  const quarters = (stored.quarters ?? []).filter((q) => q.kind === "measure");
  const last = quarters.map((q) => q.quarter_end).sort().at(-1);
  return [
    ...whole.filter((m) => priced(m) && m.period_end !== null && (m.basis === "last twelve months" || m.fiscal_year === year)).map((m): Target => {
      const twelve = m.basis === "last twelve months";
      return { id: m.measure_id, at: twelve ? "twelve" : `year ${m.fiscal_year}`, view: "year", day: m.close_day!, row: m, period: { key: "", head: "", name: "", year: twelve ? null : m.fiscal_year, start: m.period_start, end: m.period_end! } };
    }),
    ...quarters.filter((q) => priced(q) && q.quarter_end === last).map((q): Target => ({ id: q.item_id, at: `quarter ${q.quarter_end}`, view: "quarter", day: q.close_day!, row: q, period: { key: "", head: "", name: "", year: null, start: q.quarter_start, end: q.quarter_end } })),
  ];
}

/** The day of the count of shares these rows rest on: a close after a split must not meet a count from before it (./newest-close). null:
 *  no such row, no count among their figures, or counts of more than one day, where no single close is safe for all of them. */
export function countDay(stored: Stored): string | null {
  const cover = new Set(stored.lines.filter((line) => line.statement === "cover").map((line) => line.id));
  const used = new Set(targets(stored).flatMap(({ row }) => ("figure_ids" in row ? row.figure_ids : (stored.rests.get(row.id) ?? []))));
  const days = new Set(stored.figures.filter((f) => used.has(f.id) && cover.has(f.line_id) && f.segment === null).map((f) => f.period_end));
  return days.size === 1 ? [...days][0] : null;
}

/** The day of the newest count of the whole company's shares among the stored figures; without one the end of its newest fiscal year: the rule
 *  the lab has for its document (./valuation-inputs, `lastCount`), so that the card's price and the lab's stop at the same split. */
export function newestCountDay(stored: Stored): string | null {
  const cover = new Set(stored.lines.filter((line) => line.statement === "cover").map((line) => line.id));
  const counts = stored.figures.filter((f) => cover.has(f.line_id) && f.segment === null && f.period_start === null).map((f) => f.period_end);
  const years = stored.measures.flatMap((m) => (m.basis === "fiscal year" && m.period_end !== null ? [m.period_end] : []));
  return [...counts].sort().at(-1) ?? years.sort().at(-1) ?? null;
}

/** The stored rows with the newest periods' priced figures worked out again with this close. The same rows when there is nothing newer. */
export function repriced(stored: Stored, close: NewestClose | null): Stored {
  const price = close ? Number(close.close) : Number.NaN;
  if (!close || !Number.isFinite(price) || price <= 0 || countDay(stored) === null) return stored;
  const definitions = new Map([...stored.definitions].sort((a, b) => a.version - b.version).map((d) => [d.id, d]));
  const all = targets(stored).filter((one) => close.day > one.day);
  if (!all.length) return stored;
  // a count of the whole company's shares newer than the one these rows rest on, up to the day of the close: the job would take it
  // (measures.py, `latest`), and no row here rests on it yet. The rows stay as stored, each with its own day.
  const counted = countDay(stored)!;
  const cover = new Set(stored.lines.filter((line) => line.statement === "cover").map((line) => line.id));
  if (stored.figures.some((f) => cover.has(f.line_id) && f.segment === null && f.period_start === null && f.period_end > counted && f.period_end <= close.day)) return stored;
  const prove = { year: reckoner(stored, "year"), quarter: reckoner(stored, "quarter") };
  // rule 1: the row's own close must give its stored value
  let waiting = all.filter((one) => prove[one.view](one.id, one.period)?.own === true);
  const never = new Set(all.filter((one) => !waiting.includes(one)).map((one) => `${one.id} ${one.at}`));
  const made = new Map<MeasureRow | QuarterRow, MeasureRow | QuarterRow>();
  const done = new Set<string>();
  let now = stored;
  for (let round = 0; waiting.length && round <= all.length; round++) {
    const reckon = { year: reckoner(now, "year"), quarter: reckoner(now, "quarter") };
    const next: Target[] = [];
    const fresh = new Map<MeasureRow | QuarterRow, MeasureRow | QuarterRow>();
    for (const one of waiting) {
      const expression = definitions.get(one.id)?.expression;
      const rests = expression ? names(parseExpression(expression)).filter((id) => all.some((other) => other.id === id && other.at === one.at)).map((id) => `${id} ${one.at}`) : [];
      if (rests.some((key) => never.has(key))) never.add(`${one.id} ${one.at}`); // what it rests on keeps its old close: so does this
      else if (rests.some((key) => !done.has(key))) next.push(one);
      else {
        const again = reckon[one.view](one.id, one.period, { day: close.day, price });
        if (again) fresh.set(one.row, { ...one.row, value: again.value, close_day: close.day, close_price: price });
        else never.add(`${one.id} ${one.at}`);
      }
    }
    if (!fresh.size && next.length === waiting.length) break; // nothing moved: what is left rests on itself
    for (const one of waiting) if (fresh.has(one.row)) done.add(`${one.id} ${one.at}`);
    for (const [old, row] of fresh) made.set(old, row);
    const swap = <T extends MeasureRow | QuarterRow>(row: T): T => (made.get(row) as T | undefined) ?? row;
    // the rows a measure rests on are found by their place: a worked-out row keeps its number, and so its figures
    now = { ...stored, measures: stored.measures.map(swap), ...(stored.quarters ? { quarters: stored.quarters.map(swap) } : {}) };
    waiting = next;
  }
  return made.size ? now : stored;
}

/** The job's reason for a figure it could not make without a close (ingest/companies/measures.py, NO_PRICE). */
const NO_PRICE = "no stored price";
/** What stands in its place once a close of the ticker is stored: the figure is not there, and the reason is no longer the price. */
export const WAITS = "waits for the next reading";

/** A company read before its closes were stored says "no stored price" in every figure made with one. Once a close is stored that is
 *  untrue: the newest periods' empty rows then say what is true. No value is made here (rule 2 above). A close older than the period's
 *  balance sheet leaves the job's words, which are then still right; so does a missing exchange rate, which no close brings. */
function toldTruly(stored: Stored, close: NewestClose | null): Stored {
  if (!close) return stored;
  const whole = stored.measures.filter((m) => m.segment === null);
  const year = Math.max(...whole.flatMap((m) => (m.basis === "fiscal year" && m.fiscal_year !== null ? [m.fiscal_year] : [])));
  const last = (stored.quarters ?? []).map((q) => q.quarter_end).sort().at(-1);
  const detail = `A closing price is stored now, of ${close.day}, but this figure was made when the company was last read, before that price was there. It is worked out at the company's next reading, if a count of all its shares is stored then`;
  const waits = (row: MeasureRow | QuarterRow, newest: boolean) => newest && row.value === null && row.reason === NO_PRICE && !/exchange rate/.test(row.detail ?? "") && row.period_end !== null && close.day >= row.period_end;
  const measures = stored.measures.map((m) => (waits(m, m.segment === null && (m.basis === "last twelve months" || m.fiscal_year === year)) ? { ...m, reason: WAITS, detail } : m));
  const quarters = stored.quarters?.map((q) => (waits(q, q.kind === "measure" && q.quarter_end === last) ? { ...q, reason: WAITS, detail } : q));
  const changed = measures.some((m, i) => m !== stored.measures[i]) || (quarters ?? []).some((q, i) => q !== stored.quarters![i]);
  return changed ? { ...stored, measures, ...(quarters ? { quarters } : {}) } : stored;
}

/** These companies' stored rows, each with its newest periods' priced figures at the newest stored close: the closes of all of them are
 *  read together. When the closes cannot be read, the stored rows stand as they are. */
export async function withNewestCloses(supabase: SupabaseClient, all: readonly Stored[], today?: string): Promise<Stored[]> {
  // a company none of whose figures rests on a count is not worked out again (`repriced`): its close only tells whether a price is stored
  const wanted = all.filter((stored) => stored.company.ticker !== null && stored.measures.length > 0).map((stored) => ({ stored, ticker: stored.company.ticker, counted: countDay(stored) }));
  if (!wanted.length) return [...all];
  try {
    const closes = await newestCloses(supabase, wanted, today);
    return all.map((stored) => {
      const close = wanted.some((one) => one.stored === stored) ? (closes.get(stored.company.ticker!) ?? null) : null;
      return toldTruly(repriced(stored, close), close);
    });
  } catch {
    return [...all];
  }
}
