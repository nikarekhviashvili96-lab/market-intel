// Periods never mix (SPEC-0026, the owner's order of 2026-12-31): one switch, "Annual", "Quarterly", "Last 12 months", which holds for every
// company and every figure on the screen. Annual is the page of ./view on the fiscal years alone; the other two are a `Sheet`: the page's
// large figures and tables over the quarters, or over the one column of the last twelve months. Nothing is calculated here.
import { formatDate } from "@/lib/format";
import type { Stored } from "./load";
import { sentenceOf } from "./not-the-business";
import { calculated, isDraft } from "./playbooks";
import { buildQuarters, GROWTH_AGAINST, whyNone } from "./quarters";
import { buildPage, MAIN_ROWS, MARGINS, TILES, tileText, TWELVE_MONTHS, type FailedCheck, type Page, type Period, type Row, type Tile } from "./view";
import { percent } from "./words";

export const VIEWS = [
  { id: "year", title: "Annual" },
  { id: "quarter", title: "Quarterly" },
  { id: "twelve", title: "Last 12 months" },
] as const;
export type View = (typeof VIEWS)[number]["id"];
/** What the address asks for; Annual when it asks for nothing we know. */
export const parseView = (raw: string | string[] | undefined): View => VIEWS.find(({ id }) => id === (Array.isArray(raw) ? raw[0] : raw))?.id ?? "year";

/** The fiscal years alone: no figure of the last twelve months is among them. */
export const annualOnly = (stored: Stored): Stored => ({ ...stored, measures: stored.measures.filter((m) => m.basis === "fiscal year") });
/** Every measure gets one more place, so that ./view keeps the rows it leaves to Compare and to its own blocks too. */
export const everyMeasure = (stored: Stored): Stored => ({ ...stored, definitions: stored.definitions.map((d) => ({ ...d, places: [...d.places, "every"] })) });

export type Sheet = {
  view: Exclude<View, "year">;
  /** The columns: the quarters, the oldest first; or the one of the last twelve months. */
  periods: Period[];
  tiles: Tile[];
  business: Row[];
  quality: Row[];
  cash: Row[];
  industry: { title: string; draft: boolean; rows: Row[] }[];
  /** "More detail": every measure but those of the cash and the market multiples, which belong to Compare. */
  measures: Row[];
  /** What rests on the stored close: at the newest period only, because one close is stored. */
  priced: { day: string | null; period: Period; rows: Row[] } | null;
  statements: { name: string; rows: Row[] }[];
  gains: Page["notTheBusiness"];
  failed: FailedCheck[];
};
export type Shown = {
  page: Page;
  view: View;
  /** Which period the screen stands on, under the switch. */
  said: string;
  /** null in Annual; a text: why there is nothing to show. */
  sheet: Sheet | string | null;
};

const newestOnly = (row: Row, period: Period): Row => ({ ...row, cells: row.cells.slice(-1), details: row.details.filter((d) => d.period === period.name) });
const some = (row: Row): boolean => row.cells.some((c) => c.value !== null);

export function buildShown(stored: Stored, view: View): Shown {
  const page = buildPage(annualOnly(stored));
  const last = page.years.at(-1);
  if (view === "year" || !last) return { page, view, said: last ? `Fiscal years only. The last one ended ${formatDate(last.end)}.` : "", sheet: null };
  return view === "quarter" ? { page, view, ...quarterly(stored, page) } : { page, view, ...twelveMonths(stored, page, last) };
}

/** The blocks of a sheet from its rows, the same for both views. */
function blocks(stored: Stored, page: Page, rows: ReadonlyMap<string, Row>, priced: ReadonlySet<string>): Pick<Sheet, "business" | "quality" | "cash" | "industry" | "measures"> & { withClose: Row[] } {
  const places = new Map([...stored.definitions].sort((a, b) => a.version - b.version).map((d) => [d.id, d.places]));
  const of = (ids: readonly string[]): Row[] => ids.flatMap((id) => rows.get(id) ?? []);
  const inPlace = (name: string): string[] => [...rows.keys()].filter((id) => places.get(id)?.includes(name));
  const elsewhere = (id: string): boolean => places.get(id)!.every((p) => p === "market multiples" || p === "where the cash went");
  return {
    business: of([...inPlace("business").filter((id) => !MARGINS.includes(id)), ...MARGINS]).filter(some),
    quality: of([...MAIN_ROWS, ...inPlace("quality and debt").filter((id) => id.startsWith("one_off_"))]).filter((row) => some(row) || (/^net_debt_to_ebitda/.test(row.id) && row.cells.some((c) => c.text === "no meaning"))),
    cash: of(inPlace("where the cash went")).filter(some),
    industry: page.industry.books.map(({ book }) => ({ title: book.title, draft: isDraft(book), rows: of(calculated(book).map((m) => m.id)).filter(some) })).filter((one) => one.rows.length),
    measures: [...rows].filter(([id]) => !elsewhere(id) && !priced.has(id)).map(([, row]) => row),
    withClose: [...rows].filter(([id]) => !elsewhere(id) && priced.has(id)).map(([, row]) => row),
  };
}

