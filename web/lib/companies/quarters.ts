// The quarters of a company as the pages show them (SPEC-0026, the owner's order of 2026-12-31: "periods never mix"). It selects, orders
// and writes out the rows of companies.quarters_current; it calculates no figure, as ./view does not. Every value says what it is over:
// the quarter, the last twelve months to the quarter's end, or the day the quarter ends.
import { formatDate } from "@/lib/format";
import type { QuarterRow, Stored } from "./load";
import { findIn, noteOf, type Found } from "./not-the-business";
import { group, inOrder, inWords, LINE_ORDER, MEASURE_ORDER, noteBelowZero, place, reportOrder, wordsBelowZero, workedOut, type Cell, type Detail, type Period, type Row } from "./view";
import { long, NOT_CALCULATED, plainDays, short, SHORT_REASONS, upper } from "./words";

/** Between the ends of two quarters that stand side by side, in days. */
export const MOST_APART = 45;
const daysApart = (one: string, other: string): number => Math.abs(Date.parse(one) - Date.parse(other)) / 86_400_000;

/** For each quarter end of the first company the quarter end of the other that stands beside it: the nearest, at most 45 days away, one to
 *  one. The nearest pairs are made first; of two equally near, the earlier quarter of the other company. null: the place stays empty. The
 *  same as `match` of ingest/companies/quarters.py: tests/fixtures/companies_quarters_match.json holds the two together. */
export function match(first: readonly string[], other: readonly string[]): (string | null)[] {
  const pairs = first.flatMap((mine) => other.map((theirs) => ({ mine, theirs, apart: daysApart(mine, theirs) }))).filter(({ apart }) => apart <= MOST_APART);
  pairs.sort((a, b) => a.apart - b.apart || a.theirs.localeCompare(b.theirs) || a.mine.localeCompare(b.mine));
  const beside = new Map<string, string>();
  const taken = new Set<string>();
  for (const { mine, theirs } of pairs) {
    if (beside.has(mine) || taken.has(theirs)) continue;
    beside.set(mine, theirs);
    taken.add(theirs);
  }
  return first.map((mine) => beside.get(mine) ?? null);
}

export const GROWTH_AGAINST = "against the same quarter of the year before";
/** The mark of a quarter made from two amounts that later reports changed, or that both already show last year's change (SPEC-0027 §4o;
 *  ingest/companies/quarters.py, ASSUMES): the job writes it into the notes of the figure and of every measure of the quarter made of it.
 *  The note itself says the two amounts, their names and the reports they are of; it stands in the panel of the figure. */
export const ASSUMES = "assumes no second change within the year";
/** As the registry's note says it of a depreciation whose report names no amortisation of intangible assets (ingest/companies/us_gaap.json). */
export const NARROW = "only depreciation is named in this filing";
/** What a row's values are over, at its name; nothing where it is simply the quarter. */
const overOf = ({ basis, item_id }: QuarterRow): string | undefined =>
  basis === "last twelve months" ? "over the last twelve months" : basis === "at the quarter's end" ? "at the quarter’s end" : /_growth$/.test(item_id) ? GROWTH_AGAINST : undefined;

export type Quarters = {
  /** The last eight at most, the oldest first, as every table of the page has its periods. */
  periods: Period[];
  /** Each measure's row over them. */
  rows: Map<string, Row>;
  /** The lines of the reports, by statement. */
  statements: { name: string; rows: Row[] }[];
  /** What the profit of the newest quarter holds that is not of the business itself. */
  gains: Found[];
  /** The version of a measure's definition in a quarter, by its end; and the day of the close it uses. */
  stands: (id: string, end: string) => QuarterRow | undefined;
};
export const LAST = 8;

export const NO_QUARTERS = "Quarters come with the next reading";
export const QUARTERS_UNREAD = "The quarters cannot be shown now: they could not be read";
export const NO_VALUE = "No quarter of this company has a figure that can be shown";
/** Why a company has no quarters to show: they could not be read, it was read before quarters were stored, or none of them holds a value. */
export const whyNone = ({ quarters }: Pick<Stored, "quarters">): string | null =>
  quarters === null ? QUARTERS_UNREAD : !quarters?.length ? NO_QUARTERS : quarters.some((q) => q.value !== null) ? null : NO_VALUE;

