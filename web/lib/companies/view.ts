// What a company's page shows, chosen from the stored rows (SPEC-0026 REQ-2603 to REQ-2608, REQ-2615, REQ-2616). It selects, orders
// and writes out; it calculates no figure: every number is one stored value, rounded for the eye by ./words. The one exception, a
// segment's share and the sum outside the segments, is in ./segments and is said where its source is shown.
import { safeLink } from "@/lib/issues";
import { formatDate, formatAxisDate } from "@/lib/format";
import { checkedOf, type Checked } from "./checked";
import type { CheckRow, Definition, DocumentRow, FigureRow, LineRow, MeasureRow, Stored } from "./load";
import { findIn, isLarge, noteOf, REASONS, sentenceOf, startNote, type Found, type Reason } from "./not-the-business";
import { calculated, isDraft, playbookOf, referenceOf, sentence, type Playbook, type PlaybookMeasure } from "./playbooks";
import { buildSegments, type Segments } from "./segments";
import { summarySentences, writeSummary, type Point } from "./summary";
import { long, longMoney, NOT_CALCULATED, percent, plainDays, short, SHORT_REASONS, upper, type Unit } from "./words";

/** The order of the registry files ingest/companies/measures.json and lines.json, which the tables do not keep. Names, words and
 *  units are never written here (AC-2618). tests/companies.test.tsx holds both lists to the files; what is not in them stands last. */
export const MEASURE_ORDER = [
  "revenue_shown", "revenue_growth", "operating_margin", "revenue_growth_five_years", "operating_income_growth", "free_cash_flow_growth", "gross_margin", "ebitda",
  "ebitda_leases", "ebitda_margin", "ebitda_margin_leases", "net_margin", "cash_against_profit", "free_cash_flow", "free_cash_flow_margin", "share_based_pay_share",
  "tax_rate_used", "net_operating_assets", "net_operating_assets_leases", "return_on_operating_assets", "lease_interest", "return_on_operating_assets_leases",
  "return_without_goodwill", "net_debt", "net_debt_leases", "net_debt_to_ebitda", "net_debt_to_ebitda_leases", "cover", "one_off_restructuring", "one_off_goodwill",
  "one_off_impairment", "one_off_disposals", "one_off_business_sale", "one_off_litigation", "operating_income_shown",
  "outside_business", "outside_business_after_interest", "operating_income_without_disposals", "cash_from_business", "cash_to_investment", "cash_from_debt", "cash_to_debt",
  "cash_short_term_debt", "cash_to_dividends", "cash_to_buybacks", "cash_everything_else", "cash_change", "market_value", "enterprise_value", "ev_to_ebitda", "ev_to_revenue",
  "price_to_earnings", "free_cash_flow_yield", "rule_of_40", "rule_of_40_after_share_pay", "research_share", "inventory_share", "inventory_against_revenue",
  "operating_lease_cost_share", "capital_expenditure_share", "capital_expenditure_to_depreciation", "customer_advances_share", "advertising_share", "dividends_to_free_cash_flow",
];
export const LINE_ORDER = [
  "revenue", "cost_of_revenue", "gross_profit", "operating_income", "interest_expense", "pretax_income", "income_tax", "net_income_all", "net_income_outside", "net_income",
  "depreciation_amortisation", "share_based_pay", "research_development", "advertising", "operating_lease_cost", "restructuring", "goodwill_impairment", "asset_impairment",
  "all_impairments", "disposal_gain", "disposal_gains_inside", "equity_method_income", "equity_method_income_inside", "business_gain", "litigation", "tax_law_change", "tax_allowance_change", "tax_settlement", "cash", "restricted_cash",
  "cash_and_investments", "inventory", "current_assets", "non_current_assets", "long_term_investments", "equity_method_investments", "unlisted_equity_investments", "goodwill", "total_assets", "current_liabilities", "customer_advances", "non_current_liabilities",
  "total_liabilities", "borrowings", "operating_lease_liabilities", "lease_discount_rate", "pension_deficit", "pension_deficit_current", "pension_surplus", "temporary_equity", "redeemable_interests", "non_controlling_interests", "preferred_shares", "equity",
  "equity_all", "liabilities_and_equity", "cash_held_for_sale", "weighted_shares", "weighted_shares_basic", "weighted_shares_diluted", "shares_outstanding", "operating_cash_flow", "investing_cash_flow", "financing_cash_flow",
  "exchange_rate_effect", "change_in_cash", "cash_flow_cash", "capital_expenditure", "debt_raised", "debt_repaid", "net_short_term_borrowing", "dividends", "buybacks",
];
/** The rows of "Where the cash went" that the picture draws (REQ-2608); the others make the table add up. */
export const PICTURE = ["cash_from_business", "cash_to_investment", "cash_from_debt", "cash_to_debt", "cash_to_dividends", "cash_to_buybacks"];

export type Period = { key: string; year: number | null; head: string; name: string; start: string | null; end: string };
/** What stands behind one value: the figures it rests on, their reports, and all that must be said beside it. A row's details
 *  begin with the newest period. */
