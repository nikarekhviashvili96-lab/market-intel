// The stored rows of Companies (SPEC-0026; supabase/migrations/20261229170000_spec0026_companies.sql), read with the owner's own
// session: row-level security answers nobody else. Nothing is asked of any outside service and nothing is started.
//
// NOT in the cross-request cache, on purpose, as Research is not: the job tells the site nothing after a run (PLAN-0017 T4), and
// the owner alone opens these pages. Every open reads the newest rows. A read that fails never shows an error's text.
import type { SupabaseClient } from "@supabase/supabase-js";
import { chunked, readAllRows } from "@/lib/paged";
import type { Unit } from "./words";

export type CompanyRow = {
  id: string;
  name: string;
  ticker: string | null;
  year_end_month: number;
  kind: "ordinary" | "financial";
  financial_kind: string | null;
  accounting_rules: "us_gaap" | "ifrs" | "other";
  industry_code: string;
  latest_filed: string | null;
};
export type Reading = { addition_id: string | null; company_id: string | null; ended_at: string; outcome: string; detail: string | null };
/** The outcome of a wish for a company that was there already: it says nothing of the company's figures. */
export const ALREADY = "already on the site";
export type Wish = { id: string; ticker: string; created_at: string };
export type Industry = { company_id: string; playbook: string };
/** The playbook that stands for a company: the owner's choice (`created_by`), or else the newest proposal with its reason. */
export type IndustryRow = Industry & { second_playbook: string | null; reason: string | null; created_by: string | null };
export type DocumentRow = { id: string; link: string | null; form: string; kind: "annual" | "quarterly"; is_amendment: boolean; period_start: string | null; period_end: string; filed: string };
export type FigureRow = { id: number; document_id: string; line_id: string; segment: string | null; period_start: string | null; period_end: string; value: number; unit: Unit; currency: string | null; note: string | null };
export type CheckRow = { document_id: string; name: string; period_start: string | null; period_end: string; status: "passed" | "failed" | "not checked"; difference: number | null; because: string | null };
export type MeasureRow = {
  id: number;
  measure_id: string;
  measure_version: number;
  unit: Unit;
  segment: string | null;
  basis: "fiscal year" | "last twelve months";
  fiscal_year: number | null;
  period_start: string | null;
  period_end: string | null;
  value: number | null;
  currency: string | null;
  reason: string | null;
  detail: string | null;
  notes: string[];
  restated: boolean;
  failed_checks: string[];
  close_day: string | null;
  close_price: number | null;
};
export type Definition = { id: string; version: number; label: string; words: string; unit: Unit; places: string[] };
export type LineRow = { id: string; version: number; name: string; meaning: string; unit: Unit; statement: string; period: "flow" | "date" };

export type Stored = {
  company: CompanyRow;
  reading: Reading | null;
  industry: IndustryRow | null;
  documents: DocumentRow[];
  figures: FigureRow[];
  checks: CheckRow[];
  measures: MeasureRow[];
  /** measure row → the figures it rests on */
  rests: Map<number, number[]>;
  definitions: Definition[];
  lines: LineRow[];
};
/** What an address leads to: a company, one that waits for its reading, nothing — or "unread", when the database did not answer. */
export type Found = { is: "company"; stored: Stored } | { is: "waiting"; ticker: string; asked: string; reading: Reading | null } | { is: "nothing" } | { is: "unread" };

const COMPANY = "id, name, ticker, year_end_month, kind, financial_kind, accounting_rules, industry_code, latest_filed";
const READING = "addition_id, company_id, ended_at, outcome, detail";
const WISH = "id, ticker, created_at";
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TICKER = /^[A-Z0-9][A-Z0-9.-]{0,14}$/;

/** The SEC and the stored rows write BRK-B where a person may write BRK.B. */
export const sameTicker = (ticker: string): string => ticker.toUpperCase().replaceAll(".", "-");

/** What the address names, checked before anything of it reaches a query; null for what can be neither an id nor a ticker. */
export function parseCompany(raw: string): { id: string } | { ticker: string } | null {
  let text: string;
  try {
    text = decodeURIComponent(raw);
  } catch {
    return null;
  }
  if (UUID.test(text.toLowerCase())) return { id: text.toLowerCase() };
  return TICKER.test(text.toUpperCase()) ? { ticker: sameTicker(text) } : null;
}

export const schema = (supabase: SupabaseClient) => supabase.schema("companies");
type Db = ReturnType<typeof schema>;

async function rows<T>(ask: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const { data, error } = await ask;
  if (error || !Array.isArray(data)) throw new Error("a read of Companies failed");
  return data as T[];
}
/** Every row of a read, however many: one answer holds at most 1,000. `order` ends with what tells two rows apart; "-" is newest first. */
export const every = <T,>(db: Db, table: string, columns: string, order: string[], narrow: (query: ReturnType<ReturnType<Db["from"]>["select"]>) => ReturnType<ReturnType<Db["from"]>["select"]>): Promise<T[]> =>
  readAllRows<T>((from, to, counted) => {
    let query = narrow(db.from(table).select(columns, counted ? { count: "exact" } : undefined));
    for (const column of order) query = (column.startsWith("-") ? query.order(column.slice(1), { ascending: false }) : query.order(column)) as typeof query;
    return query.range(from, to) as unknown as PromiseLike<{ data: T[] | null; error: { message: string } | null; count?: number | null }>;
  }, table);

