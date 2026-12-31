// What Compare shows (SPEC-0026 REQ-2614, REQ-2615, §4a; PLAN-0017 T8): two to four companies side by side, one angle at a time. The
// choice of companies, the angle and the period stand in the address and nowhere else. Every value, reason and source is made by ./view or
// ./quarters from the stored rows, as on a company's own page; which measures an angle holds is read from the registry's stored `places`.
// The periods are those of the site's one switch (./periods). Quarters of companies with different fiscal years stand side by side by the
// calendar: the first company's quarter ends lead, and each other's nearest one stands beside. Nothing is calculated here but the price line, which starts every company at 100 (lib/compare.ts).
import { compareLines } from "@/lib/compare";
import { formatDate } from "@/lib/format";
import type { Point } from "@/lib/observations";
import { parseCompany, type CompanyRow, type Definition, type MeasureRow, type Stored } from "./load";
import { best } from "./peer-rules";
import { annualOnly, everyMeasure, VIEWS, type View } from "./periods";
import { calculated, NONE, playbookOf } from "./playbooks";
import { buildQuarters, LAST, match, MOST_APART, NO_QUARTERS, NO_VALUE, QUARTERS_UNREAD, whyNone, type Quarters } from "./quarters";
import { buildPage, MEASURE_ORDER, NO_DIVISOR, NO_MEANING, type Detail, type Page, type Period, type Report } from "./view";
import { NOT_CALCULATED, oneUnit, SHORT_REASONS, upper, type Unit } from "./words";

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
/** In the quarterly view: the other company has no quarter near enough. Compare's own reason, as are those of `whyNone`. */
export const NONE_NEAR = `no quarter end within ${MOST_APART} days`;
/** Closes are stored, but none on a day the other lines have too. Compare's own reason, of "Price over time" only. */
export const NO_SHARED_DAY = "no close on a day shared with the others";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export type Choice = { /** Tickers (BRK-B) or ids, as the address names them. */ companies: string[]; angle: AngleId; period: View };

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
  const period = VIEWS.find(({ id }) => id === one(params.period))?.id;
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
  /** "FY2026", "12 months", "Q3 FY2026" (a narrow column's width; the whole name is `periodName`); null when nothing of it could be read or nothing fits it. */
  period: string | null;
  /** The day it ended. */
  ends: string | null;
  periodName: string | null;
};
export type CompareCell = { text: string; /** null: nothing to draw. */ value: number | null; reason: string | null; best: boolean; /** A few words under the figure that change how it is read. */ note?: string; detail: Detail };
export type CompareRow = { id: string; label: string; words: string; unit: Unit; cells: CompareCell[]; /** What its values are over, where that is not simply the quarter. */ over?: string };
/** One measure over the quarters, the newest first: in each the first company's quarter end, and beside it each other's own. */
export type ByQuarter = { row: CompareRow; places: { head: string; end: string; row: CompareRow; /** Each company's own quarter end; null: none is near enough. */ ends: (string | null)[] }[] };
export type Compare = {
  columns: Column[];
  /** Fiscal years that end at different times, twelve months that are a fiscal year, closes of different days. */
  warnings: string[];
  /** A failed audit check, company by company: the one plain line. */
  failed: string | null;
  angles: Partial<Record<AngleId, CompareRow[]>>;
  glance: { angle: AngleId; row: CompareRow }[];
  /** Only in the quarterly view: the same angles over the last eight quarters, and whose quarters lead, as "Invented Works’" or "Invented Tools Company’s". */
  quarters: { lead: string; angles: Partial<Record<AngleId, ByQuarter[]>> } | null;
  /** The playbook all of them share; null when they share none, and then there is no angle "Industry". */
  industry: string | null;
  reports: Report[];
  more: { short: string; href: string; period: string | null; reports: number[] }[];
};

