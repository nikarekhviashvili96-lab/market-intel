// The stored rows of Companies (SPEC-0026; supabase/migrations/20261229170000_spec0026_companies.sql), read with the owner's own
// session: row-level security answers nobody else. Nothing is asked of any outside service and nothing is started.
//
// NOT in the cross-request cache, on purpose, as Research is not: the job tells the site nothing after a run (PLAN-0017 T4), and
// the owner alone opens these pages. Every open reads the newest rows. A read that fails never shows an error's text.
import type { SupabaseClient } from "@supabase/supabase-js";
import { chunked, readAllRows } from "@/lib/paged";
import { readObservations } from "@/lib/load-many";
import type { Point } from "@/lib/observations";
import { sameTicker } from "./ask";
import { waitingOf } from "./list";
import { readableName, withReadableName } from "./names";
import { LIST_MEASURES } from "./overview";
import { PEER_MEASURES, proposePeers } from "./peer-rules";
import { withNewestCloses } from "./reprice";
import { peerSet, type PeerSet, type PeerWord, type Proposed } from "./peer-set";
import type { Trait, Traits } from "./traits";
import type { Unit } from "./words";

export { sameTicker };

export type CompanyRow = {
  id: string;
  /** Its everyday name (./names); `legal` is the one the source gives, which the list's rows carry in `name`. */
  name: string;
  legal?: string;
  ticker: string | null;
  /** The SEC's number. */
  cik?: string | null;
  year_end_month: number;
  kind: "ordinary" | "financial";
  financial_kind: string | null;
  accounting_rules: "us_gaap" | "ifrs" | "other";
  industry_code: string;
  latest_filed: string | null;
  /** The daily check (./checked): when it was last answered, the newest report known, and one that is out without its figures. Not there: the migration has not run. */
  last_checked?: string | null;
  newest_form?: string | null;
  newest_filed?: string | null;
  waiting_form?: string | null;
  waiting_filed?: string | null;
  /** Of its business address and of its registration, as the source's record has them; empty or not there: not read yet. */
  business_country?: string | null;
  registered_country?: string | null;
  /** Read for a comparison only: it is in no list, count, filter or choice, and only its own page and Compare show it. */
  for_comparison?: boolean;
};
export type Reading = { addition_id: string | null; company_id: string | null; ended_at: string; outcome: string; detail: string | null };
/** The outcome of a wish for a company that was there already: it says nothing of the company's figures. */
export const ALREADY = "already on the site";
export type Wish = { id: string; ticker: string; created_at: string; for_comparison?: boolean };
export type Industry = { company_id: string; playbook: string };
/** The playbook that stands for a company: the owner's choice (`created_by`), or else the newest proposal with its reason. */
export type IndustryRow = Industry & { second_playbook: string | null; reason: string | null; created_by: string | null };
export type DocumentRow = { id: string; link: string | null; form: string; kind: "annual" | "quarterly"; is_amendment: boolean; period_start: string | null; period_end: string; filed: string };
export type FigureRow = { id: number; document_id: string; line_id: string; segment: string | null; period_start: string | null; period_end: string; value: number; unit: Unit; currency: string | null; /** The source's own name of the figure: a tag of the company's file. */ place: string; note: string | null };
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
/** One line or one measure in one quarter, as the view companies.quarters_current gives it (20261231000400): a value or the reason why there is none. */
export type QuarterRow = {
  kind: "line" | "measure";
  item_id: string;
  item_version: number;
  unit: Unit;
  fiscal_year: number;
  /** 1 to 4, within the company's own fiscal year. */
  quarter: number;
  quarter_start: string;
  quarter_end: string;
  basis: "quarter" | "last twelve months" | "at the quarter's end";
  /** What the value is really over; no start for what stands at a day. */
  period_start: string | null;
  period_end: string | null;
  value: number | null;
  currency: string | null;
  /** How it was made, where no report gives it. */
  calculated: string | null;
  reason: string | null;
  detail: string | null;
  notes: string[];
  restated: boolean;
  failed_checks: string[];
  figure_ids: number[];
  close_day: string | null;
  close_price: number | null;
};
export type Definition = { id: string; version: number; label: string; words: string; unit: Unit; places: string[]; /** Which direction is the better one: the rule of "best" (./peer-rules) reads it. */ better: "high" | "low" | "none"; /** What the job calculates: ./formula draws it. */ expression?: string | null; /** The everyday name, and one sentence on what the measure tells (companies.measure_names). Not there before the job has stored them: the exact name then stands. */ short?: string | null; tells?: string | null };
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
  /** Read only for the quarterly view. Empty: the company was read before quarters were stored; null: they could not be read. */
  quarters?: QuarterRow[] | null;
};
/** What the block Peers rests on (REQ-2613): which companies stand there and why, all he may choose from, and the stored rows of the
 *  latest fiscal year of each one shown. */