export type Listed = { companies: CompanyRow[]; readings: Reading[]; wishes: Wish[]; industries: Industry[] };

/** The list page's rows; null when they could not be read. */
export async function loadList(supabase: SupabaseClient): Promise<Listed | null> {
  const db = schema(supabase);
  try {
    const [companies, readings, wishes, industries] = await Promise.all([
      every<CompanyRow>(db, "company_list", COMPANY, ["name", "id"], (query) => query),
      every<Reading>(db, "readings", READING, ["-ended_at", "-id"], (query) => query),
      every<Wish>(db, "additions", WISH, ["-created_at", "id"], (query) => query),
      every<Industry>(db, "industries_current", "company_id, playbook", ["company_id"], (query) => query),
    ]);
    return { companies, readings, wishes, industries };
  } catch {
    return null;
  }
}

export async function loadCompany(supabase: SupabaseClient, wanted: { id: string } | { ticker: string }): Promise<Found> {
  const db = schema(supabase);
  try {
    const listed = db.from("company_list").select(COMPANY);
    // two companies can carry one ticker after a renaming: the one with the newer report is meant
    const found = await rows<CompanyRow>("id" in wanted ? listed.eq("id", wanted.id) : listed.eq("ticker", wanted.ticker));
    const company = found.sort((a, b) => (b.latest_filed ?? "").localeCompare(a.latest_filed ?? ""))[0];
    if (company) return { is: "company", stored: await loadStored(db, company) };
    if ("id" in wanted) return { is: "nothing" };
    const wishes = await every<Wish>(db, "additions", WISH, ["-created_at", "id"], (query) => query.in("ticker", [...new Set([wanted.ticker, wanted.ticker.replaceAll("-", ".")])]));
    if (!wishes[0]) return { is: "nothing" };
    const answers = (await Promise.all(chunked(wishes.map((w) => w.id), 150).map((ids) => every<Reading>(db, "readings", READING, ["-ended_at", "-id"], (query) => query.in("addition_id", ids))))).flat();
    // a company renamed since, or asked for by the ticker of another share class: the answer to the wish names it
    const named = answers.find((r) => r.company_id !== null && (r.outcome === "stored" || r.outcome === ALREADY))?.company_id;
    const [renamed] = named ? await rows<CompanyRow>(db.from("company_list").select(COMPANY).eq("id", named)) : [];
    if (renamed) return { is: "company", stored: await loadStored(db, renamed) };
    const reading = answers.find((r) => r.addition_id === wishes[0].id) ?? null;
    return { is: "waiting", ticker: wishes[0].ticker, asked: wishes[0].created_at, reading };
  } catch {
    return { is: "unread" };
  }
}

async function loadStored(db: Db, company: CompanyRow): Promise<Stored> {
  const [reading = null] = await rows<Reading>(db.from("readings").select(READING).eq("company_id", company.id).neq("outcome", ALREADY).order("ended_at", { ascending: false }).order("id", { ascending: false }).limit(1));
  const empty = { company, reading, industry: null, documents: [], figures: [], checks: [], measures: [], rests: new Map(), definitions: [], lines: [] };
  if (company.kind !== "ordinary" || company.accounting_rules !== "us_gaap") return empty; // nothing is stored for it, and nothing would fit
  const of = <T,>(table: string, columns: string, order: string[]) => every<T>(db, table, columns, order, (query) => query.eq("company_id", company.id));
  const [documents, figures, checks, measures, definitions, lines, [industry = null]] = await Promise.all([
    of<DocumentRow>("documents", "id, link, form, kind, is_amendment, period_start, period_end, filed", ["filed", "id"]),
    of<FigureRow>("figures_current", "id, document_id, line_id, segment, period_start, period_end, value, unit, currency, note", ["id"]),
    of<CheckRow>("checks_current", "document_id, name, period_start, period_end, status, difference, because", ["id"]),
    of<MeasureRow>("measures_current", "id, measure_id, measure_version, unit, segment, basis, fiscal_year, period_start, period_end, value, currency, reason, detail, notes, restated, failed_checks, close_day, close_price", ["id"]),
    every<Definition>(db, "measure_definitions", "id, version, label, words, unit, places", ["id", "version"], (query) => query),
    every<LineRow>(db, "lines", "id, version, name, meaning, unit, statement, period", ["version", "id"], (query) => query),
    of<IndustryRow>("industries_current", "company_id, playbook, second_playbook, reason, created_by", ["company_id"]),
  ]);
  const rests = new Map<number, number[]>();
  const links = await Promise.all(chunked(measures.map((m) => m.id), 150).map((ids) =>
    every<{ measure_id: number; figure_id: number }>(db, "measure_figures", "measure_id, figure_id", ["measure_id", "figure_id"], (query) => query.in("measure_id", ids))));
  for (const { measure_id, figure_id } of links.flat()) rests.set(measure_id, [...(rests.get(measure_id) ?? []), figure_id]);
  return { ...empty, industry, documents, figures, checks, measures, rests, definitions, lines };
}