export type Detail = { period: string; text: string; empty: boolean; from: [line: string, value: string][]; reports: number[]; notes: string[] };
export type Cell = { text: string; full: string; value: number | null; reason: string | null; restated: boolean; failed: string[]; /** A quarter no report gives: made from year-to-date figures. */ calculated?: boolean; /** It rests on a figure made on the assumption that nothing was changed twice within a year (SPEC-0027 §4o). */ assumes?: boolean };
export type Row = { id: string; label: string; /** The everyday name, where the definition has one. */ short?: string; /** The row is a measure of the whole company, and `id` its name in the registry. */ measure?: boolean; words: string; cells: Cell[]; details: Detail[]; /** In the quarterly view: what the row's values are over, where it is not simply the quarter. */ over?: string };
export type Report = { text: string; filed: string; amended: boolean; href: string | null };
export type FailedCheck = { name: string; day: string; difference: string; reports: number[]; /** The fiscal years whose shown figures rest on it. */ touches: string[] };
/** One of the five large figures on top: the last fiscal year's stored value, what it was the year before, and the five years as a small line. */
export type Tile = { row: Row; text: string; /** Words stand where a number would mislead. */ words: boolean; change: string | null; points: (number | null)[]; from: string; to: string };
/** What a press on a row's name or figure opens: the everyday name, and the exact one where it is another. */
export const ofRow = ({ id, label, short, measure, words, details }: Row) => ({ label: short ?? label, exact: short && short !== label ? label : undefined, measure: measure ? id : undefined, words, details });

/** The five large figures, in this order; the charts draw `MARGINS`. */
export const TILES = ["revenue_shown", "operating_margin", "return_on_operating_assets", "free_cash_flow", "net_debt_to_ebitda"];
export const MARGINS = ["gross_margin", "operating_margin", "free_cash_flow_margin"];
/** The few rows of Quality and debt that stand on the main view; all the others stand under "More detail". */
export const MAIN_ROWS = ["cash_against_profit", "return_on_operating_assets", "return_on_operating_assets_leases", "net_debt", "net_debt_to_ebitda", "cover"];
export const NET_CASH = "more cash than debt";
export const NO_MEANING = "not meaningful";
/** The job's reason for a ratio whose divisor is zero or a loss (ingest/companies/measures.py; held equal by SHORT_REASONS' test). */
export const NO_DIVISOR = "no meaningful value, because it would divide by zero or by a loss";
/** Net debt to EBITDA with an EBITDA of zero or below has something to say, "not meaningful": it counts as shown. */
const saysNoMeaning = (id: string, reason: string | null | undefined): boolean => /^net_debt_to_ebitda/.test(id) && reason === NO_DIVISOR;
/** The last twelve months, as a failed check's line names them among the years it touches. */
export const TWELVE_MONTHS = "the last twelve months";

/** One playbook of the company, with its measures: each a row, its sentence (null where the last year is empty) and its kind. */
export type IndustryBook = { book: Playbook; draft: boolean; measures: { row: Row; kind: string; sentence: string | null; /** A figure in at least one of the years shown. */ any: boolean }[] };
export type Industry = {
  /** The company's playbook, and a second one; none when no playbook fits. */
  books: IndustryBook[];
  /** The owner's own choice; else a proposal. */
  chosen: boolean;
  /** The names as stored, for the control that changes them. */
  playbook: string | null;
  second: string | null;
  reason: string | null;
  noLevel: string[];
  noReference: { reason: string; labels: string[] }[];
  sources: { name: string; link: string | null; read: string; labels: string[] }[];
};

export type Page = {
  /** What the owner's choice is stored for. */
  company: string;
  name: string;
  /** As the source writes it. */
  legal: string;
  ticker: string | null;
  /** The currency of the reports' amounts: that of the newest one made without a price, for an amount made with one is in the price's. Null: none is stored. */
  currency: string | null;
  /** Its newest report and the last check for a new one. */
  checked: Checked;
  tiles: Tile[];
  /** Large gains or losses outside the business in the last twelve months and the last fiscal year, one text each, or two when one sale brought a gain and another a loss. */
  notTheBusiness: { /** Its fiscal year; null: the last twelve months. */ year: number | null; sentence: string; sources: { text: string; href: string | null }[] }[];
  /** What the charts draw, each row over the fiscal years; a row without a figure in any year is not here. */
  charts: { revenue: Row | null; growth: Row | null; margins: Row[]; cashFlow: Row | null; profit: Row | null };
  /** Quality and debt on the main view: the last year and the one before. */
  main: Row[];
  years: Period[];
  twelve: Period | null;
  reports: Report[];
  /** null: the check refused the text, so none is shown. */
  summary: string[] | null;
  /** null: none is stored; a text: one segment only, said in a sentence. */
  segments: Segments | string | null;
  quality: Row[];
  debt: Row[];
  oneOffs: { named: Row[]; none: { reason: string; labels: string[] }[] };
  industry: Industry;
  cash: Row[];
  checks: { report: number | null; passed: number; failed: FailedCheck[]; notRun: { name: string; because: string }[] };
  more: {
    measures: Row[];
    /** What rests on the stored close, for the newest period only: one close beside five years would read as five closes. */
    priced: { day: string | null; period: Period; rows: Row[] } | null;
    statements: { name: string; rows: Row[] }[];
    absent: string[];
    restated: { what: string; first: string; firstReport: number; last: string; lastReport: number }[];
    checks: { report: number; passed: string[]; failed: string[]; notRun: { because: string; names: string[] }[] }[];
  };
};

