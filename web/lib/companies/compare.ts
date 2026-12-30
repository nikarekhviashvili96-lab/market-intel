// What Compare shows (SPEC-0026 REQ-2614, REQ-2615, §4a; PLAN-0017 T8): two to four companies side by side, one angle at a time. The
// choice of companies, the angle and the period stand in the address and nowhere else. Every value, reason and source is made by ./view
// from the stored rows, as on a company's own page; which measures an angle holds is read from the registry's stored `places`. Nothing is
// calculated here but the price line, which starts every company at 100 (lib/compare.ts).
import { compareLines } from "@/lib/compare";
import { formatAxisDate, formatDate } from "@/lib/format";
import type { Point } from "@/lib/observations";
import { parseCompany, type CompanyRow, type Definition, type Stored } from "./load";
import { best } from "./peer-rules";
import { calculated, NONE, playbookOf } from "./playbooks";
import { buildPage, MEASURE_ORDER, NO_DIVISOR, NO_MEANING, type Detail, type Page, type Report } from "./view";
import { NOT_CALCULATED, SHORT_REASONS, upper, type Unit } from "./words";

export const MOST = 4;
export const FEWEST = 2;
/** The seven angles of §4a in its order. `place` is the registry's own name of the angle; `lead` the measure its chart draws. */
export const ANGLES = [
  { id: "growth", title: "Growth", place: "growth", lead: "revenue_growth" },
  { id: "profitability", title: "Profitability", place: "profitability", lead: "operating_margin" },
  { id: "quality", title: "Quality and returns", place: "quality and returns", lead: "return_on_operating_assets" },
  { id: "debt", title: "Debt", place: "debt", lead: "net_debt_to_ebitda" },
  { id: "multiples", title: "Market multiples", place: "market multiples", lead: "ev_to_ebitda" },
  { id: "price", title: "Price over time", place: null, lead: null },
  { id: "industry", title: "Industry", place: null, lead: null },
] as const;
export type AngleId = (typeof ANGLES)[number]["id"];
export const PERIODS = [
  { id: "year", title: "Fiscal year" },
  { id: "twelve", title: "Last twelve months" },
] as const;
export type PeriodId = (typeof PERIODS)[number]["id"];
/** What the four small pictures on top draw: who earns more, who grows, who owes, what costs more. */
export const GLANCE: { angle: AngleId; measure: string }[] = [
  { angle: "profitability", measure: "operating_margin" },
  { angle: "growth", measure: "revenue_growth" },
  { angle: "debt", measure: "net_debt_to_ebitda" },
  { angle: "multiples", measure: "ev_to_ebitda" },
];
const FAILED = "audit check failed";
const NO_FIT = "does not fit this kind of company";
const NO_PRICE = "no stored price";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export type Choice = { /** Tickers (BRK-B) or ids, as the address names them. */ companies: string[]; angle: AngleId; period: PeriodId };

/** The address of one comparison: always whole, so that a copied one opens the same view whatever the defaults become. */
export function compareAddress({ companies, angle, period }: Choice): string {
  return `/companies/compare?companies=${companies.map(encodeURIComponent).join(",")}&angle=${angle}&period=${period}`;
}

/** What an address asks for, with a sentence for everything of it that was not taken. `companies` may stand once, the names parted by
 *  commas, or once for each name (the form that chooses them sends it so). */
