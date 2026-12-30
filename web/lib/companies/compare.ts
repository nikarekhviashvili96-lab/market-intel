// What Compare shows (SPEC-0026 REQ-2614, REQ-2615, §4a; PLAN-0017 T8): two to four companies side by side, one angle at a time. The
// choice of companies, the angle and the period stand in the address and nowhere else. Every value, reason and source is made by ./view
// from the stored rows, as on a company's own page; which measures an angle holds is read from the registry's stored `places`. Nothing is
// calculated here but the price line, which starts every company at 100 (lib/compare.ts).
import { compareLines } from "@/lib/compare";
import { formatAxisDate, formatDate, formatValue } from "@/lib/format";
import type { Point } from "@/lib/observations";
import { parseCompany, type CompanyRow, type Definition, type MeasureRow, type Stored } from "./load";
import { best } from "./peer-rules";
import { calculated, NONE, playbookOf } from "./playbooks";
import { buildPage, MEASURE_ORDER, NO_DIVISOR, NO_MEANING, type Detail, type Page, type Period, type Report } from "./view";
import { NOT_CALCULATED, SHORT_REASONS, shortMoney, upper, type Unit } from "./words";

export const MOST = 4;
export const FEWEST = 2;
/** More names than this in one address are not looked at: nobody chooses so many, and each costs a comparison with the list. */
const NAMES = 24;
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
/** A company that is no financial one but files under other accounting rules: its figures are not read yet. Compare's own reason. */
export const OTHER_RULES = "not covered yet: it files under other accounting rules";
/** Closes are stored, but none on a day the other lines have too. Compare's own reason, of "Price over time" only. */
export const NO_SHARED_DAY = "no close on a day shared with the others";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export type Choice = { /** Tickers (BRK-B) or ids, as the address names them. */ companies: string[]; angle: AngleId; period: PeriodId };

/** The address of one comparison: always whole, so that a copied one opens the same view whatever the defaults become. */
export function compareAddress({ companies, angle, period }: Choice): string {
  return `/companies/compare?companies=${companies.map(encodeURIComponent).join(",")}&angle=${angle}&period=${period}`;
}

/** What an address asks for, with a sentence for everything of it that was not taken. `companies` may stand once, the names parted by
 *  commas, or once for each name (the form that chooses them sends it so). A name twice counts once. Which four are shown is decided
 *  when the names are known to be companies (./load `loadCompared`): an unknown name takes nobody's place. */
export function parseChoice(params: Record<string, string | string[] | undefined>): { choice: Choice; notes: string[] } {
  const one = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));
  const notes: string[] = [];
  const asked = [params.companies ?? []].flat().flatMap((text) => text.split(",")).map((text) => text.trim()).filter(Boolean).slice(0, NAMES);
  const names: string[] = [];
  for (const text of asked) {
    const wanted = parseCompany(text);
    const name = wanted === null ? null : "id" in wanted ? wanted.id : wanted.ticker;
    if (name === null) notes.push("One name in the address is not a company’s ticker and was left out.");
    else if (!names.includes(name)) names.push(name);
  }
  const angle = ANGLES.find(({ id }) => id === one(params.angle))?.id;
  const period = PERIODS.find(({ id }) => id === one(params.period))?.id;
  if (one(params.angle) && !angle) notes.push("The address names an angle that does not exist, so the first one is shown.");
  if (one(params.period) && !period) notes.push("The address names a period that does not exist, so the fiscal year is shown.");
  return { choice: { companies: names, angle: angle ?? "growth", period: period ?? "year" }, notes: [...new Set(notes)] };
}

