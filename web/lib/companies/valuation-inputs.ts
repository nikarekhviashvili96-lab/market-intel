// What one company's valuation is calculated from (SPEC-0027 REQ-2701, REQ-2703; ADR-0120 point 2): the document the Companies job stored
// of the company's filings, the newest stored close of its ticker (./newest-close), and the stored ten-year Treasury yield the site shows. Read only through
// `ownerOnly()`, and `keep` says no, so nothing of them stays between requests. The numbers go on as text: nothing is rounded here.
//
// For the lab's football field (the owner, 2026-12-31) it also hands on what is stored already: the company's own daily closes of 52
// weeks, and the stored quarters of the peers he confirmed. Rows as the database holds them: nothing is calculated, summed or chosen
// here but which rows to read; the calculation (ingest/valuation_inputs/beside.py) makes every figure and names every missing one.
// These two reads take nothing from the valuation itself: when one fails, its entries say that they were not handed over.
import type { SupabaseClient } from "@supabase/supabase-js";
import { cachedMany, ownerOnly } from "@/lib/cached";
import { readAllRows } from "@/lib/paged";
import { DGS10 } from "@/lib/registry";
import { every, fits, loadClose, loadPeerSet, schema, type CompanyRow, type Db } from "./load";
import { ASSUMES, NARROW } from "./quarters";
import { newestClose, TICKER } from "./newest-close";
import type { HandedClose, HandedOwn, HandedPeers, HandedPrices, HandedQuarter, StoredInputs } from "./valuation-service";

const DAY_MS = 86_400_000;
const iso = (at: number) => new Date(at).toISOString().slice(0, 10);
const daysFrom = (day: string, days: number) => iso(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS);

/** The 52 weeks before the day of the price, and a week more: the calculation wants to see that the closes reach back that far. */
const RANGE_DAYS = 53 * 7;
/** A peer's stored close further than this from the day of the price is not moved to it: its closes between are not read. */
const FURTHEST_CLOSE_DAYS = 120;
/** The stored quarters read: the newest four are used; eight are stored. */
const QUARTERS_DAYS = 800;
/** What a multiple is made of (beside.py, LINES and AT_CLOSE): four lines of a quarter, and two values that stand at a stored close. */
const LINES = ["revenue", "operating_income", "depreciation_amortisation", "net_income"];
const AT_CLOSE = ["enterprise_value", "market_value"];
/** Stage 1's measures of a fiscal year that the company's own multiples of five years are made of (beside.py, AT_YEAR and OWN). */
const YEARLY = ["enterprise_value", "market_value", "net_debt", "ebitda", "operating_income_shown", "revenue_shown"];
/** Lines of the reports themselves, for a company whose share count is not stored (SPEC-0027 §4f; beside.py, AVERAGE and BRIDGE_LINES): the
 *  diluted average of a fiscal year stands in for the count, and stage 1 then has no market value and no enterprise value of the year, so
 *  the year's bridge is made of net debt and the lines stage 1 adds to it where they are filed. */
const AVERAGE = "weighted_shares_diluted";
const BRIDGE_LINES = ["non_controlling_interests", "redeemable_interests", "preferred_shares"];
const YEARS = 5;
/** The last close on or before a fiscal year's end is looked for in this many days before it (beside.py, CLOSE_SLACK). */
const YEAR_END_DAYS = 7;
/** A share count up to this far before the oldest year end may be the nearest (beside.py, COUNT_SLACK): splits are read from there on. */
const COUNT_DAYS = 120;