export function parseChoice(params: Record<string, string | string[] | undefined>): { choice: Choice; notes: string[] } {
  const one = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));
  const notes: string[] = [];
  const asked = [params.companies ?? []].flat().flatMap((text) => text.split(",")).map((text) => text.trim()).filter(Boolean);
  const names: string[] = [];
  for (const text of asked) {
    const wanted = parseCompany(text);
    const name = wanted === null ? null : "id" in wanted ? wanted.id : wanted.ticker;
    if (name === null) notes.push("One name in the address is not a company’s ticker and was left out.");
    else if (!names.includes(name)) names.push(name);
  }
  if (names.length > MOST) notes.push(`Compare shows at most four companies: ${names.slice(MOST).join(", ")} ${names.length - MOST === 1 ? "was" : "were"} left out.`);
  const angle = ANGLES.find(({ id }) => id === one(params.angle))?.id;
  const period = PERIODS.find(({ id }) => id === one(params.period))?.id;
  if (one(params.angle) && !angle) notes.push("The address names an angle that does not exist, so the first one is shown.");
  if (one(params.period) && !period) notes.push("The address names a period that does not exist, so the fiscal year is shown.");
  return { choice: { companies: names.slice(0, MOST), angle: angle ?? "growth", period: period ?? "year" }, notes: [...new Set(notes)] };
}

export type Column = {
  id: string;
  /** As the address names it. */
  key: string;
  /** The ticker, or the name of a company without one. */
  short: string;
  name: string;
  ticker: string | null;
  href: string;
  /** Its place among the chosen: its colour and its stroke, the same on every angle. */
  place: number;
  /** "FY2026", "12m to Sep 2026" (a narrow column's width; the whole name is `periodName`); null when nothing of it could be read or nothing fits it. */
  period: string | null;
  periodName: string | null;
};
export type CompareCell = { text: string; /** null: nothing to draw. */ value: number | null; reason: string | null; best: boolean; detail: Detail };
export type CompareRow = { id: string; label: string; words: string; unit: Unit; cells: CompareCell[] };
export type Compare = {
  columns: Column[];
  /** Year ends in different months, latest fiscal years that are not the same year, and twelve months that are a fiscal year. */
  warnings: string[];
  /** A failed audit check, company by company: the one plain line. */
  failed: string | null;
  angles: Partial<Record<AngleId, CompareRow[]>>;
  glance: { angle: AngleId; row: CompareRow }[];
  /** The playbook all of them share; null when they share none, and then there is no angle "Industry". */
  industry: string | null;
  reports: Report[];
  more: { short: string; href: string; period: string | null; reports: number[] }[];
};

type One = { stored: Stored; page: Page | null; from: number; column: Column };
const fits = (company: CompanyRow): boolean => company.kind === "ordinary" && company.accounting_rules === "us_gaap";
const none = (period: string, text: string): Detail => ({ period, text, empty: true, from: [], reports: [], notes: [] });

/** The companies with a hidden figure, those with the same failed checks named together: "A, B (the balance sheet balances); C (…)". */
function failedOf(hidden: ReadonlyMap<string, ReadonlySet<string>>): string {
  const same = new Map<string, string[]>();
  for (const [short, names] of hidden) same.set([...names].sort().join(", "), [...(same.get([...names].sort().join(", ")) ?? []), short]);
  return [...same].map(([names, shorts]) => `${shorts.join(", ")} (${names})`).join("; ");
}

/** The year ends and the latest fiscal years, named whenever they are not the same for all (REQ-2615, AC-2615). */
export function warningsOf(companies: { short: string; month: number; year: number | null }[]): string[] {
  const read = companies.filter((c) => c.year !== null);
  const out: string[] = [];
  if (new Set(read.map((c) => c.month)).size > 1) out.push(`The fiscal years end in different months: ${read.map((c) => `${c.short} in ${MONTHS[c.month - 1]}`).join(", ")}.`);
  if (new Set(read.map((c) => c.year)).size > 1) out.push(`The latest filed fiscal years differ: ${read.map((c) => `${c.short} ${c.year}`).join(", ")}.`);
  return out;
}

