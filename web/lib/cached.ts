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
// index.js, "items over 2MB can not be cached", read 2026-12-16; Vercel's own limit per item: not verified). A refused
// entry is simply read again on every request — long series are not split into chunks yet (docs/domain/vercel-hobby.md).
import type { SupabaseClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { loadDigests, type Digest } from "./load-digest";
import { loadFeed, loadLastSuccess, type LoadedFeed, type SourceInfo } from "./load-feed";
import { loadMany, type Loaded, type SeriesData } from "./load-many";
import { loadSeries, type LoadedSeries } from "./load-series";
import { roleAnswer } from "./role";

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

/** What actually talks to Next.js's data cache — one place, so a later Next.js needs one change (ADR-0104). Every
 *  key, shared and owner-only, passes here and gets its time slot; the tags are unchanged. */
async function throughCache<T>(roleKey: string[], entry: Entry<T>, read: () => Promise<T>): Promise<T> {
  const age = maxAgeSeconds(entry.age);
  const key = [...roleKey, timeSlot(age)];
  const cached = unstable_cache(
    async () => {
      const value = await read();
      if (entry.keep && !entry.keep(value)) throw new NotKept(value);
      return value;
    },
    key,
    { tags: [...entry.tags], revalidate: age },
  );
  try {
    return await cached();
  } catch (error) {
    if (error instanceof NotKept) return error.value as T;
    throw error;
  }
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
export async function cachedMany(supabase: SupabaseClient, windows: { ids: string[]; since: string }[]): Promise<Loaded> {
  const stored = await sharedByRole<StoredMany>(
    supabase,
    { what: "many", params: windows, tags: ["series"], age: "prices", keep: (v) => v.kind === "readable" },
    async () => {
      const loaded = await loadMany(supabase, windows);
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
