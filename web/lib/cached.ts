// The cross-request data cache of ADR-0104 (SPEC-0016 REQ-1603 … REQ-1605): the one module that keeps data between
// requests, in Next.js's data cache (`unstable_cache`), so an entry survives a cold start and a deploy.
//
// The rules this file carries (ADR-0104 Decision 2 and 3) — row-level security used to carry them alone:
//   - the read on a miss runs through the request's own cookie-bound client, as the logged-in user. The client is
//     captured by the read function, never an argument: no token or cookie value is part of a key or a stored value;
//   - every key holds the schema version and the role the database reported in THIS request (`core.app_role()`, never
//     cached, never from the browser). An owner's entry is found only by an owner, a viewer's only by a viewer;
//   - every key also ends with its time slot (the clock divided by the entry's age), so an entry older than its age
//     is never returned — not even once, as Next.js's own expiry would do;
//   - an account without a role is never served from the cache and never fills it;
//   - portfolio data goes only through `ownerOnly()`, which refuses any role but `owner` before looking anything up,
//     and whose keys also hold the user id.
//
// Entry size: Next.js refuses a data-cache entry over 2 MB (web/node_modules/next/dist/server/lib/incremental-cache/
// index.js, "items over 2MB can not be cached", read 2026-12-16; Vercel's own limit per item: not verified). An answer
// whose text is longer than `SPLIT_OVER` is therefore stored in parts (`throughCache` below): a small head entry that
// says how many, and the text cut into pieces of `PART_CHARS` under sub-keys of the same key, each with the entry's
// own tags — so one invalidation drops the head and every part (D-085 part two, 2026-12-21).
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { loadDigests, type Digest } from "./load-digest";
import { loadFeed, loadLastSuccess, type LoadedFeed, type SourceInfo, loadNewsItem, loadNewsSince, loadPictureStories, type Headline } from "./load-feed";
import { fetchCompany, type YahooCompany } from "./company/fetch";
import { loadMany, loadManyInOneAnswer, type Loaded, type SeriesData } from "./load-many";
import {
  gate, loadAnalyticsInputs, loadInstruments, loadPortfolios, loadUsdRates, loadWatchlist,
  type AnalyticsInputs, type Instrument, type Portfolio, type PortfoliosData, type WatchlistData,
} from "./load-portfolio";
import { loadSeries, type LoadedSeries } from "./load-series";
import type { CountryCode } from "./economy/countries";
import { loadCountryNews, newsFrom } from "./load-country-news";
import type { FeedItem } from "./load-feed";
import type { Point } from "./observations";
import { roleAnswer } from "./role";
import { BENCHMARK_ETFS, type AssetClass } from "./wm/classes";
import type { IpsLimits } from "./wm/ips";
import { loadCpi, loadIps, loadWatchedSymbols } from "./wm/load-batch2";

/** THE OFF-SWITCH. `false`: nothing is kept between requests — every read goes straight to the database, exactly as
 *  before this module existed (the helpers below just call the read they were given). */
export const CACHE_ON = true;

/** Bumped by hand when a stored shape changes: entries outlive a deploy. */
export const KEY_VERSION = "v1";

/** The only tag names there are; `POST /api/revalidate` accepts no other (ADR-0104 Decision 4).
 *  `series`: observations and the registry (prices, rates, macro) · `kind:news` / `kind:radar`: feed items ·
 *  `runs`: when each source last ran ("Updated … Tbilisi") · `digest` · `portfolio` and `company`: the owner's. */
export const TAGS = ["series", "kind:news", "kind:radar", "runs", "digest", "portfolio", "company"] as const;
export type Tag = (typeof TAGS)[number];
export const isTag = (value: unknown): value is Tag => typeof value === "string" && (TAGS as readonly string[]).includes(value);

export type AgeKind = "feeds" | "prices" | "digest" | "portfolio" | "company";
const MINUTES_15 = 15 * 60;

