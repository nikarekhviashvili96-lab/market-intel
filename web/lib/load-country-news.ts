// Country news (SPEC-0018 step C, REQ-1808, REQ-1809): the stored headlines of region "em" that belong to one country and
// pass the topic rule, newest first. The rule runs once, in the feeds run (ingest/country_news.py); this read asks for
// its stored result and applies none of its own. As the logged-in user through row-level security: a viewer gets the
// rows of shareable outlets only, and an account without a role none.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CountryCode } from "./economy/countries";
import { safeLink } from "./issues";
import type { FeedItem } from "./load-feed";

/** How far back a country's page looks for news. */
const NEWS_DAYS = 30;

/** The moment from which on a headline is shown on a country's page. */
export const newsFrom = (now: Date): Date => new Date(now.getTime() - NEWS_DAYS * 86_400_000);

/** At most `limit` items since `since` (a calendar day). An item whose link is not a whole https address is left out. */
export async function loadCountryNews(supabase: SupabaseClient, country: CountryCode, since: string, limit: number): Promise<FeedItem[]> {
  const answer = await supabase
    .schema("markets")
    .from("feed_items")
    .select("link, title, publisher, category, published_at, source_id, image_url")
    .eq("kind", "news")
    .eq("region", "em")
    .contains("countries", [country])
    .eq("topic_pass", true)
    .gte("published_at", since)
    .order("published_at", { ascending: false })
    .order("link")
    .limit(limit);
  if (answer.error) throw new Error(`could not read the country news: ${answer.error.message}`);
  return (answer.data as FeedItem[]).flatMap((it) => {
    const link = safeLink(it.link);
    return link ? [{ ...it, link }] : [];
  });
}
