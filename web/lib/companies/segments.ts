// A company's segments (SPEC-0026 REQ-2606; PLAN-0017): revenue and the profit line of each segment, what stands outside the segments,
// and the company's total, so that the column adds up. Every amount, growth and margin is a stored value. The ONLY things worked out
// here are a segment's share of the company's revenue (one stored figure divided by another), the sum of the amounts outside the
// segments, and whether the rows add up; each says so where its source is shown.
import type { FigureRow, LineRow, MeasureRow, Stored } from "./load";
import { segmentName } from "./segment-names";
import { exactPercent, long, longMoney, lower, oneUnit, percent, plainDays, short, upper } from "./words";
import type { Cell, Detail, Period, Row } from "./view";

/** What stands before the name of an amount that is no segment (ingest/companies/segments.py, OUTSIDE). */
export const OUTSIDE = "Not in a segment: ";
const NONE = "no amount in this year";
/** The profit lines a company may give by segment, and the measure that holds a line where there is one (ingest/companies/job.py, SEGMENT_LINES). */
const PROFITS = ["operating_income", "pretax_income", "gross_profit"];
const MEASURE_OF: Record<string, string> = { revenue: "revenue_shown", operating_income: "operating_income_shown" };

/** One figure of the table: its text, what stands under it, and the periods a tap opens. Null: there is none, and `none` says why. */
export type Part = { text: string; full: string; value: number; under: string | null; details: Detail[] } | null;
export type SegmentRow = { name: string; revenue: Part; /** 0 to 1; null where a share would mislead. */ share: number | null; growth: Part; profit: Part };
export type Segments = {
  /** The newest fiscal year whose revenue is known by segment. */
  period: Period;
  /** The registry's name of the line and its meaning. */
  revenue: { label: string; words: string };
  /** The registry's name of the profit line and its meaning; null where the shown year has none. */
  profit: { label: string; words: string } | null;
  hasGrowth: boolean;
  hasShares: boolean;
  hasMargins: boolean;
  segments: SegmentRow[];
  outside: { row: SegmentRow; parts: SegmentRow[] } | null;
  total: SegmentRow;
  notes: string[];
  /** Every year, under "More detail": one table for each line. */
  every: { label: string; periods: Period[]; rows: Row[] }[];
};

export type Tools = {
  years: Period[];
  measure: (id: string, segment: string | null, year: number) => MeasureRow | undefined;
  detail: (m: MeasureRow | undefined, period: Period) => Detail;
  reportOf: (figure: FigureRow) => number;
  byAge: (a: FigureRow, b: FigureRow) => number;
  line: (id: string) => LineRow | undefined;
};
type Amount = { value: number; detail: Detail; restated: boolean; failed: string[] };

/** The words of the job's own verdicts for a reader; another note is shown as it is. */
const NOTES: Record<string, string> = {
  "exact to the rounding the file states": "The segments and the other amounts add up to the company’s total to the rounding the company’s own file states.",
  "exact with a line the file gives under another name": "The segments add up to the company’s total together with one more line of the same file.",
};
const add = (values: number[]): number => values.reduce((a, b) => a + b, 0);

type Standing = Amount & { segment: string; line: string; year: string };
/** The amounts by segment that stand, by line, segment and year. The figures by segment are append-only: after a company has cut its
 *  segments anew the rows of the old cut are still there, and only the measures say what stands (ingest/companies/job.py, `measure`). So
 *  revenue and a segment's operating income are read from the measures alone. The lines and rows that have no measure (another profit
 *  line, the operating income outside the segments) are taken only from the report on which the segments' measures of that year rest:
 *  those of the operating income for that line, those of the revenue for another. A renamed row stands there under both names: a
 *  segment's only where the revenue of that name and year stands; of two rows outside the segments with one `place`, the newer. */