/** An entry's maximum age in seconds — the fallback when nobody calls the revalidate endpoint; it is enforced by the
 *  time slot in every key (`timeSlot` below), not by Next.js's `revalidate` alone. Until the endpoint's
 *  secret exists nothing but age refreshes an entry, so everything is capped at 15 minutes (owner, 2026-12-15); with
 *  `REVALIDATE_TOKEN` set, ADR-0104's ages apply: 2 h feeds, 24 h prices, macro, the digest and portfolio records.
 *  The company page's outside answers stay 15 minutes either way. */
export function maxAgeSeconds(kind: AgeKind, tokenSet: boolean = Boolean(process.env.REVALIDATE_TOKEN)): number {
  if (kind === "company" || !tokenSet) return MINUTES_15;
  return kind === "feeds" ? 2 * 60 * 60 : 24 * 60 * 60;
}

export type CacheRole = "owner" | "viewer";
const isRole = (value: unknown): value is CacheRole => value === "owner" || value === "viewer";

/** Parameters in one spelling whatever order an object's fields were written in. */
export function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    const fields = Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${fields.map(([k, v]) => `${JSON.stringify(k)}:${stable(v)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

// The browser checks build once and run many times over one `.next/cache`: each run gets its own entries.
const version = () => (process.env.E2E_CACHE_RUN ? `${KEY_VERSION}-${process.env.E2E_CACHE_RUN}` : KEY_VERSION);

/** `version · role · what · parameters` — refuses anything that is not a role the database reports. */
export function sharedKey(role: unknown, what: string, params: unknown): string[] {
  if (!isRole(role)) throw new Error("cache: a shared key needs the role owner or viewer");
  return [version(), role, what, stable(params)];
}

/** `version · owner · user id · what · parameters` — refuses every role but owner, and an owner without an id. */
export function ownerKey(role: unknown, userId: unknown, what: string, params: unknown): string[] {
  if (role !== "owner") throw new Error("cache: owner-only data was asked for by an account that is not the owner");
  if (typeof userId !== "string" || !userId) throw new Error("cache: an owner-only key needs the user id");
  return [version(), "owner", userId, what, stable(params)];
}

export type Entry<T> = {
  what: string;
  params: unknown;
  tags: readonly Tag[];
  age: AgeKind;
  /** `false` for an answer that must not be kept (an empty stand-in for a failed read, a no-role answer). */
  keep?: (value: T) => boolean;
};

class NotKept<T> extends Error {
  constructor(readonly value: T) {
    super("cache: this answer is not kept");
  }
}

/** The time slot an entry belongs to: the clock divided by the entry's age. It is part of every key (below), which is
 *  what makes the age a real maximum. Next.js's own `revalidate` is not one: `unstable_cache` hands an expired entry
 *  out once more and refreshes it in the background (web/node_modules/next/dist/server/web/spec-extension/
 *  unstable-cache.js, the `isStale` branch, read 2026-12-16) — the first visit of the morning would show yesterday's
 *  digest and prices. With the slot in the key, an entry written in an earlier slot is simply not found. An entry
 *  therefore lives until its slot ends: at most its age, often less. */
export function timeSlot(ageSeconds: number, nowMs: number = Date.now()): string {
  return `t${Math.floor(nowMs / 1000 / ageSeconds)}`;
}

/** An answer whose JSON text, written as a string once more (which is how Next.js measures an entry), is longer than
 *  this is stored in parts. Well under Next.js's 2 MB, to leave room for the entry's own wrapping. */
export const SPLIT_OVER = 1_500_000;
/** Characters of the answer's JSON text per part. A part is a string holding JSON, so Next.js escapes its quotes
 *  twice — at worst four characters for one: 250 000 stays under 2 MB even then. */
export const PART_CHARS = 250_000;

type Head = { "cache:parts": number; id: string };
const isHead = (value: unknown): value is Head =>
  typeof value === "object" && value !== null && typeof (value as Head)["cache:parts"] === "number" && typeof (value as Head).id === "string";
/** Which version of a long answer a head and its parts belong to: a digest of the whole text (not a secret). */
const fingerprint = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 32);

class PartsChanged extends Error {}

/** What actually talks to Next.js's data cache — one place, so a later Next.js needs one change (ADR-0104). Every
 *  key, shared and owner-only, passes here and gets its time slot; the tags are unchanged.
 *  A long answer (see `SPLIT_OVER`) is kept as a head — `{ "cache:parts": n, id }` under the key itself — and n
 *  parts under `key · part · id · i · n`, all with the entry's tags and age. Reading it back joins the parts; a part that
 *  is not there (written a moment later, or dropped by the store) is filled from one fresh read when that read's text
 *  has the head's fingerprint, and otherwise the fresh read itself is the answer — never a mix of two versions. */
async function throughCache<T>(roleKey: string[], entry: Entry<T>, read: () => Promise<T>): Promise<T> {
  const age = maxAgeSeconds(entry.age);
  const key = [...roleKey, timeSlot(age)];
  const options = { tags: [...entry.tags], revalidate: age };
  let fresh: Promise<{ value: T; text: string }> | undefined;
  const readFresh = () => (fresh ??= read().then((value) => ({ value, text: JSON.stringify(value) ?? "null" })));
  const cached = unstable_cache(
    async (): Promise<T | Head> => {
      const { value, text } = await readFresh();
      if (entry.keep && !entry.keep(value)) throw new NotKept(value);
      if (JSON.stringify(text).length <= SPLIT_OVER) return value;
      return { "cache:parts": Math.ceil(text.length / PART_CHARS), id: fingerprint(text) };
    },
    key,
    options,
  );
  let head: T | Head;
  try {
    head = await cached();
  } catch (error) {
    if (error instanceof NotKept) return error.value as T;
    throw error;
  }
  if (!isHead(head)) return head;
  const { "cache:parts": count, id } = head;
  // the parts' keys hold the fingerprint of the whole text: a head is only ever joined with the parts of its own
  // version. A request that read the earlier version and stores its parts a moment after an invalidation (they are
  // written behind the answer) writes under the earlier fingerprint and cannot land among the new ones.
  const part = (i: number) =>
    unstable_cache(
      async () => {
        const { text } = await readFresh();
        if (fingerprint(text) !== id) throw new PartsChanged();
        return text.slice(i * PART_CHARS, (i + 1) * PART_CHARS);
      },
      [...key, "part", id, String(i), String(count)],
      options,
    )();
  try {
    const parts = await Promise.all(Array.from({ length: count }, (_, i) => part(i)));
    if (fresh) return (await fresh).value; // this request read it itself: that is the answer
    const text = parts.join("");
    if (fingerprint(text) === id) return JSON.parse(text) as T;
  } catch (error) {
    if (!(error instanceof PartsChanged) && !(error instanceof SyntaxError)) throw error;
  }
  return (await readFresh()).value;
}

async function roleNow(supabase: SupabaseClient): Promise<unknown> {
  const answer = await roleAnswer(supabase);
  return answer.error ? null : answer.data;
}

/** Data every reader of one role may share (market data, feeds, digests, the registry). `read` must use the request's
 *  own client, so a miss is answered by row-level security; its answer must survive JSON (no Map, no Date). */
export async function sharedByRole<T>(supabase: SupabaseClient, entry: Entry<T>, read: () => Promise<T>): Promise<T> {
  if (!CACHE_ON) return read();
  const role = await roleNow(supabase);
  if (!isRole(role)) return read(); // no role (or the role could not be read): straight to the database, nothing kept
  return throughCache(sharedKey(role, entry.what, entry.params), entry, read);
}

/** The `sub` of the access token the database has just accepted for the role read — no extra call to Supabase. */
async function userIdNow(supabase: SupabaseClient): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  const payload = data.session?.access_token.split(".")[1];
  if (!payload) return null;
  try {
    const sub: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")).sub;
    return typeof sub === "string" && sub ? sub : null;
  } catch {
    return null;
  }
}

/** Portfolio records and anything computed from them. Refuses every role but `owner` before anything is looked up
 *  or read — also with the cache switched off, so a portfolio read cannot reach a viewer through this door at all. */
export async function ownerOnly<T>(supabase: SupabaseClient, entry: Entry<T>, read: () => Promise<T>): Promise<T> {
  const role = await roleNow(supabase);
  if (role !== "owner") throw new Error("cache: owner-only data was asked for by an account that is not the owner");
  if (!CACHE_ON) return read();
  return throughCache(ownerKey(role, await userIdNow(supabase), entry.what, entry.params), entry, read);
}

// ---- the Markets pages' loaders, kept between requests ------------------------------------------------------------
// Each stores a JSON-safe copy (a Map becomes a list) and gives back exactly what the loader itself returns.

type StoredMany = { kind: "no-role" } | { kind: "readable"; role: CacheRole; series: SeriesData[] };

/** `loadMany` (lib/load-many.ts): the registry rows and observations of several series. `since` is a calendar day. */
export function cachedMany(supabase: SupabaseClient, windows: { ids: string[]; since: string }[]): Promise<Loaded> {
  return keptMany(supabase, "many", windows, loadMany);
}

/** `loadManyInOneAnswer` (lib/load-many.ts): the same, one database answer per window. */
export function cachedManyInOneAnswer(supabase: SupabaseClient, windows: { ids: string[]; since: string }[]): Promise<Loaded> {
  return keptMany(supabase, "many-in-one", windows, loadManyInOneAnswer);
}

async function keptMany(supabase: SupabaseClient, what: string, windows: { ids: string[]; since: string }[], read: typeof loadMany): Promise<Loaded> {
  const stored = await sharedByRole<StoredMany>(
    supabase,
    { what, params: windows, tags: ["series"], age: "prices", keep: (v) => v.kind === "readable" },
    async () => {
      const loaded = await read(supabase, windows);
      return loaded.kind === "readable" ? { kind: "readable", role: loaded.role, series: [...loaded.series.values()] } : loaded;
    },
  );
  return stored.kind === "readable" ? { kind: "readable", role: stored.role, series: new Map(stored.series.map((s) => [s.row.id, s])) } : stored;
}

type StoredFeed = { kind: "no-role" } | (Omit<Extract<LoadedFeed, { kind: "readable" }>, "sources"> & { sources: SourceInfo[] });

/** `loadFeed` (lib/load-feed.ts): News or Radar items with their sources' names and last runs. */
export async function cachedFeed(supabase: SupabaseClient, kind: "news" | "radar", sourceIds: readonly string[], limit: number, region?: string): Promise<LoadedFeed> {
  const stored = await sharedByRole<StoredFeed>(
    supabase,
    { what: "feed", params: { kind, sourceIds: [...sourceIds], limit, region: region ?? null }, tags: [`kind:${kind}`, "runs"], age: "feeds", keep: (v) => v.kind === "readable" },
    async () => {
      const loaded = await loadFeed(supabase, kind, sourceIds, limit, region);
      return loaded.kind === "readable" ? { ...loaded, sources: [...loaded.sources.values()] } : loaded;
    },
  );
  return stored.kind === "readable" ? { ...stored, sources: new Map(stored.sources.map((s) => [s.id, s])) } : stored;
}

/** `loadNewsSince` (lib/load-feed.ts): the headlines of the last days, for the movers of the page Today. */
export function cachedNewsSince(supabase: SupabaseClient, since: string): Promise<Headline[]> {
  return sharedByRole(supabase, { what: "news-since", params: { since }, tags: ["kind:news"], age: "feeds" }, () => loadNewsSince(supabase, since));
}

/** `loadNewsItem` (lib/load-feed.ts): the item a digest cites; one that is not stored (null) is asked again. */
export function cachedNewsItem(supabase: SupabaseClient, link: string): Promise<Headline | null> {
  return sharedByRole(supabase, { what: "news-item", params: { link }, tags: ["kind:news"], age: "feeds", keep: (v) => v !== null }, () => loadNewsItem(supabase, link));
}

/** `loadPictureStories` (lib/load-feed.ts): how many stories of a publisher carry one picture. */
export function cachedPictureStories(supabase: SupabaseClient, publisher: string, imageUrl: string): Promise<number> {
  return sharedByRole(supabase, { what: "picture-stories", params: { publisher, imageUrl }, tags: ["kind:news"], age: "feeds" }, () => loadPictureStories(supabase, publisher, imageUrl));
}

/** `loadSeries` (lib/load-series.ts): one series' registry row, whole history and its source's last run. Only a
 *  readable answer with data is kept — "not found" and an empty history are asked again, so a ticker added a moment
 *  ago, and its first prices, are there at once. */
export function cachedSeries(supabase: SupabaseClient, seriesId: string): Promise<LoadedSeries> {
  return sharedByRole(
    supabase,
    { what: "series", params: { seriesId }, tags: ["series", "runs"], age: "prices", keep: (v) => v.kind === "readable" && v.points.length > 0 },
    () => loadSeries(supabase, seriesId),
  );
}

/** `loadDigests` (lib/load-digest.ts): the good digests, newest first — a viewer's answer is the empty list. */
export function cachedDigests(supabase: SupabaseClient, limit: number): Promise<Digest[]> {
  return sharedByRole(supabase, { what: "digests", params: { limit }, tags: ["digest"], age: "digest" }, () => loadDigests(supabase, limit));
}

/** `loadLastSuccess` (lib/load-feed.ts): when any of these sources last ran well; a failed read (null) is not kept. */
export function cachedLastSuccess(supabase: SupabaseClient, sourceIds: readonly string[]): Promise<string | null> {
  return sharedByRole(
    supabase,
    { what: "last-success", params: { sourceIds: [...sourceIds] }, tags: ["runs"], age: "feeds", keep: (v) => v !== null },
    () => loadLastSuccess(supabase, sourceIds),
  );
}

/** `loadCountryNews` (lib/load-country-news.ts): one country's headlines of the last 30 days. The country is part of the
 *  key: the five countries share one region, and `cachedFeed`'s key could not tell them apart. The key holds the day the
 *  window starts, not the moment; the page leaves out what is older (app/economy/CountryView.tsx). */
export function cachedCountryNews(supabase: SupabaseClient, country: CountryCode, now: Date, limit: number): Promise<FeedItem[]> {
  const since = newsFrom(now).toISOString().slice(0, 10);
  return sharedByRole(supabase, { what: "country-news", params: { country, since, limit }, tags: ["kind:news"], age: "feeds" }, () => loadCountryNews(supabase, country, since, limit));
}

// ---- the Portfolio section, the Today block and the company page (D-085 part two, 2026-12-21) ----------------------
// The owner's records, and what is read together with them, go through `ownerOnly()`: the key holds the user id, and
// any account but the owner is answered by the loader's own gate before anything is looked up. They carry the tag
// `portfolio` — every server action that changes a record marks it stale at once (app/portfolio/actions.ts) — and
// `series` where closes are part of the answer, so an ingest run refreshes them too. Market data read on its own
// (exchange rates, CPI, extra tickers, the registry) is shared by role, under `series`, as the Markets pages do.

/** A ticker without a stored close is still "loading prices…": such an answer is asked again, never kept. */
const allPriced = (instruments: Iterable<Pick<Instrument, "points">>) => [...instruments].every((i) => i.points.length > 0);

type OkPortfolios = Extract<PortfoliosData, { kind: "ok" }>;
type StoredPortfolios = Exclude<PortfoliosData, OkPortfolios> | (Omit<OkPortfolios, "instruments"> & { instruments: Instrument[] });

/** `loadPortfolios` (lib/load-portfolio.ts): the list, the chosen portfolio's lots and sales, their instruments with
 *  closes and the price basis. `choose` is the Today page's choice (the flagged portfolio, lib/today.ts) — the only
 *  one there is, so the key just says "today". */
export async function cachedPortfolios(
  supabase: SupabaseClient,
  wanted: string | null,
  since: string,
  { autoSelect = true, choose }: { autoSelect?: boolean; choose?: (portfolios: Portfolio[]) => Portfolio | null } = {},
): Promise<PortfoliosData> {
  const g = await gate(supabase);
  if (g) return g; // a viewer or an account without a role: the gate's answer, nothing read, nothing looked up
  const stored = await ownerOnly<StoredPortfolios>(
    supabase,
    {
      what: "portfolios",
      params: choose ? { since, choose: "today" } : { wanted, since, autoSelect },
      tags: ["portfolio", "series"],
      age: "portfolio",
      keep: (v) => v.kind === "ok" && allPriced(v.instruments),
    },
    async () => {
      const data = await loadPortfolios(supabase, wanted, since, { autoSelect, choose });
      return data.kind === "ok" ? { ...data, instruments: [...data.instruments.values()] } : data;
    },
  );
  return stored.kind === "ok" ? { ...stored, instruments: new Map(stored.instruments.map((i) => [i.symbol, i])) } : stored;
}

/** `loadWatchlist` (lib/load-portfolio.ts): the owner's lists, the chosen one and its rows. */
export async function cachedWatchlist(supabase: SupabaseClient, since: string, wanted: string | null = null): Promise<WatchlistData> {
  const g = await gate(supabase);
  if (g) return g;
  return ownerOnly<WatchlistData>(
    supabase,
    { what: "watchlist", params: { since, wanted }, tags: ["portfolio", "series"], age: "portfolio", keep: (v) => v.kind === "ok" && allPriced(v.rows) },
    () => loadWatchlist(supabase, since, wanted),
  );
}

/** `loadUsdRates` (lib/load-portfolio.ts): official exchange rates — market data, shared by role. */
export async function cachedUsdRates(supabase: SupabaseClient, instruments: Iterable<{ currency: string }>, since: string): Promise<Map<string, Point[]>> {
  const currencies = [...new Set([...instruments].map((i) => i.currency))].filter((c) => c !== "USD").sort();
  if (!currencies.length) return new Map();
  const stored = await sharedByRole<[string, Point[]][]>(
    supabase,
    { what: "usd-rates", params: { currencies, since }, tags: ["series"], age: "prices" },
    async () => [...(await loadUsdRates(supabase, currencies.map((currency) => ({ currency })), since)).entries()],
  );
  return new Map(stored);
}

type StoredInputs = { overrides: [string, string][]; targets: [string, number][]; benchmarks: [string, Point[]][]; riskFree: Point[] };

/** `loadAnalyticsInputs` (lib/load-portfolio.ts): the owner's asset classes and targets with the benchmark closes.
 *  The key names which benchmark ETFs came from the holdings (`known`), not their closes: those are the portfolio
 *  entry's own, kept under the same two tags. */
export async function cachedAnalyticsInputs(supabase: SupabaseClient, portfolioId: string | null, since: string, known: Map<string, Point[]> = new Map()): Promise<AnalyticsInputs> {
  const stored = await ownerOnly<StoredInputs>(
    supabase,
    { what: "analytics-inputs", params: { portfolioId, since, known: BENCHMARK_ETFS.filter((s) => known.has(s)) }, tags: ["portfolio", "series"], age: "portfolio" },
    async () => {
      const inputs = await loadAnalyticsInputs(supabase, portfolioId, since, known);
      return { overrides: [...inputs.overrides], targets: [...inputs.targets], benchmarks: [...inputs.benchmarks], riskFree: inputs.riskFree };
    },
  );
  return { overrides: new Map(stored.overrides), targets: new Map(stored.targets), benchmarks: new Map(stored.benchmarks), riskFree: stored.riskFree };
}

type StoredIps = Omit<IpsLimits, "ranges"> & { ranges: [AssetClass, { min: number; max: number }][] };

/** `loadIps` (lib/wm/load-batch2.ts): the portfolio's IPS limits. */
export async function cachedIps(supabase: SupabaseClient, portfolioId: string): Promise<IpsLimits> {
  const stored = await ownerOnly<StoredIps>(supabase, { what: "ips", params: { portfolioId }, tags: ["portfolio"], age: "portfolio" }, async () => {
    const ips = await loadIps(supabase, portfolioId);
    return { ...ips, ranges: [...ips.ranges] };
  });
  return { ...stored, ranges: new Map(stored.ranges) };
}

/** `loadWatchedSymbols` (lib/wm/load-batch2.ts): every ticker on the owner's lists. The loader answers a failed read
 *  with the empty list, so an empty one is never kept: it is asked again, one small read per request. */
export function cachedWatchedSymbols(supabase: SupabaseClient): Promise<string[]> {
  return ownerOnly(supabase, { what: "watched-symbols", params: null, tags: ["portfolio"], age: "portfolio", keep: (v) => v.length > 0 }, () => loadWatchedSymbols(supabase));
}

/** `loadCpi` (lib/wm/load-batch2.ts): monthly US CPI — market data, shared by role. */
export function cachedCpi(supabase: SupabaseClient, since: string): Promise<Point[]> {
  return sharedByRole(supabase, { what: "cpi", params: { since }, tags: ["series"], age: "prices", keep: (v) => v.length > 0 }, () => loadCpi(supabase, since));
}

/** `loadInstruments` (lib/load-portfolio.ts) for tickers that are not the portfolio's own (a what-if mix): market
 *  data, shared by role — a viewer's entry would hold only what row-level security gave a viewer. */
export async function cachedInstruments(supabase: SupabaseClient, symbols: string[], since: string): Promise<Map<string, Instrument>> {
  if (!symbols.length) return new Map();
  const stored = await sharedByRole<Instrument[]>(
    supabase,
    { what: "instruments", params: { symbols: [...symbols].sort(), since }, tags: ["series"], age: "prices", keep: allPriced },
    async () => [...(await loadInstruments(supabase, symbols, since)).values()],
  );
  return new Map(stored.map((i) => [i.symbol, i]));
}

/** The company page's outside answers (Yahoo, Finnhub): `owner · user id · company · symbol`, 15 minutes (ADR-0104
 *  Decision 3, SPEC-0016 REQ-1605). Only the owner reaches it; an answer of nothing (an unknown ticker, Yahoo down)
 *  is not kept. The clock is not part of the key: the answer is at most 15 minutes old. */
export function cachedCompany(supabase: SupabaseClient, symbol: string): Promise<YahooCompany | null> {
  return ownerOnly(supabase, { what: "company", params: { symbol }, tags: ["company"], age: "company", keep: (v) => v !== null }, () => fetchCompany(symbol));
}

/** One of the company page's reads of the owner's own records (which lists and portfolios hold the ticker). */
export function cachedOwnerRead<T>(supabase: SupabaseClient, what: string, params: unknown, read: () => Promise<T>, keep?: (value: T) => boolean): Promise<T> {
  return ownerOnly(supabase, { what, params, tags: ["portfolio"], age: "portfolio", keep }, read);
}

/** One of the company page's reads of the registry or the quotes for a ticker — market data, shared by role. */
export function cachedMarketRead<T>(supabase: SupabaseClient, what: string, params: unknown, read: () => Promise<T>, keep?: (value: T) => boolean): Promise<T> {
  return sharedByRole(supabase, { what, params, tags: ["series"], age: "prices", keep }, read);
}
