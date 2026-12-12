// News and Radar items for the logged-in user through row-level security (SPEC-0004 REQ-406, REQ-407): newest first,
// each with its title, link, source, category and date; plus each source's name and last run, for the notes under
// the list. A viewer gets no rows for a non-shareable source (every source here is owner-only today, D-026).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AppRole } from "./series-data";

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
export type SourceInfo = { id: string; name: string; lastRun: { result: string; ended_at: string } | null };
export type LoadedFeed =
  | { kind: "no-role" }
  | { kind: "readable"; role: Exclude<AppRole, null>; items: FeedItem[]; sources: Map<string, SourceInfo> };

// The regulators the Radar reads, with the short name its filter shows (ingest/feeds.py FEEDS holds their feeds; the
// National Bank of Georgia publishes none, so it is not here).
export const RADAR_SOURCES = [
  ["bis", "BIS"],
  ["fsb", "FSB"],
  ["ecb", "ECB"],
  ["eba", "EBA"],
  ["fed", "Fed"],
  ["boe", "BoE"],
] as const;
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
  const roleAnswer = await core.rpc("app_role");
  if (roleAnswer.error) fail("the role", roleAnswer.error);
  const role = roleAnswer.data as AppRole;
  if (role !== "owner" && role !== "viewer") return { kind: "no-role" };

  let items = supabase
    .schema("markets")
    .from("feed_items")
    .select("link, title, publisher, category, published_at, source_id, image_url")
    .eq("kind", kind)
    .in("source_id", [...sourceIds]);
  if (region) items = items.eq("region", region);
  const [itemsAnswer, sourcesAnswer, statusAnswer] = await Promise.all([
    items.order("published_at", { ascending: false }).limit(limit),
    core.from("sources").select("id, name").in("id", [...sourceIds]),
    core.from("run_status").select("source_id, result, ended_at").in("source_id", [...sourceIds]),
  ]);
  if (itemsAnswer.error) fail(`the ${kind} items`, itemsAnswer.error);
  if (sourcesAnswer.error) fail("the sources", sourcesAnswer.error);
  if (statusAnswer.error) fail("the run status", statusAnswer.error);

  const runs = new Map(
    (statusAnswer.data as { source_id: string; result: string; ended_at: string }[]).map((r) => [r.source_id, r]),
  );
  const sources = new Map<string, SourceInfo>();
  for (const s of sourcesAnswer.data as { id: string; name: string }[]) {
    const run = runs.get(s.id);
    sources.set(s.id, { id: s.id, name: s.name, lastRun: run ? { result: run.result, ended_at: run.ended_at } : null });
  }
  return { kind: "readable", role, items: itemsAnswer.data as FeedItem[], sources };
}
