// What one company's valuation is calculated from (SPEC-0027 REQ-2701, REQ-2703; ADR-0120 point 2): the document the Companies job stored
// of the company's filings, the stored close its page uses, and the stored ten-year Treasury yield the site shows. Read only through
// `ownerOnly()`, and `keep` says no, so nothing of them stays between requests. The numbers go on as text: nothing is rounded here.
//
// For the lab's football field (the owner, 2026-12-31) it also hands on what is stored already: the company's own daily closes of 52
// weeks, and the stored quarters of the peers he confirmed. Rows as the database holds them: nothing is calculated, summed or chosen
// here but which rows to read; the calculation (ingest/valuation_inputs/beside.py) makes every figure and names every missing one.
// These two reads take nothing from the valuation itself: when one fails, its entries say that they were not handed over.
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import settings from "@/api/_engine/valuation_inputs/settings.json";
import { cachedMany, ownerOnly } from "@/lib/cached";
import { readAllRows } from "@/lib/paged";
import { DGS10 } from "@/lib/registry";
import { every, fits, loadClose, loadPeerSet, schema, type CompanyRow, type Db } from "./load";
import type { Basis, Figures, Held } from "./saved-valuations";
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
/** The characters of a registered ticker (lib/load-portfolio.ts): the only text that goes into a filter of the prices. */
const TICKER = /^[A-Za-z0-9.^=_-]{1,20}$/;
/** What a multiple is made of (beside.py, LINES and AT_CLOSE): four lines of a quarter, and two values that stand at a stored close. */
const LINES = ["revenue", "operating_income", "depreciation_amortisation", "net_income"];
const AT_CLOSE = ["enterprise_value", "market_value"];
/** Stage 1's measures of a fiscal year that the company's own multiples of five years are made of (beside.py, AT_YEAR and OWN). */
const YEARLY = ["enterprise_value", "market_value", "ebitda", "operating_income_shown", "revenue_shown"];
const YEARS = 5;
/** The last close on or before a fiscal year's end is looked for in this many days before it (beside.py, CLOSE_SLACK). */
const YEAR_END_DAYS = 7;
/** A share count up to this far before the oldest year end may be the nearest (beside.py, COUNT_SLACK): splits are read from there on. */
const COUNT_DAYS = 120;