/** `seats`: in the quarterly view its own quarter in each place, the newest place first. */
type One = { stored: Stored; page: Page | null; shown: Period | null; from: number; column: Column; quarters: Quarters | null; seats: (Period | null)[] };
const fits = (company: CompanyRow): boolean => company.kind === "ordinary" && company.accounting_rules === "us_gaap";
const none = (period: string, text: string): Detail => ({ period, text, empty: true, from: [], reports: [], notes: [] });

/** What a column says of its period. */
const named = (shown: Period | null): Pick<Column, "period" | "periodName" | "ends"> => ({ period: shown && (shown.head.startsWith("Q") ? shown.head : shown.year === null ? "12 months" : `FY${shown.year}`), periodName: shown?.name ?? null, ends: shown && formatDate(shown.end) });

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

export function buildCompare(chosen: readonly Stored[], period: View): Compare {
  const reports: Report[] = [];
  const quarterly = period === "quarter";
  const all = chosen.map((stored, place): One => {
    const { company } = stored;
    const page = fits(company) && stored.measures.length ? buildPage({ ...everyMeasure(period === "twelve" ? stored : annualOnly(stored)), reading: null, checks: [] }) : null;
    const quarters = quarterly && page ? buildQuarters(stored, Infinity) : null; // all of them: only the company that leads is cut to eight
    const shown = page && !quarterly ? (page.twelve ?? page.years.at(-1) ?? null) : null;
    const from = reports.length;
    reports.push(...(page?.reports ?? []));
    const key = company.ticker ?? company.id;
    return {
      stored, page, shown, from, quarters, seats: [],
      column: {
        id: company.id, key, short: company.ticker ?? company.name, name: company.name, ticker: company.ticker, href: `/companies/${encodeURIComponent(key)}`, place,
        ...named(shown),
      },
    };
  });
  // the quarters side by side by the calendar: the first company that has any leads
  const lead = all.find((one) => one.quarters);
  if (lead) {
    const led = lead.quarters!.periods.slice(-LAST).map((p) => p.end);
    for (const one of all) {
      const own = one.quarters?.periods ?? [];
      const ends = one === lead ? led : match(led, own.map((p) => p.end));
      one.seats = ends.map((end) => own.find((p) => p.end === end) ?? null).reverse();
      one.shown = one.seats[0];
      Object.assign(one.column, named(one.shown));
    }
  }

  const definitions = new Map<string, Definition>();
  for (const { stored } of all) for (const d of stored.definitions) if ((definitions.get(d.id)?.version ?? -1) < d.version) definitions.set(d.id, d);
  const order = (id: string): number => (MEASURE_ORDER.indexOf(id) + 1 || MEASURE_ORDER.length + 1) - 1;
  const hidden = new Map<string, Set<string>>();
  /** The stored rows of the period a company's column shows. */
  const stands = ({ stored, shown }: One): MeasureRow[] => (shown && !quarterly ? stored.measures.filter((m) => m.segment === null && (shown.year === null ? m.basis === "last twelve months" : m.basis === "fiscal year" && m.fiscal_year === shown.year)) : []);
  const shownRows = new Map(all.map((one) => [one, stands(one)]));

  /** The figure of one company in the period its column shows, or in the quarter of one place. */
  const cellOf = (one: One, id: string, at = 0): CompareCell & { netCash: boolean; version: number | null } => {
    const { page, from, column, stored, quarters } = one;
    const seat = quarterly ? (one.seats[at] ?? null) : one.shown;
    const off = { value: null, best: false, netCash: false, version: null };
    if (stored.company.kind !== "ordinary") return { ...off, text: SHORT_REASONS[NO_FIT], reason: NO_FIT, detail: none(column.short, `${upper(NO_FIT)}: its figures come with the banks’ method.`) };
    if (!fits(stored.company)) return { ...off, text: "not covered yet", reason: OTHER_RULES, detail: none(column.short, `${upper(OTHER_RULES)}.`) };
    if (quarterly && page && !seat) {
      const why = quarters ? NONE_NEAR : whyNone(stored)!;
      const beside = quarters && lead?.seats[at] ? ` of ${lead.column.short}’s ${formatDate(lead.seats[at].end)}` : "";
      return { ...off, text: quarters ? "none near" : "no quarters", reason: why, detail: none(column.short, `${upper(why)}${beside}.`) };
    }
    const row = quarterly ? quarters?.rows.get(id) : page && [...page.more.measures, ...(page.more.priced?.rows ?? [])].find((r) => r.id === id);
    const cell = row?.cells.at(quarterly ? quarters!.periods.indexOf(seat!) : -1);
    const found = row?.details.find((d) => d.period === seat?.name);
    if (!cell || !found) return { ...off, text: NOT_CALCULATED, reason: NOT_CALCULATED, detail: none(seat ? `${column.short}: ${seat.name}` : column.short, `${upper(NOT_CALCULATED)}.`) };
    const detail: Detail = { ...found, period: `${column.short}: ${found.period}`, reports: found.reports.map((n) => n + from) };
    // a figure that rests on a failed audit check is not shown here (REQ-2615): the cell says why, and the company's own page shows it
    if (cell.value !== null && cell.failed.length) {
      hidden.set(column.short, new Set([...(hidden.get(column.short) ?? []), ...cell.failed]));
      return { ...off, text: SHORT_REASONS[FAILED], reason: FAILED, detail: { ...none(detail.period, `${upper(FAILED)}: ${cell.failed.join(", ")}. The figure stands on the company’s own page.`), reports: detail.reports } };
    }
    if (cell.reason === NO_DIVISOR || cell.text === "no meaning") return { ...off, text: NO_MEANING, reason: /^net_debt_to_ebitda/.test(id) ? null : cell.reason, detail };
    if (cell.value === null) return { ...off, text: cell.text, reason: cell.reason, detail };
    const version = (quarterly ? quarters?.stands(id, seat!.end)?.item_version : shownRows.get(one)!.find((m) => m.measure_id === id)?.measure_version) ?? null;
    const note = [cell.calculated && "calculated", cell.restated && quarterly && "restated"].filter(Boolean).join(", ");
    return { text: cell.text, value: cell.value, reason: null, best: false, netCash: cell.text === "net cash", version, detail, ...(note && { note }) };
  };
  const rowsOf = (ids: string[], at = 0): CompareRow[] => ids.flatMap((id) => {
    const definition = definitions.get(id);
    if (!definition) return [];
    const cells = all.map((one) => cellOf(one, id, at));
    // a row without a figure for any of them is not shown; "not meaningful" is something to read
    if (!cells.some((cell) => cell.value !== null || cell.text === NO_MEANING)) return [];
    // figures made with two versions of a measure's definition are not one measure: none of them is the best, and each cell says so
    const versions = cells.flatMap((cell, i) => (cell.value !== null && cell.version !== null ? [[all[i].column.short, cell.version] as const] : []));
    const mixed = new Set(versions.map(([, version]) => version)).size > 1;
    const said = mixed ? `No best is marked in this row: the figures were made with different versions of this measure’s definition (${versions.map(([short, version]) => `${short} version ${version}`).join(", ")}).` : null;
    const top = mixed ? [] : best(definition, cells.map(({ value, netCash }) => ({ value, failed: false, netCash })));
    const amount = definition.unit === "money" ? oneUnit(cells.flatMap((cell) => cell.value ?? [])) : null;
    const over = all.flatMap(({ quarters }) => quarters?.rows.get(id)?.over ?? [])[0];
    return [{
      id, label: definition.label, words: definition.words, unit: definition.unit, ...(over && { over }),
      cells: cells.map(({ text, value, reason, detail, note }, i) => ({ ...(note && { note }), text: amount && value !== null ? amount(value) : text, value, reason, detail: said && value !== null ? { ...detail, notes: [said, ...detail.notes] } : detail, best: top.includes(i) })),
    }];
  });
  const placed = (place: string): string[] => [...definitions.values()].filter((d) => d.places.includes(place)).map((d) => d.id).sort((a, b) => order(a) - order(b) || a.localeCompare(b));

  // "Industry" only when all share a playbook
  const books = all.map(({ stored }) => [stored.industry?.playbook, stored.industry?.second_playbook].filter((name): name is string => Boolean(name) && name !== NONE));
  const shared = playbookOf(books[0]?.find((name) => books.every((own) => own.includes(name))) ?? null);
  const idsOf = new Map<AngleId, string[]>();
  for (const angle of ANGLES) if (angle.place) idsOf.set(angle.id, placed(angle.place));
  if (shared) idsOf.set("industry", calculated(shared).map((measure) => measure.id));
  const angles: Compare["angles"] = Object.fromEntries([...idsOf].map(([id, ids]) => [id, rowsOf(ids)]));
  /** One measure in every place. A place without a figure for any of them keeps its reasons; a measure without one in any place is left out. */
  const byQuarter = (id: string): ByQuarter[] => {
    const rows = lead!.seats.map((_, at) => rowsOf([id], at)[0] as CompareRow | undefined);
    const row = rows.find((one) => one);
    return row ? [{ row, places: lead!.seats.map((seat, at) => ({ head: `${lead!.column.short} ${seat!.head}`, end: seat!.end, ends: all.map((one) => one.seats[at]?.end ?? null), row: rows[at] ?? { ...row, cells: all.map((one) => cellOf(one, id, at)) } })) }] : [];
  };

  const byPlace = lead ? Object.fromEntries([...idsOf].map(([id, ids]) => [id, ids.flatMap(byQuarter)])) : null; // before `failed` is said: it fills `hidden`

  const read = all.filter(({ page, shown }) => page?.years.length && (!quarterly || shown));
  const same = period === "twelve" ? read.filter(({ page }) => page!.twelve === null).map(({ column }) => column.short) : [];
  // the closes behind the multiples that are shown: one hidden behind a failed check is not counted
  const multiples = new Set(placed("market multiples"));
  const standing = (one: One) => (quarterly ? [...multiples].flatMap((id) => one.quarters!.stands(id, one.shown!.end) ?? []) : shownRows.get(one)!.filter((m) => multiples.has(m.measure_id)));
  const closes = read.map((one) => ({ short: one.column.short, days: [...new Set(standing(one).flatMap((m) => (m.value !== null && m.close_day && !m.failed_checks.length ? [m.close_day] : [])))].sort() }));
  const without = (why: string): string[] => {
    const those = all.filter((one) => quarterly && one.page && whyNone(one.stored) === why).map(({ column }) => column.short);
    return those.length ? [`${why}: ${those.join(", ")}.`] : [];
  };
  return {
    columns: all.map(({ column }) => column),
    warnings: [
      ...(quarterly ? [] : warningsOf(read.map(({ page, column }) => ({ short: column.short, end: page!.years.at(-1)!.end })))),
      ...[NO_QUARTERS, QUARTERS_UNREAD, NO_VALUE].flatMap(without),
      ...(same.length ? [`No quarterly report since the year end, so the last twelve months are the fiscal year: ${same.join(", ")}.`] : []),
      ...closesWarning(closes),
    ],
    failed: hidden.size ? `An audit check failed, so the figures that rest on it are left empty here: ${failedOf(hidden)}.` : null,
    angles,
    glance: GLANCE.flatMap(({ angle, measure }) => angles[angle]?.filter((row) => row.id === measure).map((row) => ({ angle, row })) ?? []),
    quarters: lead ? { lead: `${lead.column.name}${/s$/i.test(lead.column.name) ? "’" : "’s"}`, angles: byPlace! } : null,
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