export function buildCompare(chosen: readonly Stored[], period: PeriodId): Compare {
  const reports: Report[] = [];
  const all = chosen.map((stored, place): One => {
    const { company } = stored;
    // every measure gets one more place, so that ./view keeps those of the market multiples too: Compare is where they are shown
    const kept = { ...stored, reading: null, checks: [], definitions: stored.definitions.map((d) => ({ ...d, places: [...d.places, "compare"] })), measures: period === "year" ? stored.measures.filter((m) => m.basis === "fiscal year") : stored.measures };
    const page = fits(company) && stored.measures.length ? buildPage(kept) : null;
    const shown = page ? (page.twelve ?? page.years.at(-1) ?? null) : null;
    const from = reports.length;
    reports.push(...(page?.reports ?? []));
    const key = company.ticker ?? company.id;
    return {
      stored, page, from,
      column: {
        id: company.id, key, short: company.ticker ?? company.name, name: company.name, ticker: company.ticker, href: `/companies/${encodeURIComponent(key)}`, place,
        period: shown ? (shown.year === null ? `12m to ${formatAxisDate(shown.end)}` : `FY${shown.year}`) : null,
        periodName: shown?.name ?? null,
      },
    };
  });

  const definitions = new Map<string, Definition>();
  for (const { stored } of all) for (const d of stored.definitions) if ((definitions.get(d.id)?.version ?? -1) < d.version) definitions.set(d.id, d);
  const order = (id: string): number => (MEASURE_ORDER.indexOf(id) + 1 || MEASURE_ORDER.length + 1) - 1;
  const hidden = new Map<string, Set<string>>();

  const cellOf = ({ page, from, column, stored }: One, id: string): CompareCell & { netCash: boolean } => {
    const off = { value: null, best: false, netCash: false };
    if (!fits(stored.company)) return { ...off, text: SHORT_REASONS[NO_FIT], reason: NO_FIT, detail: none(column.short, `${upper(NO_FIT)}: its figures come with the banks’ method.`) };
    const row = page && [...page.more.measures, ...(page.more.priced?.rows ?? [])].find((r) => r.id === id);
    const cell = row?.cells.at(-1);
    const found = row?.details.find((d) => d.period === column.periodName);
    if (!cell || !found) return { ...off, text: NOT_CALCULATED, reason: NOT_CALCULATED, detail: none(column.periodName ? `${column.short}: ${column.periodName}` : column.short, `${upper(NOT_CALCULATED)}.`) };
    const detail: Detail = { ...found, period: `${column.short}: ${found.period}`, reports: found.reports.map((n) => n + from) };
    // a figure that rests on a failed audit check is not shown here (REQ-2615): the cell says why, and the company's own page shows it
    if (cell.value !== null && cell.failed.length) {
      hidden.set(column.short, new Set([...(hidden.get(column.short) ?? []), ...cell.failed]));
      return { ...off, text: SHORT_REASONS[FAILED], reason: FAILED, detail: { ...none(detail.period, `${upper(FAILED)}: ${cell.failed.join(", ")}. The figure stands on the company’s own page.`), reports: detail.reports } };
    }
    if (cell.reason === NO_DIVISOR || cell.text === "no meaning") return { ...off, text: NO_MEANING, reason: /^net_debt_to_ebitda/.test(id) ? null : cell.reason, detail };
    if (cell.value === null) return { ...off, text: SHORT_REASONS[cell.reason ?? ""] ?? cell.reason ?? NOT_CALCULATED, reason: cell.reason, detail };
    return { text: cell.text, value: cell.value, reason: null, best: false, netCash: cell.text === "net cash", detail };
  };
  const rowsOf = (ids: string[]): CompareRow[] => ids.flatMap((id) => {
    const definition = definitions.get(id);
    if (!definition) return [];
    const cells = all.map((one) => cellOf(one, id));
    // a row without a figure for any of them is not shown; "not meaningful" is something to read
    if (!cells.some((cell) => cell.value !== null || cell.text === NO_MEANING)) return [];
    const top = best(definition, cells.map(({ value, netCash }) => ({ value, failed: false, netCash })));
    return [{ id, label: definition.label, words: definition.words, unit: definition.unit, cells: cells.map(({ text, value, reason, detail }, i) => ({ text, value, reason, detail, best: top.includes(i) })) }];
  });
  const placed = (place: string): string[] => [...definitions.values()].filter((d) => d.places.includes(place)).map((d) => d.id).sort((a, b) => order(a) - order(b) || a.localeCompare(b));

  // "Industry" only when all share a playbook
  const books = all.map(({ stored }) => [stored.industry?.playbook, stored.industry?.second_playbook].filter((name): name is string => Boolean(name) && name !== NONE));
  const shared = playbookOf(books[0]?.find((name) => books.every((own) => own.includes(name))) ?? null);
  const angles: Compare["angles"] = {};
  for (const angle of ANGLES) if (angle.place) angles[angle.id] = rowsOf(placed(angle.place));
  if (shared) angles.industry = rowsOf(calculated(shared).map((measure) => measure.id));

  const read = all.filter(({ page }) => page?.years.length);
  const same = period === "twelve" ? read.filter(({ page }) => page!.twelve === null).map(({ column }) => column.short) : [];
  return {
    columns: all.map(({ column }) => column),
    warnings: [
      ...warningsOf(read.map(({ stored, page, column }) => ({ short: column.short, month: stored.company.year_end_month, year: page!.years.at(-1)!.year }))),
      ...(same.length ? [`No quarterly report since the year end, so the last twelve months are the fiscal year: ${same.join(", ")}.`] : []),
    ],
    failed: hidden.size ? `An audit check failed, so the figures that rest on it are left empty here: ${failedOf(hidden)}.` : null,
    angles,
    glance: GLANCE.flatMap(({ angle, measure }) => angles[angle]?.filter((row) => row.id === measure).map((row) => ({ angle, row })) ?? []),
    industry: shared?.title ?? null,
    reports,
    more: all.map(({ column, page, from }) => ({ short: column.short, href: column.href, period: column.periodName, reports: (page?.reports ?? []).map((_, i) => i + from) })),
  };
}