const UNITS_IN_DOLLARS = new Set(["revenue_shown", "free_cash_flow"]);
/** The five large figures at the newest period. `before`: what it was, and when. */
function tilesOf(rows: ReadonlyMap<string, Row>, currency: boolean, about: { grew: string; before: ((row: Row) => string | null) | null; from: string; to: string }): Tile[] {
  return TILES.flatMap((id): Tile[] => {
    const row = rows.get(id);
    if (!row) return [];
    const now = row.cells.at(-1)!;
    const grew = rows.get(id === "revenue_shown" ? "revenue_growth" : `${id}_growth`)?.cells.at(-1)?.value ?? null;
    const change = grew !== null && grew !== 0 ? `${grew > 0 ? "Up" : "Down"} ${percent(Math.abs(grew))} on ${about.grew}` : (about.before?.(row) ?? null);
    return [{ row, ...tileText(now, currency && UNITS_IN_DOLLARS.has(id) ? "USD" : null), change, points: row.cells.length > 1 ? row.cells.map((c) => (c.text === "no meaning" ? null : c.value)) : [], from: about.from, to: about.to }];
  });
}

function quarterly(stored: Stored, page: Page): Pick<Shown, "said" | "sheet"> {
  const found = buildQuarters(stored);
  if (!found) return { said: "", sheet: `${whyNone(stored)}.` };
  const { periods, rows, statements, gains, stands } = found;
  const newest = periods.at(-1)!;
  const priced = new Set([...rows.keys()].filter((id) => stands(id, newest.end)?.close_day));
  const closes = new Set([...priced].map((id) => stands(id, newest.end)!.close_day!));
  // the same quarter of the year before, by its name: a quarter between them may be missing
  const same = periods.findIndex((p) => p.head === newest.head.replace(/\d+$/, (year) => String(Number(year) - 1)));
  const before = same >= 0 ? periods[same] : null;
  const ends = new Set(periods.map((p) => formatDate(p.end)));
  const { withClose, ...parts } = blocks(stored, page, rows, priced);
  return {
    said: `${periods.length === 1 ? "One quarter" : `The last ${periods.length} quarters`}. The newest ended ${formatDate(newest.end)}. Growth is ${GROWTH_AGAINST}.`,
    sheet: {
      view: "quarter", periods, statements,
      ...parts,
      tiles: tilesOf(rows, isDollars(stored), {
        grew: "the same quarter a year before",
        before: before && ((row) => (row.cells[same].value === null ? null : `${row.cells[same].text} in ${before.head}`)),
        from: periods.length > 1 ? periods[0].head : "", to: newest.head,
      }),
      priced: withClose.length ? { day: closes.size === 1 ? formatDate([...closes][0]) : null, period: newest, rows: withClose.map((row) => newestOnly(row, newest)) } : null,
      gains: gains.filter((one, _, [first]) => one.kind === first.kind).map((one) => ({ year: null, sentence: sentenceOf(one, { said: `the quarter to ${formatDate(newest.end)}` }), sources: [] })),
      // it names fiscal years as what it touches, and those are not on this screen
      failed: page.checks.failed.filter((c) => ends.has(c.day)).map((c) => ({ ...c, touches: [] })),
    },
  };
}

const isDollars = (stored: Stored): boolean => stored.measures.every((m) => m.currency === null || m.currency === "USD");

function twelveMonths(stored: Stored, page: Page, last: Period): Pick<Shown, "said" | "sheet"> {
  const whole = buildPage(everyMeasure(stored));
  const period = whole.twelve ? { ...whole.twelve, head: "12 months" } : last; // the day it ended stands under it
  const priced = whole.more.priced?.rows ?? [];
  const rows = new Map([...whole.more.measures, ...priced].map((row) => [row.id, newestOnly(row, period)]));
  const end = formatDate(period.end);
  const { withClose, ...parts } = blocks(stored, page, rows, new Set(priced.map((row) => row.id)));
  return {
    said: whole.twelve ? `The last twelve months, to ${end}, and nothing else.` : `No quarterly report since the year end, so the last twelve months are the fiscal year that ended ${end}.`,
    sheet: {
      view: "twelve", periods: [period], statements: [],
      ...parts,
      tiles: tilesOf(rows, isDollars(stored), { grew: "the twelve months before", before: null, from: "", to: `12 months to ${end}` }),
      priced: whole.more.priced && { ...whole.more.priced, period, rows: withClose },
      gains: whole.notTheBusiness.filter(({ year }) => year === period.year),
      failed: whole.checks.failed.filter((c) => (whole.twelve ? c.touches.includes(TWELVE_MONTHS) : c.touches.includes(`fiscal ${period.year}`))).map((c) => ({ ...c, touches: [] })),
    },
  };
}