/** null: no document of this company is stored. Throws for anyone but the owner, and when the database does not answer. */
export const storedInputs = (supabase: SupabaseClient, company: string): Promise<StoredInputs | null> =>
  ownerOnly(supabase, { what: "valuation-inputs", params: company, tags: ["company"], age: "company", keep: () => false }, async () => {
    const today = iso(Date.now());
    const [[stored], close] = await Promise.all([
      every<{ document: unknown }>(schema(supabase), "valuation_inputs_current", "document", ["company_id"], (query) => query.eq("company_id", company)),
      loadClose(supabase, company),
    ]);
    if (!stored) return null;
    const ticker = (stored.document as { ticker?: unknown } | null)?.ticker;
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

/** The stored figures a saved case stands on (REQ-2729; ./saved-valuations): the same rows as above, without the closes and the peers. Only
 *  stored amounts that a suggestion is or is made of, held source values, and a print of all stored amounts: nothing a rule makes. Asked inside `ownerOnly()` (./saved-load). */
export async function basisOf(supabase: SupabaseClient, company: string): Promise<Omit<Basis, "rules_version" | "site_version">> {
  const [[stored], close] = await Promise.all([
    every<{ document: unknown }>(schema(supabase), "valuation_inputs_current", "document", ["company_id"], (query) => query.eq("company_id", company)),
    loadClose(supabase, company),
  ]);
  const rate = await rateOf(supabase, close?.day ?? iso(Date.now()));
  const document = (stored?.document ?? {}) as Record<string, unknown>;
  const last = (Array.isArray(document.years) ? document.years.at(-1) : null) as Record<string, unknown> | null | undefined;
  const text = (raw: unknown) => (typeof raw === "string" && raw.trim() ? raw : null);
  const from: Record<keyof Figures, unknown> = {
    cash: document.cash_and_investments, long_term_investments: last?.long_term_investments, equity_method_investments: last?.equity_method_investments,
    unlisted_equity_investments: last?.unlisted_equity_investments, equity_method_income_inside: document.equity_method_income_inside,
    debt: document.borrowings, borrowings_opening: document.borrowings_opening, interest_expense: document.interest_expense,
    pension_deficit: document.pension_deficit, pension_deficit_current: document.pension_deficit_current,
    preferred_shares: document.preferred_shares, minority_interests: document.minority_interests, cover_shares: document.cover_shares,
    diluted_average: document.diluted_average, basic_average: document.basic_average,
  };
  return {
    price: close?.close ?? null, price_day: close?.day ?? null, risk_free: rate?.value ?? null, risk_free_day: rate?.day ?? null,
    report: text(document.filing), report_end: text(last?.end), figures: Object.fromEntries(Object.entries(from).filter(([, amount]) => text(amount) !== null)),
    figures_print: printOf(document), ...heldOf(document, rate?.value ?? null),
  };
}

/** The held source values of the cost of capital this company's suggestions stand on (SPEC-0027 section 4m, c), as the settings beside the
 *  calculation have them: the premium; the beta of its industry group, once the owner has confirmed the group; and the row of the spread table
 *  its interest cover falls into. The row is chosen as the engine chooses it (rules.py, the cost of debt; settings.py, spread_of; a test holds
 *  the two together); no cover is worked out, kept or shown. Without operating income the engine takes the floor's row, or
 *  the rate the company pays where that is higher: then it makes the spread from stored amounts, which are in `figures`, and no row is held. */
export function heldOf(document: Record<string, unknown>, riskFree: string | null): Held {
  const { equity_premium: premium, betas, spreads } = settings;
  const group = (settings.groups as Record<string, { group: string; confirmed: boolean } | undefined>)[String(document.ticker)];
  const beta = group?.confirmed ? betas.rows.find((row) => row.group === group.group) : undefined;
  const last = (Array.isArray(document.years) ? document.years.at(-1) : null) as Record<string, unknown> | null | undefined;
  const [debt, opening, interest, income, gain, rate] = [document.borrowings, document.borrowings_opening, document.interest_expense, last?.operating_income, last?.disposal_gains_inside ?? "0", riskFree].map(exact);
  const spread = () => {
    if (!debt || debt.n === ZERO || !income || !gain) return undefined;
    const used = minus(income, gain);
    const floor = spreads.rows.find((row) => row.rating === spreads.floor_rating)!;
    if (!interest || interest.n <= ZERO) return floor;
    if (used.n <= ZERO) {
      if (!rate) return undefined;
      // paid: interest / ((opening + debt) / 2) * 100, above the risk-free rate plus the floor's spread; written without a division
      const both = opening && plus(opening, debt);
      return both && both.n > ZERO && minus(times(interest, exact("200")!), times(plus(rate, exact(floor.spread)!), both)).n > ZERO ? undefined : floor;
    }
    // the cover reaches a bound when the income reaches the bound times the interest
    return spreads.rows.find(({ above }) => above === null || minus(used, times(exact(above)!, interest)).n >= ZERO);
  };
  const row = spread();
  return {
    equity_premium: premium.value, equity_premium_day: premium.day,
    beta_unlevered: beta?.beta ?? null, beta_group: beta?.group ?? null, beta_of: beta ? betas.data_as_of : null,
    debt_spread: row?.spread ?? null, debt_rating: row?.rating ?? null, debt_spread_of: row ? spreads.data_as_of : null,
  };
}

/** A decimal exactly as its text says: n times ten to the power e. Only to compare: a bound of a table must not turn on a rounding. */
type Exact = { n: bigint; e: number };
const ZERO = BigInt(0);

/** One print of every stored amount of a document, by its value, its name and its period (the end of a fiscal year, the day of a count): the
 *  order of the keys, 640 written as 640.00, an empty field, a note, a check and a playbook leave it as it is. null: no amount is stored.
 *  A change of how it is made would make every saved case say that a figure is different. */
export function printOf(document: Record<string, unknown>): string | null {
  const lines: string[] = [];
  const walk = (raw: unknown, name: string) => {
    if (Array.isArray(raw)) for (const one of raw) walk(one, `${name} ${one?.end ?? one?.day ?? ""}`);
    else if (typeof raw === "object" && raw !== null) for (const [field, value] of Object.entries(raw)) walk(value, `${name}.${field}`);
    else {
      const found = name === ".ticker" ? null : exact(raw); // a ticker may be a number too
      if (found) lines.push(`${name}=${plainly(found)}`);
    }
  };
  walk(document, "");
  return lines.length ? createHash("sha256").update(lines.sort().join("\n")).digest("hex") : null;
}
/** One way of writing for one value: no nought at the end. */
function plainly({ n, e }: Exact): string {
  if (n === ZERO) return "0";
  const digits = String(n);
  const short = digits.replace(/0+$/, "");
  return `${short}E${e + digits.length - short.length}`;
}
function exact(raw: unknown): Exact | null {
  const [, whole, part = "", power = "0"] = (typeof raw === "string" && /^(-?\d{1,80})(?:\.(\d{1,80}))?(?:E([+-]?\d{1,3}))?$/.exec(raw)) || [];
  return whole === undefined ? null : { n: BigInt(whole + part), e: Number(power) - part.length };
}
const plus = (a: Exact, b: Exact): Exact => minus(a, { ...b, n: -b.n });
const times = (a: Exact, b: Exact): Exact => ({ n: a.n * b.n, e: a.e + b.e });
function minus(a: Exact, b: Exact): Exact {
  const e = Math.min(a.e, b.e);
  const at = (one: Exact) => one.n * BigInt(10) ** BigInt(one.e - e);
  return { n: at(a) - at(b), e };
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

type YearRow = { measure_id: string; fiscal_year: number | null; period_end: string | null; value: string | number | null; segment: string | null };
/** The company's own past for its multiples of five fiscal year ends: stage 1's yearly measures of the five newest years, for each year
 *  end the stored closes of the week up to it (one close a year is all the rule needs, so no year of daily closes is read), every split
 *  from a little before the oldest of them, and its own quarters. null: its ticker is no text a filter may hold. */
async function ownYears(supabase: SupabaseClient, company: string, ticker: string, day: string): Promise<HandedOwn | null> {
  if (!TICKER.test(ticker)) return null;
  const db = schema(supabase);
  const [yearly, quarters] = await Promise.all([
    every<YearRow>(db, "measures_current", "measure_id, fiscal_year, period_end, value::text, segment", ["id"], (query) => query.eq("company_id", company).eq("basis", "fiscal year").in("measure_id", YEARLY)),
    every<QuarterRow>(db, "quarters_current", "company_id, kind, item_id, basis, quarter_start, quarter_end, value::text, close_day, close_price::text", ["quarter_end", "kind", "item_id"],
      (query) => query.eq("company_id", company).eq("kind", "line").eq("basis", "quarter").in("item_id", LINES).gte("quarter_end", daysFrom(day, -QUARTERS_DAYS))),
  ]);
  const whole = yearly.filter((row): row is YearRow & { fiscal_year: number; period_end: string } => row.segment === null && row.fiscal_year !== null && row.period_end !== null);
  const newest = [...new Set(whole.map((row) => row.fiscal_year))].sort((a, b) => b - a).slice(0, YEARS);
  const years = whole.filter((row) => newest.includes(row.fiscal_year)).map((row) => ({ measure: row.measure_id, fiscal_year: row.fiscal_year, period_end: row.period_end, value: row.value === null ? null : String(row.value) }));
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
type QuarterRow = { company_id: string; kind: string; item_id: string; basis: string; quarter_start: string; quarter_end: string; value: string | number | null; close_day: string | null; close_price: string | number | null };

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
});

/** His confirmed peers with their stored quarters, and the company's own. `day`: the day of the company's price, or null without one. */
async function confirmedPeers(supabase: SupabaseClient, company: string, day: string | null): Promise<HandedPeers | null> {
  const db = schema(supabase);
  const his = await hisPeers(db, company);
  if (!his) return null;
  if (!his.confirmed || !his.peers.length) return { confirmed: his.confirmed, own: [], peers: [] };
  const onSite = his.peers.flatMap(({ site }) => (site ? [site] : []));
  const since = daysFrom(day ?? iso(Date.now()), -QUARTERS_DAYS);
  const rows = await every<QuarterRow>(db, "quarters_current", "company_id, kind, item_id, basis, quarter_start, quarter_end, value::text, close_day, close_price::text", ["company_id", "quarter_end", "kind", "item_id"],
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