export type PeerRows = {
  peers: string[];
  /** The owner's own choice; else the proposal made by code. */
  chosen: boolean;
  /** Why none is proposed. */
  none: string | null;
  others: { company: CompanyRow; /** It shares a playbook with this company. */ same: boolean }[];
  stored: Pick<Stored, "company" | "documents" | "figures" | "measures" | "rests">[];
  /** The list with a reason for each (D-761 point 3), from all companies of the SEC; null until the job has proposed any for this company
   *  and he has said nothing: then the companies of the site above stand alone, as before. */
  list: PeerListRows | null;
};
export type PeerListRows = { confirmed: boolean; peers: (PeerSet["peers"][number] & { name: string; ticker: string; /** Null: not on the site. */ site: CompanyRow | null })[] };
/** What an address leads to: a company, one that waits for its reading, nothing — or "unread", when the database did not answer. */
export type Found = { is: "company"; stored: Stored; /** null: they could not be read, or the company has no such block. */ peers: PeerRows | null } | { is: "waiting"; ticker: string; asked: string; reading: Reading | null } | { is: "nothing" } | { is: "unread" };

/** Every column of the view: one that a migration adds is then missing until it has run, and no page breaks. */
const COMPANY = "*";
const READING = "addition_id, company_id, ended_at, outcome, detail";
const WISH = "*"; // as COMPANY
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TICKER = /^[A-Z0-9][A-Z0-9.-]{0,14}$/;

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
export type Db = ReturnType<typeof schema>;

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

export type Listed = { companies: CompanyRow[]; readings: Reading[]; wishes: Wish[]; industries: Industry[]; /** What each company is, by its id; not there or empty: not read. */ traits?: Map<string, Traits> };

/** What the companies are (companies.traits_current, 20270102000100): `ids`, or all of them. Null: it could not be read, which is also how it is
 *  before the migration has run; every page stands without it. */
export async function loadTraits(db: Db, ids?: string[]): Promise<Map<string, Traits> | null> {
  try {
    const found = await every<Trait & { company_id: string }>(db, "traits_current", "company_id, trait, value, standing, source, created_at", ["company_id", "trait"], (query) => (ids ? query.in("company_id", ids) : query));
    const of = new Map<string, Traits>();
    for (const { company_id, ...one } of found) of.set(company_id, { ...of.get(company_id), [one.trait]: one });
    return of;
  } catch {
    return null;
  }
}

/** Every company of the site, with its everyday name. */
const companiesOf = async (db: Db): Promise<CompanyRow[]> => (await every<CompanyRow>(db, "company_list", COMPANY, ["name", "id"], (query) => query)).map(withReadableName);

/** The companies on his list, and the ones he asked for it: what was only read for a comparison is not among them. */
const onList = <T extends { for_comparison?: boolean }>(rows: T[]): T[] => rows.filter((row) => !row.for_comparison);

/** The list page's rows; null when they could not be read. */
export async function loadList(supabase: SupabaseClient): Promise<Listed | null> {
  const db = schema(supabase);
  try {
    const [companies, readings, wishes, industries, traits] = await Promise.all([
      companiesOf(db),
      every<Reading>(db, "readings", READING, ["-ended_at", "-id"], (query) => query),
      every<Wish>(db, "additions", WISH, ["-created_at", "id"], (query) => query),
      every<Industry>(db, "industries_current", "company_id, playbook", ["company_id"], (query) => query),
      loadTraits(db),
    ]);
    return { companies: onList(companies), readings, wishes: onList(wishes), industries, traits: traits ?? undefined };
  } catch {
    return null;
  }
}