export type PriceLines = {
  /** The day every line reads 100. */
  start: string;
  end: string;
  lines: { place: number; short: string; points: [day: string, value: number][]; last: number }[];
};

/** Price over time (REQ-2614): the stored closes of the last year, every line at 100 on the first day all of them have. A company
 *  without a stored close has no line and its cell says so. `lines` is null when no line can be drawn. */
export function priceLines(columns: readonly Column[], closes: ReadonlyMap<string, readonly Point[]>): { lines: PriceLines | null; row: CompareRow } {
  const { rows, start, last, missing } = compareLines(columns.map((c) => ({ id: c.id, points: (c.ticker && closes.get(c.ticker)) || [] })), "1Y");
  const end = rows.length ? String(rows.at(-1)!.date) : "";
  const row: CompareRow = {
    id: "price", label: "Price now, from 100", words: "The stored closing price, with the close of the first day shown set to 100 for every company. Dividends are not counted in.", unit: "times",
    cells: columns.map((c): CompareCell => {
      const drawn = start !== null && !missing.includes(c.id);
      const period = drawn ? `${c.short}: ${formatDate(start)} to ${formatDate(end)}` : c.short;
      return drawn
        ? { text: last[c.id].toFixed(1), value: last[c.id], reason: null, best: false, detail: { period, text: `${last[c.id].toFixed(1)}, from 100 on ${formatDate(start)}`, empty: false, from: [], reports: [], notes: ["From the closes the site stores."] } }
        : { text: NO_PRICE, value: null, reason: NO_PRICE, best: false, detail: none(period, `${upper(NO_PRICE)}.`) };
    }),
  };
  const lines = columns.filter((c) => start !== null && !missing.includes(c.id)).map((c) => ({ place: c.place, short: c.short, last: last[c.id], points: rows.flatMap((r): [string, number][] => (typeof r[c.id] === "number" ? [[String(r.date), r[c.id] as number]] : [])) }));
  return { lines: start !== null && lines.length ? { start, end, lines } : null, row };
}