/** The sentence for the companies beyond four. */
export const overNote = (over: readonly string[]): string => `Compare shows at most four companies: ${over.join(", ")} ${over.length === 1 ? "was" : "were"} left out.`;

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
export type CompareCell = { text: string; /** null: nothing to draw. */ value: number | null; reason: string | null; best: boolean; /** A few words under the figure that change how it is read. */ note?: string; detail: Detail };
export type CompareRow = { id: string; label: string; words: string; unit: Unit; cells: CompareCell[] };
export type Compare = {
  columns: Column[];
  /** Fiscal years that end at different times, twelve months that are a fiscal year, closes of different days. */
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

type One = { stored: Stored; page: Page | null; shown: Period | null; from: number; column: Column };
const fits = (company: CompanyRow): boolean => company.kind === "ordinary" && company.accounting_rules === "us_gaap";
const none = (period: string, text: string): Detail => ({ period, text, empty: true, from: [], reports: [], notes: [] });

/** The companies with a hidden figure, those with the same failed checks named together: "A, B (the balance sheet balances); C (…)". */
function failedOf(hidden: ReadonlyMap<string, ReadonlySet<string>>): string {
  const same = new Map<string, string[]>();
  for (const [short, names] of hidden) same.set([...names].sort().join(", "), [...(same.get([...names].sort().join(", ")) ?? []), short]);
  return [...same].map(([names, shorts]) => `${shorts.join(", ")} (${names})`).join("; ");
}

/** One line whenever the latest fiscal years do not all end in the same month of the same year, naming each (REQ-2615, AC-2615):
 *  it covers year ends in different months and latest fiscal years that are not the same year. `end` is the last day of the year shown. */
export function warningsOf(companies: { short: string; end: string | null }[]): string[] {
  const read = companies.filter((c): c is { short: string; end: string } => c.end !== null);
  if (new Set(read.map((c) => c.end.slice(0, 7))).size < 2) return [];
  return [`Fiscal years end at different times: ${read.map((c) => `${c.short} ${MONTHS[Number(c.end.slice(5, 7)) - 1]} ${c.end.slice(0, 4)}`).join(", ")}.`];
}

/** One line when the market multiples of the companies rest on stored closes of different days, naming each day. */
export function closesWarning(companies: { short: string; days: readonly string[] }[]): string[] {
  const priced = companies.filter((c) => c.days.length);
  if (new Set(priced.flatMap((c) => c.days)).size < 2) return [];
  return [`The market multiples use stored closes of different days: ${priced.map((c) => `${c.short} ${c.days.map(formatDate).join(" and ")}`).join(", ")}.`];
}

const STEPS = [[1e12, "trn"], [1e9, "bn"], [1e6, "M"]] as const;
/** Amounts of one row in one unit, that of the largest among them, as a company's own page cuts an amount (./words): "0.78bn" beside
 *  "−3.50bn". An amount that would read as zero in it keeps its own unit ("4.0M"). Null when the largest is under a million: then each is written out whole. */
export function oneUnit(values: readonly number[]): ((value: number) => string) | null {
  const top = Math.max(0, ...values.map(Math.abs));
  const step = STEPS.find(([unit]) => top >= unit * 0.9995);
  if (!step) return null;
  const digits = step[1] === "M" ? (top >= 9.95e6 ? 0 : 1) : top / step[0] >= 99.95 ? 1 : 2;
  return (value) => {
    const text = formatValue(value / step[0], "", digits);
    return value !== 0 && !/[1-9]/.test(text) ? shortMoney(value) : `${text}${step[1]}`;
  };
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
      stored, page, shown, from,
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
  /** The stored rows of the period a company's column shows. */
  const stands = ({ stored, shown }: One): MeasureRow[] => (shown ? stored.measures.filter((m) => m.segment === null && (shown.year === null ? m.basis === "last twelve months" : m.basis === "fiscal year" && m.fiscal_year === shown.year)) : []);
  const shownRows = new Map(all.map((one) => [one, stands(one)]));

  const cellOf = (one: One, id: string): CompareCell & { netCash: boolean; version: number | null } => {
    const { page, from, column, stored } = one;
    const off = { value: null, best: false, netCash: false, version: null };
    if (stored.company.kind !== "ordinary") return { ...off, text: SHORT_REASONS[NO_FIT], reason: NO_FIT, detail: none(column.short, `${upper(NO_FIT)}: its figures come with the banks’ method.`) };
    if (!fits(stored.company)) return { ...off, text: "not covered yet", reason: OTHER_RULES, detail: none(column.short, `${upper(OTHER_RULES)}.`) };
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
    const version = shownRows.get(one)!.find((m) => m.measure_id === id)?.measure_version ?? null;
    return { text: cell.text, value: cell.value, reason: null, best: false, netCash: cell.text === "net cash", version, detail };
  };
  const rowsOf = (ids: string[]): CompareRow[] => ids.flatMap((id) => {
    const definition = definitions.get(id);
    if (!definition) return [];
    const cells = all.map((one) => cellOf(one, id));
    // a row without a figure for any of them is not shown; "not meaningful" is something to read
    if (!cells.some((cell) => cell.value !== null || cell.text === NO_MEANING)) return [];
    // figures made with two versions of a measure's definition are not one measure: none of them is the best, and each cell says so
    const versions = cells.flatMap((cell, i) => (cell.value !== null && cell.version !== null ? [[all[i].column.short, cell.version] as const] : []));
    const mixed = new Set(versions.map(([, version]) => version)).size > 1;
    const said = mixed ? `No best is marked in this row: the figures were made with different versions of this measure’s definition (${versions.map(([short, version]) => `${short} version ${version}`).join(", ")}).` : null;
    const top = mixed ? [] : best(definition, cells.map(({ value, netCash }) => ({ value, failed: false, netCash })));
    const amount = definition.unit === "money" ? oneUnit(cells.flatMap((cell) => cell.value ?? [])) : null;
    return [{
      id, label: definition.label, words: definition.words, unit: definition.unit,
      cells: cells.map(({ text, value, reason, detail }, i) => ({ text: amount && value !== null ? amount(value) : text, value, reason, detail: said && value !== null ? { ...detail, notes: [said, ...detail.notes] } : detail, best: top.includes(i) })),
    }];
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
  // the closes behind the multiples that are shown: one hidden behind a failed check is not counted
  const multiples = new Set(placed("market multiples"));
  const closes = read.map((one) => ({ short: one.column.short, days: [...new Set(shownRows.get(one)!.flatMap((m) => (multiples.has(m.measure_id) && m.value !== null && m.close_day && !m.failed_checks.length ? [m.close_day] : [])))].sort() }));
  return {
    columns: all.map(({ column }) => column),
    warnings: [
      ...warningsOf(read.map(({ page, column }) => ({ short: column.short, end: page!.years.at(-1)!.end }))),
      ...(same.length ? [`No quarterly report since the year end, so the last twelve months are the fiscal year: ${same.join(", ")}.`] : []),
      ...closesWarning(closes),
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
  /** The newest day of any line: the right edge of the picture. */
  end: string;
  lines: { id: string; place: number; short: string; points: [day: string, value: number][]; last: number; /** Its own last close. */ day: string; /** It ends before the newest line does. */ older: boolean }[];
};

/** Price over time (REQ-2614): the stored closes of the last year, every line at 100 on the first day all of them have. Each line
 *  carries the day of its own last close, and says so when that is older than the newest. A company without a stored close has no
 *  line and its cell says so; one whose closes share no day with the others says that. `lines` is null when no line can be drawn. */
export function priceLines(columns: readonly Column[], closes: ReadonlyMap<string, readonly Point[]>): { lines: PriceLines | null; row: CompareRow } {
  const stored = (c: Column): readonly Point[] => (c.ticker && closes.get(c.ticker)) || [];
  const { rows, start, last, missing } = compareLines(columns.map((c) => ({ id: c.id, points: stored(c) })), "1Y", "earliest");
  const end = rows.length ? String(rows.at(-1)!.date) : "";
  const drawn = columns.filter((c) => start !== null && !missing.includes(c.id)).map((c) => {
    const points = rows.flatMap((r): [string, number][] => (typeof r[c.id] === "number" ? [[String(r.date), r[c.id] as number]] : []));
    const day = points.at(-1)![0];
    return { id: c.id, place: c.place, short: c.short, points, last: last[c.id], day, older: day < end };
  });
  const row: CompareRow = {
    id: "price", label: "Price at the last close, from 100", words: "The stored closing price, with the close of the first day shown set to 100 for every company. Dividends are not counted in.", unit: "times",
    cells: columns.map((c): CompareCell => {
      const line = drawn.find((one) => one.id === c.id);
      if (line && start !== null) {
        const older = line.older ? `last stored close ${formatDate(line.day)}` : undefined;
        return {
          text: line.last.toFixed(1), value: line.last, reason: null, best: false, note: older,
          detail: { period: `${c.short}: ${formatDate(start)} to ${formatDate(line.day)}`, text: `${line.last.toFixed(1)}, from 100 on ${formatDate(start)}`, empty: false, from: [], reports: [], notes: [...(older ? [`${upper(older)}: its line ends there, before the newest of the others (${formatDate(end)}).`] : []), "From the closes the site stores."] },
        };
      }
      const reason = stored(c).length ? NO_SHARED_DAY : NO_PRICE;
      return { text: reason === NO_PRICE ? NO_PRICE : "no shared day", value: null, reason, best: false, detail: none(c.short, reason === NO_PRICE ? `${upper(NO_PRICE)}.` : `${upper(NO_SHARED_DAY)}: its closes are stored, but its line cannot start at 100 on the same day as theirs.`) };
    }),
  };
  return { lines: start !== null && drawn.length ? { start, end, lines: drawn } : null, row };
}