/** null: no document of this company is stored. Throws for anyone but the owner, and when the database does not answer. */
export const storedInputs = (supabase: SupabaseClient, company: string): Promise<StoredInputs | null> =>
  ownerOnly(supabase, { what: "valuation-inputs", params: company, tags: ["company"], age: "company", keep: () => false }, async () => {
    const today = iso(Date.now());
    const [stored] = await every<{ document: unknown }>(schema(supabase), "valuation_inputs_current", "document", ["company_id"], (query) => query.eq("company_id", company));
    if (!stored) return null;
    const ticker = (stored.document as { ticker?: unknown } | null)?.ticker;
    // the newest stored close of the ticker (./newest-close), not the close of the day the company was last read (D-783). When the daily
    // closes cannot be read, the close its stored measures were made with stands, as before
    const close = await newestClose(supabase, typeof ticker === "string" ? ticker : null, await sharesAsOf(schema(supabase), company, stored.document), today).catch(() => loadClose(supabase, company));
    const [rate, prices, peers, own] = await Promise.all([
      rateOf(supabase, close?.day ?? today),
      close && typeof ticker === "string" ? ownCloses(supabase, ticker, close.day).catch(() => null) : null,
      confirmedPeers(supabase, company, close?.day ?? null).catch(() => null),
      typeof ticker === "string" ? ownYears(supabase, company, ticker, close?.day ?? today).catch(() => null) : null,
    ]);
    return {
      document: stored.document,
      market: { close: close?.close ?? null, close_day: close?.day ?? null, risk_free: rate?.value ?? null, risk_free_day: rate?.day ?? null, today },
      prices,
      peers,
      own,
    };
  });

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** The day of the newest count of shares the stored document holds (the cover's and the dated counts): a close after a split never meets a
 *  count from before it. A document that names no such day has its market value made with the diluted average count of its newest fiscal
 *  year (ingest/valuation_inputs/rules.py, "average_count"): the end of that year is named here, and `sharesAsOf` below dates the average
 *  at the filing day of its report where that is stored. null: the document names neither a count nor a year. */
export function lastCount(document: unknown): string | null {
  const { cover_day: cover, counts, years } = (document ?? {}) as { cover_day?: unknown; counts?: unknown; years?: unknown };
  const days = (from: unknown[]) => from.filter((day): day is string => typeof day === "string" && DAY.test(day)).sort();
  const counted = days([cover, ...(Array.isArray(counts) ? counts.map((one: { day?: unknown } | null) => one?.day) : [])]);
  return counted.at(-1) ?? days(Array.isArray(years) ? years.map((one: { end?: unknown } | null) => one?.end) : []).at(-1) ?? null;
}

/** The day whose shares the document's count is in, for the close that meets it (./newest-close). A count of a day: that day. A document
 *  without one has its market value made with the diluted average of its newest fiscal year, and a report gives its average in the shares
 *  of the day it was FILED (beside.py, "A share count that is not stored"): a report filed after a split says every year in shares of
 *  after it. So the average is dated at the filing day of the report the newest filing's word comes from, not at the year's end; a split
 *  between the year's end and that filing then takes no close of before it. Where that report cannot be found, the year's end stands. */
async function sharesAsOf(db: Db, company: string, document: unknown): Promise<string | null> {
  const end = lastCount(document);
  if (end === null || hasCount(document)) return end; // a count of a day, or nothing at all
  const filed = await averageFiled(db, company, end).catch(() => null);
  return filed !== null && filed > end ? filed : end;
}

/** Whether the document names a day of a count of shares at all (the cover's, or a dated one). */
function hasCount(document: unknown): boolean {
  const { cover_day: cover, counts } = (document ?? {}) as { cover_day?: unknown; counts?: unknown };
  return [cover, ...(Array.isArray(counts) ? counts.map((one: { day?: unknown } | null) => one?.day) : [])].some((day) => typeof day === "string" && DAY.test(day));
}

/** A fiscal year has 52 or 53 weeks, or twelve months (ingest/companies/figures.py, `_YEAR_DAYS`). */
const YEAR_DAYS = [350, 380];
/** The filing day of the report that the diluted average of the fiscal year ending on `end` is read from: the newest filing that gives
 *  it for a period of a year (stage 1's own choice, as `reportedLines` below). null: no such row, or its report is not found. */
async function averageFiled(db: Db, company: string, end: string): Promise<string | null> {
  const rows = (await every<LineRow>(db, "figures_current", "document_id, line_id, segment, period_start, period_end, value::text, confirmed", ["id"],
    (query) => query.eq("company_id", company).in("line_id", [AVERAGE]).in("period_end", [end]))).filter((row) => {
    const days = row.period_start === null ? NaN : (Date.parse(row.period_end) - Date.parse(row.period_start)) / DAY_MS + 1;
    return row.line_id === AVERAGE && row.period_end === end && row.segment === null && row.confirmed !== false && days >= YEAR_DAYS[0] && days <= YEAR_DAYS[1];
  });
  if (!rows.length) return null;
  const filed = new Map((await every<Filed>(db, "documents", "id, filed, is_amendment", ["filed", "id"], (query) => query.in("id", [...new Set(rows.map((row) => row.document_id))]))).map((one) => [one.id, one]));
  const newest = rows.filter((row) => filed.has(row.document_id)).sort(newerBy(filed)).at(-1);
  return newest ? filed.get(newest.document_id)!.filed : null;
}

/** The stored yield of a day, the latest on or before it (SPEC-0027 §4c), in percent: the calculation takes any number for a percent, so a series whose registry row names another unit
 *  gives none, and so does a value that is no finite number. A stored yield has two decimals, and the shortest text of such a number is
 *  the number itself. */
async function rateOf(supabase: SupabaseClient, day: string): Promise<{ value: string; day: string } | null> {
  const loaded = await cachedMany(supabase, [{ ids: [DGS10.id], since: iso(Date.parse(day) - 366 * DAY_MS) }]);
  const series = loaded.kind === "readable" ? loaded.series.get(DGS10.id) : undefined;
  const newest = series?.row.units === DGS10.units ? series.points.findLast((point) => point.date <= day) : undefined;
  return newest && Number.isFinite(newest.value) ? { value: String(newest.value), day: newest.date } : null;
}

type CloseRow = { series_id: string; observation_date: string; raw_close: string | number; split_ratio: string | number };
/** The stored daily closes of some tickers between two days, as quoted (markets.price_basis_latest: the newest word on each day), oldest
 *  first for each. The owner reads them through the table's own row rules. */
async function closesOf(supabase: SupabaseClient, tickers: string[], from: string, to: string): Promise<Map<string, HandedClose[]>> {
  const out = new Map<string, HandedClose[]>(tickers.map((ticker) => [ticker, []]));
  if (!tickers.length) return out;
  const rows = await readAllRows<CloseRow>(
    (first, last, counted) =>
      supabase.schema("markets").from("price_basis_latest").select("series_id, observation_date, raw_close::text, split_ratio::text", counted ? { count: "exact" } : undefined)
        .in("series_id", tickers).gte("observation_date", from).lte("observation_date", to).order("series_id", { ascending: true }).order("observation_date", { ascending: true }).range(first, last),
    "the daily closes",
  );
  for (const row of rows) out.get(row.series_id)?.push([row.observation_date, String(row.raw_close), String(row.split_ratio)]);
  return out;
}

/** The company's own closes of the 52 weeks up to the day of its price. null: its ticker is no text a filter may hold. */
async function ownCloses(supabase: SupabaseClient, ticker: string, day: string): Promise<HandedPrices | null> {
  if (!TICKER.test(ticker)) return null;
  return { closes: (await closesOf(supabase, [ticker], daysFrom(day, -RANGE_DAYS), day)).get(ticker) ?? [] };
}

type YearRow = { measure_id: string; fiscal_year: number | null; period_start: string | null; period_end: string | null; value: string | number | null; segment: string | null };
type LineRow = { document_id: string; line_id: string; segment: string | null; period_start: string | null; period_end: string; value: string | number | null; confirmed: boolean | null };
type Filed = { id: string; filed: string; is_amendment: boolean };
type HandedYear = HandedOwn["years"][number];
/** The order of two rows by their reports: the later filing, of two of one day the amendment, then the report's id (figures.py, `_newest`). */
const newerBy = (filed: Map<string, Filed>) => (a: LineRow, b: LineRow) => {
  const [x, y] = [filed.get(a.document_id)!, filed.get(b.document_id)!];
  return x.filed !== y.filed ? (x.filed < y.filed ? -1 : 1) : x.is_amendment !== y.is_amendment ? (x.is_amendment ? 1 : -1) : x.id < y.id ? -1 : x.id > y.id ? 1 : 0;
};

/** The reports' own lines of some fiscal years, each as the newest filing gives it (stage 1's own choice: ingest/companies/figures.py,
 *  `_newest`), the average with that filing's day: a report gives its average in the shares of the day it was filed. Rows as stored:
 *  nothing is calculated here. An uploaded file he has not confirmed is not read, nor a row whose report is not found. */
async function reportedLines(db: Db, company: string, years: { fiscal_year: number; start: string | null; end: string }[]): Promise<HandedYear[]> {
  const rows = (await every<LineRow>(db, "figures_current", "document_id, line_id, segment, period_start, period_end, value::text, confirmed", ["id"],
    (query) => query.eq("company_id", company).in("line_id", [AVERAGE, ...BRIDGE_LINES]).in("period_end", years.map(({ end }) => end)))).filter((row) => row.segment === null && row.confirmed !== false);
  const ids = [...new Set(rows.map((row) => row.document_id))];
  const chunks = Array.from({ length: Math.ceil(ids.length / 150) }, (_, at) => ids.slice(at * 150, at * 150 + 150));
  const filed = new Map((await Promise.all(chunks.map((some) => every<Filed>(db, "documents", "id, filed, is_amendment", ["filed", "id"], (query) => query.in("id", some))))).flat().map((one) => [one.id, one]));
  const newer = newerBy(filed);
  const newest = (line: string, start: string | null, end: string) =>
    rows.filter((row) => row.line_id === line && row.period_start === start && row.period_end === end && filed.has(row.document_id)).sort(newer).at(-1);
  return years.flatMap(({ fiscal_year, start, end }) => {
    const text = (row: LineRow) => (row.value === null ? null : String(row.value));
    const average = start === null ? undefined : newest(AVERAGE, start, end); // of the year itself, never of its last quarter
    return [
      ...(average ? [{ measure: AVERAGE, fiscal_year, period_end: end, value: text(average), filed: filed.get(average.document_id)!.filed }] : []),
      ...BRIDGE_LINES.flatMap((line) => { const row = newest(line, null, end); return row ? [{ measure: line, fiscal_year, period_end: end, value: text(row) }] : []; }),
    ];
  });
}
/** The company's own past for its multiples of five fiscal year ends: stage 1's yearly measures of the five newest years, for each year
 *  end the stored closes of the week up to it (one close a year is all the rule needs, so no year of daily closes is read), every split
 *  from a little before the oldest of them, and its own quarters. null: its ticker is no text a filter may hold. */
async function ownYears(supabase: SupabaseClient, company: string, ticker: string, day: string): Promise<HandedOwn | null> {
  if (!TICKER.test(ticker)) return null;
  const db = schema(supabase);
  const [yearly, quarters] = await Promise.all([
    every<YearRow>(db, "measures_current", "measure_id, fiscal_year, period_start, period_end, value::text, segment", ["id"], (query) => query.eq("company_id", company).eq("basis", "fiscal year").in("measure_id", YEARLY)),
    every<QuarterRow>(db, "quarters_current", "company_id, kind, item_id, basis, quarter_start, quarter_end, value::text, close_day, close_price::text, notes", ["quarter_end", "kind", "item_id"],
      (query) => query.eq("company_id", company).eq("kind", "line").eq("basis", "quarter").in("item_id", LINES).gte("quarter_end", daysFrom(day, -QUARTERS_DAYS))),
  ]);
  const whole = yearly.filter((row): row is YearRow & { fiscal_year: number; period_end: string } => row.segment === null && row.fiscal_year !== null && row.period_end !== null);
  const newest = [...new Set(whole.map((row) => row.fiscal_year))].sort((a, b) => b - a).slice(0, YEARS);
  const measured = whole.filter((row) => newest.includes(row.fiscal_year));
  const of = [...newest].sort((a, b) => a - b).flatMap((fiscal_year) => {
    const its = measured.filter((row) => row.fiscal_year === fiscal_year);
    return its.length ? [{ fiscal_year, start: its.find((row) => row.period_start !== null)?.period_start ?? null, end: its[0].period_end }] : [];
  });
  // when the reports' own lines cannot be read, the years go without them: a year with a stored count needs none of them
  const lines = of.length ? await reportedLines(db, company, of).catch(() => [] as HandedYear[]) : [];
  const years: HandedYear[] = [...measured.map((row) => ({ measure: row.measure_id, fiscal_year: row.fiscal_year, period_end: row.period_end, value: row.value === null ? null : String(row.value) })), ...lines];
  const ends = [...new Set(years.map((row) => row.period_end))].sort();
  if (!ends.length) return { years, closes: [], splits: [], quarters: quarters.map(handed) };
  const [closes, splits] = await Promise.all([
    Promise.all(ends.map(async (end) => (await closesOf(supabase, [ticker], daysFrom(end, -YEAR_END_DAYS), end)).get(ticker) ?? [])),
    readAllRows<CloseRow>(
      (first, last, counted) =>
        supabase.schema("markets").from("price_basis_latest").select("series_id, observation_date, raw_close::text, split_ratio::text", counted ? { count: "exact" } : undefined)
          .eq("series_id", ticker).neq("split_ratio", 1).gte("observation_date", daysFrom(ends[0], -COUNT_DAYS - YEAR_END_DAYS)).order("observation_date", { ascending: true }).range(first, last),
      "the splits",
    ),
  ]);
  return {
    years, closes: closes.flat(), quarters: quarters.map(handed),
    // the filter is repeated here: a row with the ratio 1 is no split, whatever answered
    splits: splits.filter((row) => Number(row.split_ratio) !== 1).map((row) => [row.observation_date, String(row.split_ratio)]),
  };
}

type Company = Pick<CompanyRow, "id" | "name" | "ticker" | "kind" | "accounting_rules"> & { cik: string | null };
type QuarterRow = { company_id: string; kind: string; item_id: string; basis: string; quarter_start: string; quarter_end: string; value: string | number | null; close_day: string | null; close_price: string | number | null; notes?: string[] | null };

/** The peers the owner confirmed, never a proposed one, as the company's page decides the set (./peer-set, ./load): his own words on the
 *  SEC's list, and his set of before it. Not confirmed: no peer. A peer that is not on the site is named, with no figures; one that has
 *  become a bank or files under other rules is not of the set, as on the page. */
async function hisPeers(db: Db, company: string): Promise<{ confirmed: boolean; peers: { name: string; site: Company | null }[] } | null> {
  const companies = await every<Company>(db, "company_list", "id, cik, name, ticker, kind, accounting_rules", ["name", "id"], (query) => query);
  const fitting = (one: Company) => fits(one as CompanyRow);
  const own = companies.find(({ id }) => id === company);
  if (!own || !fitting(own)) return null;
  const old = await every<{ place: number; peer_id: string; created_by: string | null }>(db, "peers_current", "place, peer_id, created_by", ["place", "peer_id"], (query) => query.eq("company_id", company));
  const byId = new Map(companies.map((one) => [one.id, one]));
  const before = old.filter((row) => row.created_by !== null).sort((a, b) => a.place - b.place).flatMap((row) => {
    const peer = byId.get(row.peer_id);
    return peer && fitting(peer) && peer.cik ? [peer.cik] : [];
  });
  const { set } = await loadPeerSet(db, company, before);
  if (!set.confirmed) return { confirmed: false, peers: [] };
  const byCik = new Map(companies.flatMap((one) => (one.cik ? [[one.cik, one] as const] : [])));
  const peers = set.peers.filter(({ his }) => his).flatMap(({ cik, proposed }) => {
    const site = byCik.get(cik) ?? null;
    if (site && !fitting(site)) return [];
    return [{ name: site?.ticker ?? site?.name ?? proposed?.ticker ?? proposed?.name ?? `SEC number ${cik}`, cik, site }];
  });
  return { confirmed: true, peers: toldApart(peers) };
}

/** Two companies of the SEC's list may carry one ticker. Both stay the owner's peers: each of them is then named with its SEC number, so
 *  that a reader can tell them apart and the calculation does not have to number them. */
export function toldApart<T extends { name: string; cik: string }>(peers: T[]): Omit<T, "cik">[] {
  const times = new Map<string, number>();
  for (const { name } of peers) times.set(name, (times.get(name) ?? 0) + 1);
  return peers.map(({ cik, ...rest }) => ({ ...rest, name: (times.get(rest.name) ?? 0) > 1 ? `${rest.name} (SEC number ${cik})` : rest.name }));
}

const handed = (row: QuarterRow): HandedQuarter => ({
  item: row.item_id, basis: row.basis, quarter_start: row.quarter_start, quarter_end: row.quarter_end, value: row.value === null ? null : String(row.value),
  close_day: row.close_day, close: row.close_price === null ? null : String(row.close_price),
  // the mark of a quarter made on the assumption that nothing was changed twice within a year (SPEC-0027 §4o): the job writes it into the
  // row's notes, and the twelve months and the multiples built on the row carry it (beside.py, `assumed`). Only a marked row names it
  ...(Array.isArray(row.notes) && row.notes.some((note) => typeof note === "string" && note.includes(ASSUMES)) ? { assumes: true as const } : {}),
  ...(row.item_id === "depreciation_amortisation" && Array.isArray(row.notes) && row.notes.some((note) => typeof note === "string" && note.includes(NARROW)) ? { narrow: true as const } : {}),
});

/** His confirmed peers with their stored quarters, and the company's own. `day`: the day of the company's price, or null without one. */
async function confirmedPeers(supabase: SupabaseClient, company: string, day: string | null): Promise<HandedPeers | null> {
  const db = schema(supabase);
  const his = await hisPeers(db, company);
  if (!his) return null;
  if (!his.confirmed || !his.peers.length) return { confirmed: his.confirmed, own: [], peers: [] };
  const onSite = his.peers.flatMap(({ site }) => (site ? [site] : []));
  const since = daysFrom(day ?? iso(Date.now()), -QUARTERS_DAYS);
  const rows = await every<QuarterRow>(db, "quarters_current", "company_id, kind, item_id, basis, quarter_start, quarter_end, value::text, close_day, close_price::text, notes", ["company_id", "quarter_end", "kind", "item_id"],
    (query) => query.in("company_id", [company, ...onSite.map(({ id }) => id)]).in("item_id", [...LINES, ...AT_CLOSE]).gte("quarter_end", since));
  // a line of the quarter itself, or a measure that stands at a day: nothing else carries one of these names
  const wanted = rows.filter((row) => (row.kind === "line" && LINES.includes(row.item_id) && row.basis === "quarter") || (row.kind === "measure" && AT_CLOSE.includes(row.item_id)));
  const of = (id: string) => wanted.filter((row) => row.company_id === id).map(handed);
  // a peer's values stand at its own stored close: where that is another day, its closes from the one to the other
  const stored = new Map(onSite.map(({ id }) => [id, [...new Set(wanted.filter((row) => row.company_id === id && row.close_day !== null).map((row) => row.close_day!))]]));
  const apart = day === null ? [] : onSite.filter(({ id, ticker }) => ticker !== null && TICKER.test(ticker) && stored.get(id)!.some((one) => one !== day));
  const days = day === null ? [] : [day, ...apart.flatMap(({ id }) => stored.get(id)!)].filter((one) => Math.abs(Date.parse(one) - Date.parse(day)) <= FURTHEST_CLOSE_DAYS * DAY_MS).sort();
  // closes that cannot be read take no peer away: the calculation then names the close it lacks
  const none = new Map<string, HandedClose[]>();
  const closes = days.length ? await closesOf(supabase, apart.map(({ ticker }) => ticker!), days[0], days[days.length - 1]).catch(() => none) : none;
  return {
    confirmed: true,
    own: of(company),
    peers: his.peers.map(({ name, site }) => ({ name, quarters: site ? of(site.id) : null, closes: (site?.ticker ? closes.get(site.ticker) : undefined) ?? [] })),
  };
}