/** One year of a measure as the view companies.list_measures gives it. */
export type Result = { id: string; year: number; end: string | null; value: number | null; reason: string | null; detail: string | null; failed: string[] };
/** Null: it could not be read, and the cells say so. */
export type ListFigures = { results: Map<string, Result[]> | null; definitions: Definition[]; closes: Map<string, Point[]> | null };
/** A close older than this is no price of today: the list then says that none is stored. */
const CLOSE_DAYS = 10;

/** What the overview shows beside the list's own rows, in three reads however many companies there are (the closes: one for each hundred): the
 *  measures, one row a company; their definitions; the closes of the last days. The list stands without what cannot be read. */
export async function loadListFigures(supabase: SupabaseClient, tickers: string[], now: Date): Promise<ListFigures> {
  const db = schema(supabase);
  const since = new Date(now.getTime() - CLOSE_DAYS * 86_400_000).toISOString().slice(0, 10);
  const measures = async () => {
    const found = await every<{ company_id: string; results: Result[] }>(db, "list_measures", "company_id, results", ["company_id"], (query) => query);
    return new Map(found.map((row) => [row.company_id, row.results]));
  };
  const closes = async () => {
    const found = new Map<string, Point[]>(tickers.map((ticker) => [ticker, []]));
    if (tickers.length) for (const o of await readObservations(supabase, tickers, since)) found.get(o.series_id)?.push({ date: o.observation_date, value: Number(o.value) });
    return found;
  };
  const definitions = every<Definition>(db, "measure_definitions", "id, version, label, words, unit, places, better", ["id", "version"], (query) => query.in("id", [...LIST_MEASURES]));
  const [first, second, third] = await Promise.all([measures().catch(() => null), definitions.catch(() => []), closes().catch(() => null)]);
  return { results: first, definitions: second, closes: third };
}

/** The company's rows with what rests on a price at the newest stored close (./reprice, D-783). */
async function atNewestClose(supabase: SupabaseClient, found: Found): Promise<Found> {
  return found.is === "company" ? { ...found, stored: (await withNewestCloses(supabase, [found.stored]))[0] } : found;
}

export async function loadCompany(supabase: SupabaseClient, wanted: { id: string } | { ticker: string }, quarterly = false): Promise<Found> {
  const db = schema(supabase);
  try {
    const listed = db.from("company_list").select(COMPANY);
    // two companies can carry one ticker after a renaming: the one with the newer report is meant
    const found = (await rows<CompanyRow>("id" in wanted ? listed.eq("id", wanted.id) : listed.eq("ticker", wanted.ticker))).map(withReadableName);
    const company = found.sort((a, b) => (b.latest_filed ?? "").localeCompare(a.latest_filed ?? ""))[0];
    if (company) return await atNewestClose(supabase, await loadFound(db, company, quarterly));
    if ("id" in wanted) return { is: "nothing" };
    const wishes = await every<Wish>(db, "additions", WISH, ["-created_at", "id"], (query) => query.in("ticker", [...new Set([wanted.ticker, wanted.ticker.replaceAll("-", ".")])]));
    if (!wishes[0]) return { is: "nothing" };
    const answers = (await Promise.all(chunked(wishes.map((w) => w.id), 150).map((ids) => every<Reading>(db, "readings", READING, ["-ended_at", "-id"], (query) => query.in("addition_id", ids))))).flat();
    // a company renamed since, or asked for by the ticker of another share class: the answer to the wish names it
    const named = answers.find((r) => r.company_id !== null && (r.outcome === "stored" || r.outcome === ALREADY))?.company_id;
    const [renamed] = named ? (await rows<CompanyRow>(db.from("company_list").select(COMPANY).eq("id", named))).map(withReadableName) : [];
    if (renamed) return await atNewestClose(supabase, await loadFound(db, renamed, quarterly));
    const reading = answers.find((r) => r.addition_id === wishes[0].id) ?? null;
    return { is: "waiting", ticker: wishes[0].ticker, asked: wishes[0].created_at, reading };
  } catch {
    return { is: "unread" };
  }
}