function standing(stored: Stored, tools: Tools): Map<string, Standing> {
  const found = new Map<string, Standing>();
  const figures = new Map(stored.figures.map((f) => [f.id, f]));
  for (const p of tools.years) {
    const year = p.head;
    const reports: Record<string, Set<string>> = {};
    for (const m of stored.measures) {
      const line = Object.keys(MEASURE_OF).find((id) => MEASURE_OF[id] === m.measure_id);
      if (!line || m.segment === null || m.value === null || m.basis !== "fiscal year" || m.fiscal_year !== p.year) continue;
      const used = (stored.rests.get(m.id) ?? []).flatMap((id) => figures.get(id) ?? []);
      if (!m.segment.startsWith(OUTSIDE)) for (const f of used) (reports[line] ??= new Set()).add(f.document_id);
      const detail = tools.detail(m, p);
      found.set(`${line}|${m.segment}|${year}`, { segment: m.segment, line, year, value: m.value, detail: { ...detail, notes: [...detail.notes, ...used.flatMap(({ note }) => verdict(note))] }, restated: m.restated, failed: m.failed_checks });
    }
    const placed = new Map<string, string>(); // a row outside the segments, by its place in the report → the name it stands under
    for (const f of [...stored.figures].sort((a, b) => a.id - b.id)) {
      if (f.segment === null || f.period_start !== p.start || f.period_end !== p.end || !PROFITS.includes(f.line_id)) continue;
      const operating = f.line_id === "operating_income";
      if (operating && !f.segment.startsWith(OUTSIDE)) continue; // it has a measure
      if (!reports[operating ? "operating_income" : "revenue"]?.has(f.document_id)) continue;
      if (f.segment.startsWith(OUTSIDE)) {
        const place = `${f.document_id}|${f.line_id}|${f.place}`;
        const older = placed.get(place);
        if (older !== undefined) found.delete(older);
        placed.set(place, `${f.line_id}|${f.segment}|${year}`);
      } else if (!found.has(`revenue|${f.segment}|${year}`)) continue;
      found.set(`${f.line_id}|${f.segment}|${year}`, { segment: f.segment, line: f.line_id, year, ...ofFigure(f, p, tools), restated: false, failed: [] });
    }
  }
  return found;
}
/** The verdict the job stored beside a segment's figure, in words. */
const verdict = (note: string | null): string[] => (note ? [NOTES[note] ?? `${upper(plainDays(note))}.`] : []);
const ofFigure = (f: FigureRow, p: Period, tools: Tools): Pick<Amount, "value" | "detail"> => ({
  value: f.value,
  detail: { period: p.name, text: long(f.value, f.unit, f.currency), empty: false, from: [], reports: [tools.reportOf(f)].filter((i) => i >= 0), notes: f.segment === null ? [] : verdict(f.note) },
});