/** The newest `last` quarters; null when the company has none to show (`whyNone`). A report is named by its place in `reportOrder`, as in ./view. */
export function buildQuarters(stored: Stored, last = LAST): Quarters | null {
  if (whyNone(stored)) return null;
  const placeOf = new Map(reportOrder(stored).map((d, i) => [d.id, i]));
  const all = stored.quarters ?? [];
  const periods = [...new Map(all.map((q) => [q.quarter_end, q])).values()].sort((a, b) => a.quarter_end.localeCompare(b.quarter_end)).slice(-last)
    .map((q): Period => ({ key: q.quarter_end, year: null, head: `Q${q.quarter} FY${q.fiscal_year}`, name: `Quarter ${q.quarter} of fiscal ${q.fiscal_year}, ended ${formatDate(q.quarter_end)}`, start: q.quarter_start, end: q.quarter_end }));
  const at = new Map(all.map((q) => [`${q.kind}|${q.item_id}|${q.quarter_end}`, q]));
  const measure = (id: string, end: string): QuarterRow | undefined => at.get(`measure|${id}|${end}`);
  const figures = new Map(stored.figures.map((f) => [f.id, f]));
  const lines = new Map([...stored.lines].sort((a, b) => a.version - b.version).map((l) => [l.id, l]));
  const foundIn = new Map(periods.map((p) => [p.end, findIn((id) => measure(id, p.end)?.value ?? null, { ticker: stored.company.ticker, period: "last twelve months", end: p.end }, [])]));
  const said = (p: Period): string => `the quarter to ${formatDate(p.end)}`;

  /** A quarter the company does not give and the job would not calculate either (its detail says "not calculated: …") is told as that. */
  const whyEmpty = (q: QuarterRow | undefined): string => (q?.detail?.includes("not calculated: ") ? "not calculated" : (q?.reason ?? NOT_CALCULATED));
  const cellOf = (q: QuarterRow | undefined): Cell => {
    if (!q || q.value === null) {
      const said = whyEmpty(q);
      return { text: SHORT_REASONS[said] ?? said, full: said, value: null, reason: q?.reason ?? NOT_CALCULATED, restated: false, failed: [] };
    }
    return { text: short(q.value, q.unit), full: long(q.value, q.unit, q.currency), value: q.value, reason: null, restated: q.restated, failed: q.failed_checks, calculated: q.calculated !== null, assumes: q.notes.some((note) => note.includes(ASSUMES)) };
  };
  const detailOf = (q: QuarterRow | undefined, p: Period): Detail => {
    if (!q || q.value === null) return { period: p.name, text: `${upper(whyEmpty(q))}${q?.detail ? ` — ${plainDays(q.detail)}` : ""}`, empty: true, from: [], reports: [], notes: [] };
    const used = inOrder(q.figure_ids.flatMap((id) => figures.get(id) ?? []));
    const about = q.basis === "quarter" ? [...new Set(used.map((f) => f.line_id))].flatMap((line) => (line === "net_income" || line === "operating_income" ? foundIn.get(p.end)!.flatMap((found) => noteOf(found, line, { said: said(p) }) ?? []) : [])) : [];
    return {
      period: p.name, text: long(q.value, q.unit, q.currency), empty: false, from: workedOut(used, (id) => lines.get(id)?.name ?? id),
      reports: [...new Set(used.flatMap((f) => placeOf.get(f.document_id) ?? []))].sort((a, b) => a - b),
      notes: [
        ...(q.calculated ? q.calculated.split("; ").map((one) => `Calculated, because no report gives it for this quarter: ${plainDays(one.replace(": calculated: ", ": "))}.`) : []),
        ...(q.restated ? ["Restated: a later report gave another figure than the first one."] : []),
        ...q.failed_checks.map((name) => `Audit check failed: ${name}.`),
        ...about,
        // the job says "calculated" among its notes too: once is enough
        ...q.notes.filter((note) => !(q.calculated && note.includes("of the quarter is calculated"))).map((note) => `${upper(plainDays(note))}.`),
        ...(q.close_day && q.close_price !== null ? [`Uses the stored close of ${formatDate(q.close_day)}.`] : []),
      ],
    };
  };
  const rowOf = (kind: "line" | "measure", id: string, label: string, words: string, everyday?: string | null): Row => {
    const stands = periods.map((p) => at.get(`${kind}|${id}|${p.end}`));
    const told = periods.map((p, i): [Cell, Detail] => {
      const [q, cell, detail] = [stands[i], cellOf(stands[i]), detailOf(stands[i], p)];
      const below = kind === "measure" ? wordsBelowZero(id, q?.value, measure(id.replace("_to_ebitda", ""), p.end)?.value) : null;
      if (!below) return [cell, detail];
      const written = inWords(cell, below, detail.text);
      return [written, { ...detail, text: written.full, notes: [noteBelowZero(below), ...detail.notes] }];
    });
    const any = stands.find((q) => q !== undefined);
    return { id, label, short: everyday ?? undefined, measure: kind === "measure", words, cells: told.map(([cell]) => cell), details: told.map(([, detail]) => detail).reverse(), over: any && overOf(any) };
  };

  const ids = (kind: QuarterRow["kind"], order: string[]): string[] => [...new Set(all.flatMap((q) => (q.kind === kind ? [q.item_id] : [])))].sort((a, b) => place(order, a) - place(order, b) || a.localeCompare(b));
  const rows = new Map(ids("measure", MEASURE_ORDER).flatMap((id): [string, Row][] => {
    // the words are those of the version the newest value was made with
    const version = periods.findLast((p) => measure(id, p.end))?.end;
    const made = stored.definitions.filter((d) => d.id === id).sort((a, b) => b.version - a.version);
    const definition = made.find((d) => d.version === (version && measure(id, version)?.item_version)) ?? made[0];
    return definition ? [[id, rowOf("measure", id, definition.label, definition.words, definition.short)]] : [];
  }));
  const standing = ids("line", LINE_ORDER).flatMap((id) => {
    const line = lines.get(id);
    return line && line.statement !== "cover" ? [{ statement: line.statement, row: rowOf("line", id, line.name, line.meaning) }] : [];
  });
  return {
    periods, rows,
    statements: group(standing, ({ statement }) => statement).map((same) => ({ name: same[0].statement, rows: same.map(({ row }) => row) })),
    gains: foundIn.get(periods.at(-1)!.end)!,
    stands: measure,
  };
}