const DEFINITION = "id, version, label, words, unit, places, better";
/** The definitions with what the job calculates, each with its measure's everyday name and sentence. The names stand in a table of their
 *  own (20261231000700): until its migration has run and the job has filled it, the exact names stand. */
async function definitionsOf(db: Db): Promise<Definition[]> {
  const [definitions, names] = await Promise.all([
    every<Definition>(db, "measure_definitions", `${DEFINITION}, expression`, ["id", "version"], (query) => query),
    every<{ measure_id: string; short: string; tells: string }>(db, "measure_names_current", "measure_id, short, tells", ["measure_id"], (query) => query).catch(() => []),
  ]);
  const named = new Map(names.map((name) => [name.measure_id, name]));
  return definitions.map((d) => ({ ...d, short: named.get(d.id)?.short ?? null, tells: named.get(d.id)?.tells ?? null }));
}

/** A company of the group "US companies" that has figures. Only these stand beside each other in Compare and as peers, and are valued: the amounts of
 *  the others are in other currencies, which those pages do not turn into one yet. Their own page shows their figures. */
export const fits = (company: CompanyRow): boolean => company.kind === "ordinary" && company.accounting_rules === "us_gaap";

async function loadFound(db: Db, company: CompanyRow, quarterly: boolean): Promise<Found> {
  // peers that cannot be read take nothing from the company's own page
  const [stored, peers] = await Promise.all([loadStored(db, company, quarterly), fits(company) ? loadPeers(db, company).catch(() => null) : null]);
  return { is: "company", stored, peers };
}

const DOCUMENT = "id, link, form, kind, is_amendment, period_start, period_end, filed";
const FIGURE = "id, document_id, line_id, segment, period_start, period_end, value, unit, currency, place, note";
const QUARTER = "kind, item_id, item_version, unit, fiscal_year, quarter, quarter_start, quarter_end, basis, period_start, period_end, value, currency, calculated, reason, detail, notes, restated, failed_checks, figure_ids, close_day, close_price";
const MEASURE = "id, measure_id, measure_version, unit, segment, basis, fiscal_year, period_start, period_end, value, currency, reason, detail, notes, restated, failed_checks, close_day, close_price";

async function loadLinks(db: Db, measures: { id: number }[]): Promise<Map<number, number[]>> {
  const rests = new Map<number, number[]>();
  const links = await Promise.all(chunked(measures.map((m) => m.id), 150).map((ids) =>
    every<{ measure_id: number; figure_id: number }>(db, "measure_figures", "measure_id, figure_id", ["measure_id", "figure_id"], (query) => query.in("measure_id", ids))));
  for (const { measure_id, figure_id } of links.flat()) rests.set(measure_id, [...(rests.get(measure_id) ?? []), figure_id]);
  return rests;
}

/** Before the migration 20261231000500 has run there are no such views: then nothing is proposed yet. Any other refusal is a failure. */
const NO_VIEW = ["PGRST205", "42P01"];
async function rowsIfThere<T>(ask: PromiseLike<{ data: unknown; error: { code?: string } | null }>): Promise<T[]> {
  const answer = await ask;
  return answer.error?.code && NO_VIEW.includes(answer.error.code) ? [] : rows<T>(Promise.resolve(answer));
}