export const place = (order: string[], id: string): number => (order.indexOf(id) + 1 || order.length + 1) - 1;
export const group = <T,>(items: readonly T[], key: (item: T) => string): T[][] => {
  const found = new Map<string, T[]>();
  for (const item of items) found.set(key(item), [...(found.get(key(item)) ?? []), item]);
  return [...found.values()];
};
const newest = (a: DocumentRow, b: DocumentRow): number => a.filed.localeCompare(b.filed) || Number(a.is_amendment) - Number(b.is_amendment) || (a.link ?? "").localeCompare(b.link ?? "");
/** The reports, the newest first: everything else names one by its place here. */
export const reportOrder = (stored: Pick<Stored, "documents">): DocumentRow[] => [...stored.documents].sort((a, b) => newest(b, a));
/** The notes of a figure that only stands in for another, as ingest/companies/figures.py `stand_in` knows them. */
const STAND_INS = [
  "counted as none", "balance-sheet amount", "cash is taken from a name that would also hold restricted cash",
  "shareholders' equity is the total equity less the non-controlling interests", "short-term investments are the current debt securities plus the equity securities at fair value",
];
/** 0: the figure itself; 1: a stand-in, which counts only where no report gives the figure itself; 2: one with a part left out that the
 *  filing does not name, which counts only where there is nothing better for that day. */
const standIn = ({ note }: FigureRow): number => (note?.includes("not named in this filing") ? 2 : STAND_INS.some((text) => note?.includes(text)) ? 1 : 0);

/** The figures a value rests on, in the order of our lines, one line's newest period first, whatever order they are stored in. */
export const inOrder = (used: readonly FigureRow[]): FigureRow[] =>
  [...used].sort((a, b) => place(LINE_ORDER, a.line_id) - place(LINE_ORDER, b.line_id) || a.line_id.localeCompare(b.line_id) || b.period_end.localeCompare(a.period_end) || (b.period_start ?? "").localeCompare(a.period_start ?? "") || a.id - b.id);
/** These figures written out: the line's name, its period where one line stands there twice, and the amount. */
export const workedOut = (used: readonly FigureRow[], lineName: (id: string) => string): [string, string][] =>
  used.map((f) => {
    const several = used.some((other) => other !== f && other.line_id === f.line_id); // one line at two periods: each says which
    const when = !several ? "" : f.period_start ? ` (${formatDate(f.period_start)} to ${formatDate(f.period_end)})` : ` (${formatDate(f.period_end)})`;
    return [`${lineName(f.line_id)}${when}`, long(f.value, f.unit, f.currency)];
  });
/** Net debt to EBITDA below zero is no multiple to read: with more cash than debt it says so; with a negative EBITDA it means nothing. */
export const wordsBelowZero = (id: string, value: number | null | undefined, netDebt: number | null | undefined): string | null =>
  !/^net_debt_to_ebitda/.test(id) || value === null || value === undefined || value >= 0 ? null : (netDebt ?? 0) < 0 ? NET_CASH : NO_MEANING;
