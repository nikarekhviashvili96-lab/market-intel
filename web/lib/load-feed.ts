// News and Radar items for the logged-in user through row-level security (SPEC-0004 REQ-406, REQ-407): newest first,
// each with its title, link, source, category and date; plus each source's name and last run, for the notes under
// the list. A viewer gets no rows for a non-shareable source (every source here is owner-only today, D-026).
import type { SupabaseClient } from "@supabase/supabase-js";
import { readAllRows } from "./paged";
import { lastSuccessAnswer, roleAnswer as askRole, sourcesAnswer as askSources } from "./role";
import type { AppRole } from "./series-data";
import { LOGO_FROM } from "./story-picture";

export type FeedItem = {
  link: string;
  title: string;
  publisher: string;
  category: string;
  published_at: string;
  source_id: string;
  /** Finnhub's picture (News only; null for older rows and for the Radar). */
  image_url: string | null;
};
/** `lastSuccess` (SPEC-0013 REQ-1323): when the source's last successful run ended — "Updated … Tbilisi". */
export type SourceInfo = {
  id: string;
  name: string;
  lastRun: { result: string; ended_at: string } | null;
  lastSuccess: string | null;
};
export type LoadedFeed =
  | { kind: "no-role" }
  | { kind: "readable"; role: Exclude<AppRole, null>; items: FeedItem[]; sources: Map<string, SourceInfo> };

// The Radar's institutions live in lib/radar-institutions.ts (SPEC-0013).
export const NEWS_SOURCES = ["finnhub"] as const;

function fail(what: string, error: { message: string } | null): never {
  throw new Error(`could not read ${what}: ${error?.message ?? "no data"}`);
}

/** `region` (SPEC-0012): News of one region only ("global", "georgia"); the Radar leaves it out. */
export async function loadFeed(
  supabase: SupabaseClient,
  kind: "news" | "radar",
  sourceIds: readonly string[],
  limit: number,
  region?: string,
): Promise<LoadedFeed> {
  const core = supabase.schema("core");
  let items = supabase
    .schema("markets")
    .from("feed_items")
    .select("link, title, publisher, category, published_at, source_id, image_url")
    .eq("kind", kind)
    .in("source_id", [...sourceIds]);
  if (region) items = items.eq("region", region);
  // the role is asked beside the reads, not before them (SPEC-0016 REQ-1606; as lib/load-many.ts does): row-level
  // security already returns nothing to an account without a role, and the answers are thrown away then
  const [roleAnswer, itemsAnswer, sourcesAnswer, statusAnswer, successAnswer] = await Promise.all([
    askRole(supabase),
    items.order("published_at", { ascending: false }).order("link").limit(limit),
    askSources(supabase), // every source, once per request; this feed's own are picked below
    core.from("run_status").select("source_id, result, ended_at").in("source_id", [...sourceIds]),
    // before its migration reaches the database there is no view: no "Updated" time, nothing worse
    lastSuccessAnswer(supabase),
  ]);
  if (roleAnswer.error) fail("the role", roleAnswer.error);
  const role = roleAnswer.data as AppRole;
  if (role !== "owner" && role !== "viewer") return { kind: "no-role" };
  if (itemsAnswer.error) fail(`the ${kind} items`, itemsAnswer.error);
  if (sourcesAnswer.error) fail("the sources", sourcesAnswer.error);
  if (statusAnswer.error) fail("the run status", statusAnswer.error);

  const runs = new Map(
    (statusAnswer.data as { source_id: string; result: string; ended_at: string }[]).map((r) => [r.source_id, r]),
  );
  const ok = new Map(
    ((successAnswer.error ? [] : successAnswer.data) as { source_id: string; ended_at: string }[]).map((r) => [r.source_id, r.ended_at]),
  );
  const sources = new Map<string, SourceInfo>();
  const wanted = new Set<string>(sourceIds);
  for (const s of (sourcesAnswer.data as { id: string; name: string }[]).filter((x) => wanted.has(x.id))) {
    const run = runs.get(s.id);
    sources.set(s.id, {
      id: s.id,
      name: s.name,
      lastRun: run ? { result: run.result, ended_at: run.ended_at } : null,
      lastSuccess: ok.get(s.id) ?? null,
    });
  }
  return { kind: "readable", role, items: itemsAnswer.data as FeedItem[], sources };
}

/** A stored News headline as the page Today uses it (SPEC-0023): under a mover, and beside the main story. */
export type Headline = Pick<FeedItem, "link" | "title" | "publisher" | "published_at" | "image_url">;
const HEADLINE = "link, title, publisher, published_at, image_url";

/** Every stored News headline since `since` (a calendar day), newest first, but the Emerging Markets country news (region
 *  "em", PLAN-0013): it is read on the country pages, not under a mover of the page Today (D-171). */
export function loadNewsSince(supabase: SupabaseClient, since: string): Promise<Headline[]> {
  return readAllRows<Headline>(
    (from, to, counted) =>
      supabase
        .schema("markets")
        .from("feed_items")
        .select(HEADLINE, counted ? { count: "exact" } : undefined)
        .eq("kind", "news")
        .neq("region", "em")
        .gte("published_at", since)
        .order("published_at", { ascending: false })
        .order("link")
        .range(from, to),
    "the headlines",
  );
}

/** The stored News item with this address (the one a digest cites), or null. */
export async function loadNewsItem(supabase: SupabaseClient, link: string): Promise<Headline | null> {
  const answer = await supabase.schema("markets").from("feed_items").select(HEADLINE).eq("kind", "news").eq("link", link).limit(1);
  if (answer.error) fail("the cited headline", answer.error);
  return (answer.data as Headline[])[0] ?? null;
}

/** How many stored News stories of this publisher carry this picture's address — three at most: three say that it is
 *  no story's own picture (lib/story-picture.ts), and more are not read. */
export async function loadPictureStories(supabase: SupabaseClient, publisher: string, imageUrl: string): Promise<number> {
  const answer = await supabase.schema("markets").from("feed_items").select("link").eq("kind", "news").eq("publisher", publisher).eq("image_url", imageUrl).limit(LOGO_FROM);
  if (answer.error) fail("the picture's stories", answer.error);
  return new Set((answer.data as { link: string }[]).map((r) => r.link)).size;
}

/** The newest successful run among some sources (SPEC-0013 REQ-1323), or null. */
export function latestSuccess(sources: Iterable<Pick<SourceInfo, "lastSuccess">>): string | null {
  let best: string | null = null;
  for (const s of sources) if (s.lastSuccess && (!best || s.lastSuccess > best)) best = s.lastSuccess;
  return best;
}

/** When any of these sources last ran successfully (the Overview's prices and macro), or null if it cannot be read. */
export async function loadLastSuccess(supabase: SupabaseClient, sourceIds: readonly string[]): Promise<string | null> {
  const answer = await lastSuccessAnswer(supabase);
  if (answer.error || !answer.data) return null;
  const wanted = new Set<string>(sourceIds);
  return latestSuccess(answer.data.filter((r) => wanted.has(r.source_id)).map((r) => ({ lastSuccess: r.ended_at })));
}