/** The set as it stands for one company: the newest proposal under his own words. `before`: his peers of the time before, by the SEC's number. */
export async function loadPeerSet(db: Db, company: string, before: string[]): Promise<{ set: PeerSet; proposals: Proposed[]; words: PeerWord[] }> {
  const [proposals, words, once] = await Promise.all([
    rowsIfThere<Proposed>(db.from("peer_proposals_current").select("place, peer_cik, ticker, name, evidence, weak, reason, quote, link").eq("company_id", company)),
    rowsIfThere<PeerWord>(db.from("peer_choices_current").select("peer_cik, choice, created_at").eq("company_id", company)),
    // the view above holds only his newest word on each peer; that he once confirmed a set stays true after he removed them all
    rowsIfThere<{ peer_cik: string }>(db.from("peer_choices").select("peer_cik").eq("company_id", company).eq("choice", "confirmed").limit(1)),
  ]);
  return { set: peerSet(proposals, words, before, once.length > 0), proposals, words };
}

async function loadPeerList(db: Db, own: CompanyRow, companies: CompanyRow[], before: string[]): Promise<PeerListRows | null> {
  const { set, proposals, words } = await loadPeerSet(db, own.id, before);
  if (!proposals.length && !words.length) return null;
  const site = new Map(companies.flatMap((company) => (company.cik ? [[company.cik, company] as const] : [])));
  const unnamed = set.peers.filter(({ cik, proposed }) => !proposed && !site.has(cik)).map(({ cik }) => cik);
  const listed = unnamed.length ? await rows<{ cik: string; ticker: string; name: string }>(db.from("listings_current").select("cik, ticker, name").in("cik", unnamed)) : [];
  return {
    confirmed: set.confirmed,
    peers: set.peers.flatMap((peer) => {
      const there = site.get(peer.cik) ?? null;
      if (there?.kind === "financial") return []; // it became a bank: the measures do not fit it
      const named = there?.ticker ? { ticker: there.ticker, name: there.name } : (peer.proposed ?? listed.filter(({ cik }) => cik === peer.cik).sort((a, b) => a.ticker.length - b.ticker.length || a.ticker.localeCompare(b.ticker))[0]);
      return named ? [{ ...peer, name: there?.ticker ? there.name : readableName(named.name), ticker: named.ticker, site: there }] : [];
    }),
  };
}

async function loadPeers(db: Db, own: CompanyRow): Promise<PeerRows> {
  const [companies, industries, his] = await Promise.all([
    companiesOf(db),
    every<Omit<IndustryRow, "reason" | "created_by">>(db, "industries_current", "company_id, playbook, second_playbook", ["company_id"], (query) => query),
    // his own set only: nothing writes a stored proposal yet
    rows<{ place: number; peer_id: string; created_by: string | null }>(db.from("peers_current").select("place, peer_id, created_by").eq("company_id", own.id)),
  ]);
  const known = new Map(companies.map((company) => [company.id, company]));
  // one that has since become a bank, or files under other rules, leaves the set: its old figures would stand beside measures that do not fit it
  const still = (id: string): boolean => known.has(id) && fits(known.get(id)!);
  const choice = his.filter((row) => row.created_by !== null && still(row.peer_id)).sort((a, b) => a.place - b.place).map((row) => row.peer_id);
  const books = new Map(industries.map((row) => [row.company_id, [row.playbook, row.second_playbook]]));
  const others = onList(companies).filter((company) => company.id !== own.id && fits(company));
  const list = await loadPeerList(db, own, companies, choice.flatMap((id) => known.get(id)!.cik ?? []));
  const revenue = choice.length || list ? [] : await yearly(db, [own.id, ...others.map((company) => company.id)], ["revenue_shown"]);
  const proposal = proposePeers(own.id, others, books, new Map(revenue.map((m) => [m.company_id, m.value])));
  const peers = list ? list.peers.flatMap(({ site }) => (site && fits(site) ? [site.id] : [])) : choice.length ? choice : proposal.peers;
  const measures = await yearly(db, peers, PEER_MEASURES);
  const rests = await loadLinks(db, measures);
  const figures = (await Promise.all(chunked([...new Set([...rests.values()].flat())], 150).map((ids) => every<FigureRow>(db, "figures_current", FIGURE, ["id"], (query) => query.in("id", ids))))).flat();
  const documents = (await Promise.all(chunked([...new Set(figures.map((f) => f.document_id))], 150).map((ids) => every<DocumentRow>(db, "documents", DOCUMENT, ["filed", "id"], (query) => query.in("id", ids))))).flat();
  return {
    peers, list, chosen: choice.length > 0, none: proposal.none,
    others: others.map((company) => ({ company, same: proposal.same.includes(company.id) })),
    stored: peers.map((id) => {
      const mine = measures.filter((m) => m.company_id === id);
      const used = new Set(mine.flatMap((m) => rests.get(m.id) ?? []));
      const its = figures.filter((f) => used.has(f.id));
      return { company: known.get(id)!, measures: mine, rests, figures: its, documents: documents.filter((d) => its.some((f) => f.document_id === d.id)) };
    }),
  };
}