export const inWords = (cell: Cell, words: string, amount: string): Cell => ({ ...cell, text: words === NET_CASH ? "net cash" : "no meaning", full: `${upper(words)} (${amount})` });
export const noteBelowZero = (words: string): string => (words === NET_CASH ? "Cash and short-term investments are larger than the debt, so net debt and this ratio are below zero." : "EBITDA is below zero, so the ratio says nothing.");
/** What a large figure says; `words`: words stand where a number would mislead. */
export function tileText(now: Cell, money: string | null): { text: string; words: boolean } {
  const words = now.value === null || now.text === "net cash" || now.text === "no meaning";
  // the minus sign stands before the dollar sign, as in every sentence: −$825M
  return { words, text: now.value === null ? upper(now.reason === NO_DIVISOR ? NO_MEANING : now.text) : words ? upper(now.full.replace(/ \(.*$/, "")) : money ? now.text.replace(/^(−?)/, (minus) => `${minus}${money === "USD" ? "$" : `${money} `}`) : now.text };
}

export function buildPage(stored: Stored, reasons: readonly Reason[] = REASONS): Page {
  // ── the reports
  const documents = reportOrder(stored);
  const placeOf = new Map(documents.map((d, i) => [d.id, i]));
  const reports = documents.map((d): Report => ({
    text: `${upper(d.kind)} report to ${formatDate(d.period_end)} (${d.form})`,
    filed: formatDate(d.filed),
    amended: d.is_amendment,
    href: safeLink(d.link),
  }));
  const reportOf = (figure: FigureRow): number => placeOf.get(figure.document_id) ?? -1;
  const byAge = (a: FigureRow, b: FigureRow): number => reportOf(b) - reportOf(a); // the oldest report first

  // ── the periods
  const whole = stored.measures.filter((m) => m.segment === null);
  const currency = (whole.findLast((m) => m.unit === "money" && m.currency && !m.close_day) ?? whole.findLast((m) => m.unit === "money" && m.currency))?.currency ?? null;
  // the sentences are made for dollars (./summary, ./not-the-business): those of a company that reports in another currency name that one
  const told = (text: string): string => (currency === null || currency === "USD" ? text : text.replaceAll("$", `${currency} `));
  const years = [...new Map(whole.flatMap((m) => (m.basis === "fiscal year" && m.fiscal_year !== null && m.period_end !== null ? [[m.fiscal_year, m] as const] : []))).values()]
    .sort((a, b) => a.fiscal_year! - b.fiscal_year!)
    .slice(-5)
    .map((m): Period => ({ key: String(m.fiscal_year), year: m.fiscal_year, head: String(m.fiscal_year), name: `Fiscal ${m.fiscal_year}, ended ${formatDate(m.period_end!)}`, start: m.period_start, end: m.period_end! }));
  const last = years.at(-1);
  // only when they are another period than the last year (REQ-2606)
  const later = whole.find((m) => m.basis === "last twelve months" && m.period_end !== null && m.period_end !== last?.end);
  const twelve: Period | null = later ? { key: "twelve", year: null, head: `12 months to ${formatAxisDate(later.period_end!)}`, name: `Last twelve months, to ${formatDate(later.period_end!)}`, start: later.period_start, end: later.period_end! } : null;
  const all = twelve ? [...years, twelve] : years;

  // ── one measure over some periods
  const definitions = new Map(stored.definitions.map((d) => [`${d.id} ${d.version}`, d]));
  const cellOf = new Map(stored.measures.map((m) => [`${m.measure_id}|${m.segment ?? ""}|${m.basis === "fiscal year" ? m.fiscal_year : "twelve"}`, m]));
  const figures = new Map(stored.figures.map((f) => [f.id, f]));
  // what each period's profit holds that is not the business itself; a figure that rests on such a period says so
  const said = (p: Period): string => (p.year === null ? `the twelve months to ${formatDate(p.end)}` : `fiscal ${p.year}`);
  const foundIn = new Map(all.map((p): [Period, Found[]] => [p, findIn((id) => cellOf.get(`${id}||${p.year ?? "twelve"}`)?.value ?? null, { ticker: stored.company.ticker, period: p.year === null ? "last twelve months" : "fiscal year", end: p.end }, reasons)]));
  const notesOn = (line: string, p: Period): string[] => (line === "net_income" || line === "operating_income" ? (foundIn.get(p) ?? []).flatMap((found) => noteOf(found, line, { said: said(p) }) ?? []).map(told) : []);
  const notesBehind = (m: MeasureRow, period: Period, used: FigureRow[]): string[] =>
    // the last twelve months are put together from three periods, and only their own total counts; a growth rests on the year before too
    m.segment !== null ? [] : [...new Set(used.flatMap((f) => {
      const of = period.year === null ? period : years.find((p) => p.start === f.period_start && p.end === f.period_end);
      return of ? notesOn(f.line_id, of) : [];
    }).concat(period.year === null ? notesBefore(used) : []))];
  /** What the twelve months one year before held, for a growth that starts from them: the one measure that uses the operating income of an earlier fiscal year. */
  const notesBefore = (used: FigureRow[]): string[] => {
    const operating = used.filter((f) => f.line_id === "operating_income");
    const earlier = years.find((p) => last && p.end < last.start! && operating.some((f) => f.period_start === p.start && f.period_end === p.end));
    if (!last || !earlier) return [];
    const ofYear = (foundIn.get(earlier) ?? []).filter(({ kind }) => kind === "disposals").map(({ amount }) => startNote(amount, { year: said(earlier) }));
    const part = operating.find((f) => f.period_start === last.start && f.period_end < last.end);
    // the newest report's figure; of a sale named twice with one sign, the larger
    const amounts = part ? ["disposal_gain", "business_gain"].flatMap((line) => stored.figures.filter((f) => f.line_id === line && f.segment === null && f.period_start === part.period_start && f.period_end === part.period_end).sort(byAge).at(-1)?.value ?? []) : [];
    const told = amounts.length === 2 && amounts[0] * amounts[1] >= 0 ? [Math.abs(amounts[0]) >= Math.abs(amounts[1]) ? amounts[0] : amounts[1]] : amounts;
    return [...told.filter((amount) => isLarge(amount, part!.value)).map((amount) => startNote(amount, { dates: `from ${formatDate(part!.period_start!)} to ${formatDate(part!.period_end)}` })), ...ofYear];
  };
  const lines = new Map([...stored.lines].sort((a, b) => a.version - b.version).map((l) => [l.id, l]));
  const lineName = (id: string): string => lines.get(id)?.name ?? id;

  const versions = group(stored.definitions, (d) => d.id).map((same) => same.reduce((a, b) => (b.version > a.version ? b : a)));
  const shown = (wanted: (d: Definition) => boolean): Definition[] =>
    versions.filter((d) => wanted(d) && whole.some((m) => m.measure_id === d.id)).sort((a, b) => place(MEASURE_ORDER, a.id) - place(MEASURE_ORDER, b.id) || a.id.localeCompare(b.id));
  const at = (name: string): Definition[] => shown((d) => d.places.includes(name));

  const detailOf = (m: MeasureRow | undefined, period: Period): Detail => {
    if (!m) return { period: period.name, text: upper(NOT_CALCULATED), empty: true, from: [], reports: [], notes: [] };
    const used = inOrder((stored.rests.get(m.id) ?? []).flatMap((id) => figures.get(id) ?? []));
    const from = workedOut(used, lineName);
    return {
      period: period.name,
      text: m.value === null ? `${upper(m.reason ?? NOT_CALCULATED)}${m.detail ? ` — ${plainDays(m.detail)}` : ""}` : long(m.value, m.unit, m.currency),
      empty: m.value === null,
      from: m.value === null ? [] : from,
      reports: m.value === null ? [] : [...new Set(used.map(reportOf))].filter((i) => i >= 0).sort((a, b) => a - b),
      notes: [
        ...(m.restated ? ["Restated: a later report gave another figure; the first one stands under “More detail”."] : []),
        ...m.failed_checks.map((name) => `Audit check failed: ${name}.`),
        ...(m.value === null ? [] : notesBehind(m, period, used)),
        ...m.notes.map((note) => `${upper(plainDays(note))}.`),
        ...(m.close_day && m.close_price !== null ? [`Uses the stored close of ${formatDate(m.close_day)}.`] : []),
      ],
    };
  };
  const measureCell = (m: MeasureRow | undefined): Cell => {
    if (!m || m.value === null) {
      const reason = m?.reason ?? NOT_CALCULATED;
      return { text: SHORT_REASONS[reason] ?? reason, full: reason, value: null, reason, restated: false, failed: [] };
    }    return { text: short(m.value, m.unit), full: long(m.value, m.unit, m.currency), value: m.value, reason: null, restated: m.restated, failed: m.failed_checks };
  };
  const rowsOf = (wanted: Definition[], periods: Period[]): Row[] =>
    wanted.map((d) => {
      const stands = periods.map((p) => cellOf.get(`${d.id}||${p.year ?? "twelve"}`));
      // the words are those of the version the newest value was made with
      const made = stands.findLast((m) => m !== undefined);
      const said = (made && definitions.get(`${d.id} ${made.measure_version}`)) ?? d;
      const below = (m: MeasureRow | undefined, p: Period): string | null => wordsBelowZero(d.id, m?.value, cellOf.get(`${d.id.replace("_to_ebitda", "")}||${p.year ?? "twelve"}`)?.value);
      const cells = stands.map((m, i): Cell => {
        const words = below(m, periods[i]);
        return words ? inWords(measureCell(m), words, long(m!.value!, m!.unit, m!.currency)) : measureCell(m);
      });
      const details = periods.map((p, i) => {
        const [detail, words] = [detailOf(stands[i], p), below(stands[i], p)];
        return { end: p.end, detail: words ? { ...detail, text: cells[i].full, notes: [noteBelowZero(words), ...detail.notes] } : detail };
      });
      return { id: d.id, label: said.label, short: said.short ?? undefined, measure: true, words: said.words, cells, details: details.sort((a, b) => b.end.localeCompare(a.end)).map((one) => one.detail) };
    });

  // ── the blocks
  const near = years.slice(-2).reverse(); // the last year, and the one before beside it
  const quality = at("quality and debt");
  const isDebt = (d: Definition) => /^(net_debt|cover)/.test(d.id);
  const isOneOff = (d: Definition) => d.id.startsWith("one_off_");
  const oneOffs = rowsOf(quality.filter(isOneOff), near);
  // judged over all the fiscal years shown: an item named three years ago is no item "not reported in any of these years"
  const overYears = rowsOf(quality.filter(isOneOff), years);
  const nothing = oneOffs.filter((row, i) => overYears[i].cells.every((c) => c.reason !== null));
  const reasonsOf = new Map(nothing.map((row) => [row, [...new Set(overYears[oneOffs.indexOf(row)].cells.map((c) => c.full))]]));

  // ── the industry measures of the company's playbooks (REQ-2609 to REQ-2611)
  const { industry } = stored;
  const books = [industry?.playbook ?? null, industry?.second_playbook ?? null].flatMap((name) => playbookOf(name) ?? []);
  const rowOfMeasure = (measure: PlaybookMeasure): Row => {
    const definition = versions.find((d) => d.id === measure.id);
    if (definition) return rowsOf([definition], near)[0];
    const cell: Cell = { text: NOT_CALCULATED, full: NOT_CALCULATED, value: null, reason: NOT_CALCULATED, restated: false, failed: [] };
    return { id: measure.id, label: measure.formula, words: measure.formula, cells: near.map(() => cell), details: near.map((p) => detailOf(undefined, p)) };
  };
  // a measure that stands in both of a company's playbooks is shown once, under the first
  const taken = books.flatMap((book, i) => calculated(book).filter((m) => !books.slice(0, i).some((before) => before.measures.some((o) => o.id === m.id))).map((measure) => ({
    book, measure, row: rowOfMeasure(measure), reference: referenceOf(stored.company.industry_code, measure),
  })));
  const labelsOf = (same: typeof taken): string[] => same.map(({ row }) => row.short ?? row.label);
  const industryBlock: Industry = {
    books: books.map((book) => ({
      book, draft: isDraft(book),
      measures: taken.filter((one) => one.book === book).map(({ measure, row, reference }) => ({
        row, kind: measure.kind, any: years.some((p) => (cellOf.get(`${measure.id}||${p.year}`)?.value ?? null) !== null),
        sentence: sentence(measure.sentence!, years.map((p) => [p.year!, cellOf.get(`${measure.id}||${p.year}`)?.value ?? null]), reference.text),
      })),
    })),
    chosen: Boolean(industry?.created_by),
    playbook: industry?.playbook ?? null,
    second: industry?.second_playbook ?? null,
    reason: industry?.reason ?? null,
    noLevel: [...new Set(taken.flatMap(({ measure }) => measure.no_level ?? []))],
    noReference: group(taken.filter(({ reference }) => reference.none), ({ reference }) => reference.none).map((same) => ({ reason: same[0].reference.none, labels: labelsOf(same) })),
    // only of what is said: where the last year is empty there is no sentence and so no comparison
    sources: group(taken.filter(({ reference, row }) => reference.text && row.cells[0]?.value !== null), ({ measure }) => measure.reference!.link).map((same) => {
      const from = same[0].measure.reference!;
      return { name: from.name, link: safeLink(from.link), read: formatDate(from.date), labels: labelsOf(same) };
    }),
  };

  // ── the audit checks
  const isOpen = (c: CheckRow): boolean => {
    // as ingest/companies/audit.py `failed`: over only when a later report ran the same check for the same period and passed
    const report = placeOf.get(c.document_id) ?? 0;
    return c.status === "failed" && !stored.checks.some((o) => o.status === "passed" && o.name === c.name && o.period_start === c.period_start && o.period_end === c.period_end && (placeOf.get(o.document_id) ?? Infinity) < report);
  };
  const open = stored.checks.filter(isOpen).sort((a, b) => b.period_end.localeCompare(a.period_end) || (placeOf.get(a.document_id) ?? 0) - (placeOf.get(b.document_id) ?? 0));
  // a period is touched by THIS failure when one of its measures carries the check's name and rests on a figure of the check's own
  // document and period end: the same check may have failed for another year too, and that is another line
  const marked = (same: CheckRow[]): string[] => {
    const rest = (m: MeasureRow): boolean => (stored.rests.get(m.id) ?? []).some((id) => {
      const f = figures.get(id);
      return f !== undefined && f.period_end === same[0].period_end && same.some((c) => c.document_id === f.document_id);
    });
    const touched = (p: Period): boolean => whole.some((m) => (p.year === null ? m.basis === "last twelve months" : m.basis === "fiscal year" && m.fiscal_year === p.year) && m.failed_checks.includes(same[0].name) && rest(m));
    return all.filter(touched).map((p) => (p.year === null ? TWELVE_MONTHS : `fiscal ${p.year}`));
  };
  const failed = group(open, (c) => `${c.name}|${c.period_start}|${c.period_end}`).map((same): FailedCheck => ({
    touches: marked(same),
    name: same[0].name,
    day: formatDate(same[0].period_end),
    difference: same[0].difference === null ? "" : longMoney(Math.abs(same[0].difference), currency ?? "USD"),
    reports: same.flatMap((c) => placeOf.get(c.document_id) ?? []),
  }));
  const annual = documents.filter((d) => d.kind === "annual" && !d.is_amendment).sort((a, b) => b.period_end.localeCompare(a.period_end) || newest(b, a))[0];
  const ofAnnual = stored.checks.filter((c) => c.document_id === annual?.id && c.period_end === annual.period_end);

  // ── the summary: every check that stands as failed, a quarter's too (REQ-2617)
  const points = (id: string): Point[] => years.map((p) => ({ year: p.year!, value: cellOf.get(`${id}||${p.year}`)?.value ?? null }));
  const sentences = summarySentences({
    revenue: points("revenue_shown"),
    growth: points("revenue_growth"),
    margin: points("operating_margin"),
    netDebt: points("net_debt"),
    failed: group(open, (c) => `${c.name}|${c.period_end}`).map(([c]) => {
      const year = years.find((p) => p.end === c.period_end)?.year;
      return { name: c.name, when: year ? `fiscal ${year}` : `the period to ${formatDate(c.period_end)}` };
    }),
  });

  // ── the full statements: each line as last reported
  const byLine = group(stored.figures.filter((f) => f.segment === null), (f) => `${f.line_id}|${f.period_start}|${f.period_end}`).map((same) => {
    const nearest = Math.min(...same.map(standIn));
    return same.filter((f) => standIn(f) === nearest).sort(byAge);
  });
  const reported = new Map(byLine.map((same) => [`${same[0].line_id}|${same[0].period_start}|${same[0].period_end}`, same]));
  const known = new Set(stored.figures.flatMap((f) => [`${f.period_start}|${f.period_end}`]));
  const statementRow = (line: LineRow): Row => {
    const found = years.map((p) => reported.get(`${line.id}|${line.period === "flow" ? p.start : null}|${p.end}`));
    const missing = (p: Period) => (known.has(`${line.period === "flow" ? p.start : null}|${p.end}`) ? "not reported by the company" : "not enough history");
    // as measures.py `calculate`: a failed check in any report that gives this same value marks it
    const marksOf = (same: FigureRow[], f: FigureRow): string[] => {
      const giving = new Set(same.filter((one) => one.value === f.value).map((one) => one.document_id));
      return [...new Set(open.filter((c) => giving.has(c.document_id) && c.period_end === f.period_end).map((c) => c.name))];
    };
    return {
      id: line.id, label: line.name, words: line.meaning,
      cells: found.map((same, i): Cell => {
        const f = same?.at(-1);
        if (!f) return { text: SHORT_REASONS[missing(years[i])], full: missing(years[i]), value: null, reason: missing(years[i]), restated: false, failed: [] };
        return { text: short(f.value, f.unit), full: long(f.value, f.unit, f.currency), value: f.value, reason: null, restated: same![0].value !== f.value, failed: marksOf(same!, f) };
      }),
      details: found.map((same, i): Detail => {
        const f = same?.at(-1);
        if (!same || !f) return { period: years[i].name, text: upper(missing(years[i])), empty: true, from: [], reports: [], notes: [] };
        const notes = [...(same[0].value !== f.value ? [`Restated: first reported as ${long(same[0].value, f.unit, f.currency)} in the report filed ${reports[reportOf(same[0])]?.filed}.`] : []), ...marksOf(same, f).map((name) => `Audit check failed: ${name}.`), ...notesOn(line.id, years[i]), ...(f.note ? [`${upper(plainDays(f.note))}.`] : [])];
        return { period: years[i].name, text: long(f.value, f.unit, f.currency), empty: false, from: [], reports: [reportOf(f)].filter((n) => n >= 0), notes };
      }).reverse(),
    };
  };
  const ordered = [...lines.values()].filter((l) => l.statement !== "cover").sort((a, b) => place(LINE_ORDER, a.id) - place(LINE_ORDER, b.id) || a.id.localeCompare(b.id));
  const rowOfLine = ordered.map((line) => ({ line, row: statementRow(line) }));
  const standing = rowOfLine.filter(({ row }) => row.cells.some((c) => c.reason === null));

  // ── what stands under "More detail" as measures; the market multiples belong to Compare
  const further = shown((d) => !d.places.every((p) => p === "market multiples" || p === "where the cash went"));
  const priced = further.filter((d) => whole.some((m) => m.measure_id === d.id && m.close_day !== null));
  const now = twelve ?? last;
  // the close of the period shown: an older year may have been calculated with another one
  const closes = new Set(priced.flatMap((d) => cellOf.get(`${d.id}||${now?.year ?? "twelve"}`)?.close_day ?? []));

  // ── the top of the page and its charts: stored values only, each row over the five fiscal years
  const some = (row: Row | undefined): Row | null => (row && row.cells.some((c) => c.value !== null || saysNoMeaning(row.id, c.reason)) ? row : null);
  const over = (id: string): Row | null => some(rowsOf(versions.filter((d) => d.id === id && whole.some((m) => m.measure_id === id)), years)[0]);
  const lastYear = years.at(-1);
  const before = years.at(-2);
  const tiles = TILES.flatMap((id): Tile[] => {
    const row = over(id);
    if (!row || !lastYear) return [];
    const [now, was] = [row.cells.at(-1)!, before ? row.cells.at(-2)! : null];
    const m = cellOf.get(`${id}||${lastYear.year}`);
    const grew = cellOf.get(`${id === "revenue_shown" ? "revenue_growth" : `${id}_growth`}||${lastYear.year}`)?.value ?? null;
    const { text, words } = tileText(now, m?.unit === "money" ? m.currency : null);
    const change = !before ? null : grew !== null && grew !== 0 ? `${grew > 0 ? "Up" : "Down"} ${percent(Math.abs(grew))} on ${before.head}` : was && was.value !== null ? `${was.text} in ${before.head}` : null;
    return [{ row, text, words, change, points: row.cells.map((c) => (c.text === "no meaning" ? null : c.value)), from: years[0].head, to: lastYear.head }];
  });
  const profit = some(rowOfLine.find(({ line }) => line.id === "net_income")?.row);
  const qualityRows = rowsOf(quality.filter((d) => !isOneOff(d)), near);
  const hasFigure = (id: string): boolean => years.some((p) => (cellOf.get(`${id}||${p.year}`)?.value ?? null) !== null || saysNoMeaning(id, cellOf.get(`${id}||${p.year}`)?.reason));

  return {
    company: stored.company.id,
    name: stored.company.name,
    legal: stored.company.legal ?? stored.company.name,
    ticker: stored.company.ticker,
    checked: checkedOf(stored.company),
    tiles,
    notTheBusiness: [twelve, last].flatMap((p) => (p ? (foundIn.get(p) ?? []).filter((found, _, [first]) => found.kind === first.kind).map((found) => ({
      year: p.year,
      sentence: told(sentenceOf(found, { said: said(p) })),
      sources: (found.reason?.sources ?? []).map((s) => ({ text: `${s.name}${s.page === null ? "" : `, page ${s.page}`}, read on ${formatDate(s.read)}`, href: safeLink(s.link) })),
    })) : [])),
    charts: { revenue: over("revenue_shown"), growth: over("revenue_growth"), margins: MARGINS.flatMap((id) => over(id) ?? []), cashFlow: over("cash_from_business"), profit },
    main: MAIN_ROWS.flatMap((id) => (hasFigure(id) ? qualityRows.find((row) => row.id === id) ?? [] : [])),
    years, twelve, reports,
    currency,
    summary: writeSummary(sentences)?.map(told) ?? null,
    segments: buildSegments(stored, { years, measure: (id, segment, year) => cellOf.get(`${id}|${segment ?? ""}|${year}`), detail: detailOf, reportOf, byAge, line: (id) => lines.get(id) }),
    quality: rowsOf(quality.filter((d) => !isDebt(d) && !isOneOff(d)), near),
    debt: rowsOf(quality.filter(isDebt), near),
    oneOffs: {
      // on the main view stand those with a figure in the two years it shows; one named only in an older year stands under "More detail"
      named: oneOffs.filter((row) => row.cells.some((c) => c.value !== null)),
      none: group(nothing, (row) => reasonsOf.get(row)!.join("; ")).map((same) => ({ reason: reasonsOf.get(same[0])!.join("; "), labels: same.map((row) => row.short ?? row.label.replace(/^One-off: /, "")) })),
    },
    industry: industryBlock,
    cash: rowsOf(at("where the cash went"), years),
    checks: {
      report: annual ? placeOf.get(annual.id)! : null,
      passed: ofAnnual.filter((c) => c.status === "passed").length,
      failed,
      notRun: ofAnnual.filter((c) => c.status === "not checked").map((c) => ({ name: c.name, because: c.because ?? "" })),
    },
    more: {
      // the page's own blocks stand here again, over all years
      measures: rowsOf(further.filter((d) => !priced.includes(d)), all),
      priced: priced.length && now ? { day: closes.size === 1 ? formatDate([...closes][0]) : null, period: now, rows: rowsOf(priced, [now]) } : null,
      statements: group(standing, ({ line }) => line.statement).map((same) => ({ name: same[0].line.statement, rows: same.map(({ row }) => row) })),
      absent: rowOfLine.filter((one) => !standing.includes(one)).map(({ line }) => line.name),
      restated: byLine.filter((same) => same[0].value !== same.at(-1)!.value).sort((a, b) => b[0].period_end.localeCompare(a[0].period_end) || place(LINE_ORDER, a[0].line_id) - place(LINE_ORDER, b[0].line_id)).map((same) => {
        const [first, now] = [same[0], same.at(-1)!];
        const write = (f: FigureRow) => long(f.value, f.unit as Unit, f.currency);
        return { what: `${lineName(first.line_id)}, ${first.period_start ? `${formatDate(first.period_start)} to ` : ""}${formatDate(first.period_end)}`, first: write(first), firstReport: reportOf(first), last: write(now), lastReport: reportOf(now) };
      }),
      checks: documents.map((d, i) => {
        const mine = stored.checks.filter((c) => c.document_id === d.id);
        const say = (c: CheckRow) => `${c.name} (${formatDate(c.period_end)})`;
        return {
          report: i,
          passed: mine.filter((c) => c.status === "passed").map(say),
          failed: mine.filter((c) => c.status === "failed").map((c) => `${say(c)}: a difference of ${longMoney(Math.abs(c.difference ?? 0), currency ?? "USD")}${isOpen(c) ? "" : "; a later report passed it"}`),
          notRun: group(mine.filter((c) => c.status === "not checked"), (c) => c.because ?? "").map((same) => ({ because: same[0].because ?? "", names: same.map(say) })),
        };
      }).filter((one) => one.passed.length + one.failed.length + one.notRun.length > 0),
    },
  };
}