/** null: no segment is stored. A text: one segment only, so there is nothing to compare. */
export function buildSegments(stored: Stored, tools: Tools): Segments | string | null {
  const { years, line } = tools;
  const stands = standing(stored, tools);
  // ── the rows by their readable names: a name a later report spells another way is one row, unless one year holds both
  const keysOf = (outside: boolean): Map<string, string[]> => {
    const all = [...stands.values()].filter((one) => one.segment.startsWith(OUTSIDE) === outside);
    const raw = [...new Set(all.map((one) => one.segment))].sort();
    const held = (name: string) => new Set(all.flatMap((one) => (one.segment === name ? [`${one.line} ${one.year}`] : [])));
    const rows = new Map<string, string[]>();
    for (const name of raw) {
      const shown = segmentName(stored.company.ticker, outside ? name.slice(OUTSIDE.length) : name);
      const same = rows.get(shown);
      if (same && [...held(name)].some((one) => same.some((other) => held(other).has(one)))) rows.set(outside ? name.slice(OUTSIDE.length) : name, [name]);
      else rows.set(shown, [...(same ?? []), name]);
    }
    return rows;
  };
  const [inside, outside] = [keysOf(false), keysOf(true)];
  if (!inside.size) return null;

  // ── one amount of a row, or (null) of the company itself: its stored measure, or else the newest stored figure of a line that has none
  const amount = (id: string, names: (string | null)[], p: Period): Amount | null => {
    if (names[0] !== null) return names.map((name) => stands.get(`${id}|${name}|${p.head}`)).find((one) => one !== undefined) ?? null;
    const m = MEASURE_OF[id] ? tools.measure(MEASURE_OF[id], null, p.year!) : undefined;
    if (m && m.value !== null) return { value: m.value, detail: tools.detail(m, p), restated: m.restated, failed: m.failed_checks };
    const same = stored.figures.filter((f) => f.line_id === id && f.segment === null && f.period_start === p.start && f.period_end === p.end).sort(tools.byAge);
    const f = same.at(-1);
    return f ? { ...ofFigure(f, p, tools), restated: same[0].value !== f.value, failed: [] } : null;
  };

  const has = (id: string, p: Period): boolean => [...inside.values()].some((names) => amount(id, names, p) !== null);
  const known = years.filter((p) => has("revenue", p));
  const period = known.at(-1);
  if (!period) return null;
  const revenue = { label: line("revenue")?.name ?? "revenue", words: line("revenue")?.meaning ?? "" };
  const profitLine = PROFITS.find((id) => has(id, period)) ?? PROFITS.find((id) => years.some((p) => has(id, p)));
  const profitName = profitLine ? (line(profitLine)?.name ?? profitLine) : "Profit";
  const profitYears = profitLine ? known.filter((p) => has(profitLine, p)) : [];
  const profitNow = profitYears.includes(period);
  // a segment with a profit and no revenue keeps its row: a gap is seen, not hidden
  const now = [...inside].filter(([, names]) => amount("revenue", names, period) !== null || (profitLine !== undefined && amount(profitLine, names, period) !== null));

  // ── the amounts outside the segments, each year's own
  const partsOf = (id: string, p: Period) => [...outside].flatMap(([name, names]) => { const found = amount(id, names, p); return found ? [{ name, names, found }] : []; });
  const outsideOf = (id: string, p: Period): Amount | null => {
    const parts = partsOf(id, p);
    if (parts.length < 2) return parts[0]?.found ?? null;
    const value = add(parts.map(({ found }) => found.value));
    return {
      value, restated: parts.some(({ found }) => found.restated), failed: [],
      detail: { period: p.name, text: longMoney(value), empty: false, from: parts.map(({ name, found }) => [name, longMoney(found.value)]), reports: [...new Set(parts.flatMap(({ found }) => found.detail.reports))].sort((a, b) => a - b), notes: ["This page adds the stored amounts named here."] },
    };
  };

  // ── a year adds up when its rows are the company's total, to a million for each row: the companies report in millions
  const addsUp = (id: string, p: Period): boolean => {
    const total = amount(id, [null], p);
    const rows = [...[...inside.values()].flatMap((names) => amount(id, names, p) ?? []), ...partsOf(id, p).map(({ found }) => found)];
    return total !== null && Math.abs(add(rows.map(({ value }) => value)) - total.value) <= rows.length * 1e6;
  };
  // one segment that is not the whole company is a table with a gap, which says so
  if (now.length === 1 && addsUp("revenue", period)) return `The company reports one segment, ${now[0][0]}, so there is nothing to divide its figures by.`;
  /** A share says something only of a whole above zero whose parts are none below it. */
  const shareOf = (names: string[], p: Period): number | null => {
    const [total, own] = [amount("revenue", [null], p), amount("revenue", names, p)];
    const all = [...inside.values()].flatMap((one) => amount("revenue", one, p) ?? []);
    return total && own && total.value > 0 && all.every(({ value }) => value >= 0) && addsUp("revenue", p) ? own.value / total.value : null;
  };

  // ── the table of the newest year
  const newestFirst = (of: Period[]): Period[] => [...of].reverse();
  const inUnit = (id: string) => {
    const all = [...[...inside.values(), [null]].flatMap((names) => amount(id, names, period) ?? []), ...partsOf(id, period).map(({ found }) => found), ...(outsideOf(id, period) ? [outsideOf(id, period)!] : [])];
    return oneUnit(all.map(({ value }) => value)) ?? ((value: number) => short(value, "money"));
  };
  const [revenueUnit, profitUnit] = [inUnit("revenue"), profitLine ? inUnit(profitLine) : String];
  /** `names`: a row's stored names; [null]: the company; null: the row "Not in a segment". */
  const rowOf = (name: string, names: (string | null)[] | null): SegmentRow => {
    const segment = names?.every((one): one is string => one !== null && !one.startsWith(OUTSIDE)) ? names : null;
    const at = (id: string, p: Period): Amount | null => (names ? amount(id, names, p) : outsideOf(id, p));
    const part = (id: string, unit: (value: number) => string, of: Period[], under: (p: Period) => { text: string; note: string } | null): Part => {
      const found = at(id, period);
      if (!found) return null;
      const details = newestFirst(of).flatMap((p): Detail[] => {
        const one = at(id, p);
        // a year known by segment in revenue and not in this line says so; a row that is not in a year has nothing to say there
        if (!one) return id !== "revenue" && segment && !has(id, p) ? [{ period: p.name, text: `${profitName} by segment could not be read for this year`, empty: true, from: [], reports: [], notes: [] }] : [];
        const said = under(p);
        return [{ ...one.detail, notes: [...(said ? [said.note] : []), ...one.detail.notes] }];
      });
      return { text: unit(found.value), full: longMoney(found.value), value: found.value, under: under(period)?.text ?? null, details };
    };
    const share = segment ? shareOf(segment, period) : null;
    const margin = (p: Period) => {
      const value = profitLine === "operating_income" && names ? names.map((one) => tools.measure("operating_margin", one, p.year!)?.value ?? null).find((one) => one !== null) : undefined;
      return value === undefined || value === null ? null : { text: percent(value), note: `Operating margin: ${percent(value)}, operating income divided by revenue.` };
    };
    const growths = names ? newestFirst(known).flatMap((p) => { const m = names.map((one) => tools.measure("revenue_growth", one, p.year!)).find((one) => one && one.value !== null); return m ? [{ p, m }] : []; }) : [];
    const grew = growths.find(({ p }) => p === period)?.m.value ?? null;
    return {
      name, share,
      revenue: part("revenue", revenueUnit, known, (p) => {
        const of = segment ? shareOf(segment, p) : null;
        if (of === null) return null;
        const text = exactPercent(of).text;
        return { text, note: `${text} of the company’s revenue of ${longMoney(amount("revenue", [null], p)!.value)}. This page divides the two stored figures.` };
      }),
      growth: grew === null ? null : { text: `${grew > 0 ? "+" : ""}${percent(grew)}`, full: percent(grew), value: grew, under: null, details: growths.map(({ p, m }) => tools.detail(m, p)) },
      profit: profitLine && profitNow ? part(profitLine, profitUnit, known, margin) : null,
    };
  };
  const bySize = (rows: SegmentRow[]): SegmentRow[] => rows.sort((a, b) => (b.revenue?.value ?? -Infinity) - (a.revenue?.value ?? -Infinity) || (b.profit?.value ?? 0) - (a.profit?.value ?? 0) || a.name.localeCompare(b.name));
  const segments = bySize(now.map(([name, names]) => rowOf(name, names)));
  const parts = bySize([...outside].map(([name, names]) => rowOf(name, names)).filter((row) => row.revenue || row.profit));
  const total = rowOf("Whole company", [null]);

  // ── what must be said in words
  const last = years.at(-1)!;
  const said = (list: Period[]): string => (list.length > 2 && list.at(-1)!.year! - list[0].year! === list.length - 1 ? `the years ${list[0].head} to ${list.at(-1)!.head}` : list.map((p) => p.head).join(", ").replace(/, (?=\d+$)/, " and "));
  // why the first years are missing is said only when the job has stored it (ingest/companies/job.py, NOT_NOW), and of the first year shown
  const recut = stored.measures.some((m) => m.segment !== null && m.value === null && m.detail?.endsWith(`; comparable from ${known[0].start}`));
  const holes = years.filter((p) => p.year! > known[0].year! && p.year! < period.year! && !known.includes(p));
  const notes = [
    ...(period !== last ? [`Fiscal ${period.head} is the newest year whose segments could be read.`] : []),
    ...(known[0] !== years[0] ? [recut ? `Comparable since ${known[0].head}: the company’s earlier reports give the segments in another way.` : `Figures by segment could be read from ${known[0].head} on.`] : []),
    ...(holes.length ? [`Figures by segment could not be read for ${said(holes)}.`] : []),
    ...(!profitLine ? ["Profit by segment could not be read from the company’s data files for any of these years."]
      : profitNow ? []
      : [`${profitName} by segment could not be read for ${period.head}; ${said(profitYears)} ${profitYears.length > 1 ? "stand" : "stands"} under “More detail”.`]),
    ...(["revenue", ...(profitNow ? [profitLine!] : [])].flatMap((id) => (addsUp(id, period) ? [] : [`The rows do not add up to the company’s total ${id === "revenue" ? "revenue" : lower(profitName)}.`]))),
  ];

  // ── every year, one table for each line
  const cellOf = (found: Amount | null, unit: (value: number) => string): Cell => (found
    ? { text: unit(found.value), full: longMoney(found.value), value: found.value, reason: null, restated: found.restated, failed: found.failed }
    : { text: "none", full: NONE, value: null, reason: NONE, restated: false, failed: [] });
  const table = (id: string, label: string, words: string, periods: Period[]) => {
    const rows = [...inside, ...outside, ["Whole company", [null]] as [string, null[]]].map(([name, names], i) => ({ name, names, i, amounts: periods.map((p) => amount(id, names, p)) }))
      .filter(({ amounts }) => amounts.some((one) => one !== null));
    const unit = oneUnit(rows.flatMap(({ amounts }) => amounts.flatMap((one) => one?.value ?? []))) ?? ((value: number) => short(value, "money"));
    const place = new Map(segments.map(({ name }, i) => [name, i]));
    const order = ({ name, i }: { name: string; i: number }): number => (i < inside.size ? (place.get(name) ?? inside.size) : i + 1);
    return {
      label, periods,
      rows: rows.sort((a, b) => order(a) - order(b)).map(({ name, i, amounts }): Row => ({
        id: `${id} ${i}`, label: name, words,
        cells: amounts.map((one) => cellOf(one, unit)),
        details: periods.map((p, n): Detail => amounts[n]?.detail ?? { period: p.name, text: upper(NONE), empty: true, from: [], reports: [], notes: [] }).reverse(),
      })),
    };
  };

  return {
    period, revenue,
    profit: profitLine && profitNow ? { label: profitName, words: line(profitLine)?.meaning ?? profitName } : null,
    hasGrowth: segments.some((row) => row.growth !== null),
    hasShares: segments.some((row) => row.share !== null),
    hasMargins: segments.some((row) => row.profit?.under),
    segments, total, notes,
    outside: parts.length ? { row: rowOf("Not in a segment", null), parts } : null,
    every: [
      table("revenue", `${revenue.label} by segment`, revenue.words, known),
      ...(profitLine && profitYears.length ? [table(profitLine, `${profitName} by segment`, line(profitLine)?.meaning ?? profitName, profitYears)] : []),
    ],
  };
}