/** These measures of these companies, each company for its own latest fiscal year. */
async function yearly(db: Db, companies: string[], measures: string[]): Promise<(MeasureRow & { company_id: string })[]> {
  const found = (await Promise.all(chunked(companies, 100).map((ids) =>
    every<MeasureRow & { company_id: string }>(db, "measures_current", `company_id, ${MEASURE}`, ["id"], (query) => query.in("company_id", ids).in("measure_id", measures).eq("basis", "fiscal year"))))).flat()
    .filter((m) => m.segment === null && m.fiscal_year !== null && m.period_end !== null);
  const latest = new Map<string, number>();
  for (const m of found) latest.set(m.company_id, Math.max(m.fiscal_year!, latest.get(m.company_id) ?? 0));
  return found.filter((m) => m.fiscal_year === latest.get(m.company_id));
}

async function loadStored(db: Db, company: CompanyRow, quarterly: boolean): Promise<Stored> {
  const [reading = null] = await rows<Reading>(db.from("readings").select(READING).eq("company_id", company.id).neq("outcome", ALREADY).order("ended_at", { ascending: false }).order("id", { ascending: false }).limit(1));
  const empty = { company, reading, industry: null, documents: [], figures: [], checks: [], measures: [], rests: new Map(), definitions: [], lines: [] };
  if (company.kind !== "ordinary") return empty; // nothing is stored for it, and nothing would fit
  const of = <T,>(table: string, columns: string, order: string[]) => every<T>(db, table, columns, order, (query) => query.eq("company_id", company.id));
  const [documents, figures, checks, measures, definitions, lines, [industry = null], quarters] = await Promise.all([
    of<DocumentRow>("documents", DOCUMENT, ["filed", "id"]),
    of<FigureRow>("figures_current", FIGURE, ["id"]),
    of<CheckRow>("checks_current", "document_id, name, period_start, period_end, status, difference, because", ["id"]),
    of<MeasureRow>("measures_current", MEASURE, ["id"]),
    definitionsOf(db),
    every<LineRow>(db, "lines", "id, version, name, meaning, unit, statement, period", ["version", "id"], (query) => query),
    of<IndustryRow>("industries_current", "company_id, playbook, second_playbook, reason, created_by", ["company_id"]),
    // quarters that cannot be read take nothing from the page: it says so
    quarterly ? of<QuarterRow>("quarters_current", QUARTER, ["quarter_end", "kind", "item_id"]).catch(() => null) : undefined,
  ]);
  return { ...empty, quarters, industry, documents, figures, checks, measures, rests: await loadLinks(db, measures), definitions, lines };
}

/** A ticker he asked for that is not on the site: its name in the SEC's list, how its reading stands, and how long it may still take. */
export type Waiting = { ticker: string; name: string | null; text: string; left: number | null };
export type Compared = { companies: CompanyRow[]; stored: Stored[]; waiting: Waiting[]; /** The names of both, in the order of the address. */ order: string[]; unknown: string[]; over: string[] };

/** Of these tickers those that were asked for: the company the reading found under another ticker, or how the reading stands. */
async function loadAsked(db: Db, tickers: string[], companies: CompanyRow[], now: Date): Promise<Map<string, CompanyRow | Waiting>> {
  if (!tickers.length) return new Map();
  const wishes = await every<Wish>(db, "additions", WISH, ["-created_at", "id"], (query) => query.in("ticker", [...new Set(tickers.flatMap((ticker) => [ticker, ticker.replaceAll("-", ".")]))]));
  if (!wishes.length) return new Map();
  const [answers, names] = await Promise.all([
    Promise.all(chunked(wishes.map((w) => w.id), 150).map((ids) => every<Reading>(db, "readings", READING, ["-ended_at", "-id"], (query) => query.in("addition_id", ids)))).then((all) => all.flat()),
    rows<{ ticker: string; name: string }>(db.from("listings_current").select("ticker, name").in("ticker", tickers)).then((all) => all.map(withReadableName)).catch(() => []),
  ]);
  return new Map(tickers.flatMap((ticker): [string, CompanyRow | Waiting][] => {
    const his = wishes.filter((wish) => sameTicker(wish.ticker) === ticker); // the newest first
    if (!his.length) return [];
    const ids = new Set(his.map((wish) => wish.id));
    const renamed = answers.find((r) => r.addition_id !== null && ids.has(r.addition_id) && r.company_id !== null && (r.outcome === "stored" || r.outcome === ALREADY))?.company_id;
    const company = companies.find((one) => one.id === renamed);
    if (company) return [[ticker, company]];
    return [[ticker, { ticker, name: names.find((one) => one.ticker === ticker)?.name ?? null, ...waitingOf(his[0].created_at, answers.find((r) => r.addition_id === his[0].id) ?? null, now) }]];
  }));
}

/** The stored close the company's page uses, the newest of its measures' own (REQ-2611), as the database writes it: a text, so nothing
 *  rounds it on the way. Null: no measure of the company uses a close. Throws when the database does not answer. */
export async function loadClose(supabase: SupabaseClient, company: string): Promise<{ close: string; day: string } | null> {
  const used = await every<{ close_day: string | null; close_price: string | number | null }>(schema(supabase), "measures_current", "close_day, close_price::text", ["id"], (query) => query.eq("company_id", company));
  const [newest] = used.filter((row) => row.close_day !== null && row.close_price !== null).sort((a, b) => b.close_day!.localeCompare(a.close_day!));
  return newest ? { close: String(newest.close_price), day: newest.close_day! } : null;
}

/** What Compare rests on (REQ-2614; PLAN-0017 T8): every company he may choose, and the stored rows of those the address names, in its
 *  order, at most `most` of them: a name the site does not have and nobody asked for is in `unknown`, one that was asked for and is not there
 *  (yet) is in `waiting`, a company named twice counts once, and those beyond `most` are in `over` and are not read. `companies` are those of
 *  his list; one read for a comparison is found by its name all the same. Null when the database did not answer. */
export async function loadCompared(supabase: SupabaseClient, wanted: readonly string[], most = 4, now = new Date(), quarterly = false): Promise<Compared | null> {
  const db = schema(supabase);
  try {
    const companies = await companiesOf(db);
    // two companies can carry one ticker after a renaming: the one with the newer report is meant
    const named = wanted.map((name) => companies.filter((c) => c.id === name || c.ticker === name).sort((a, b) => (b.latest_filed ?? "").localeCompare(a.latest_filed ?? ""))[0] as CompanyRow | undefined);
    const asked = await loadAsked(db, wanted.filter((name, i) => !named[i] && !UUID.test(name)), companies, now);
    const each = wanted.map((name, i) => named[i] ?? asked.get(name));
    const found = [...new Set(each.filter((one) => one !== undefined))];
    const [shown, over] = [found.slice(0, most), found.slice(most)];
    const isCompany = (one: CompanyRow | Waiting): one is CompanyRow => "id" in one;
    return {
      companies: onList(companies), stored: await withNewestCloses(supabase, await Promise.all(shown.filter(isCompany).map((company) => loadStored(db, company, quarterly)))), waiting: shown.filter((one): one is Waiting => !isCompany(one)),
      order: shown.map((one) => (isCompany(one) ? (one.ticker ?? one.id) : one.ticker)),
      unknown: wanted.filter((_, i) => each[i] === undefined), over: over.map((one) => one.ticker ?? (isCompany(one) ? one.name : "")),
    };
  } catch {
    return null;
  }
}
