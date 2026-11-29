// News, /markets/news (SPEC-0004 REQ-406): Finnhub's general market news, newest first — headline, source, category,
// time ago, link. Read per request as the logged-in user through row-level security; nothing is fetched from Finnhub
// here (the daily job stores the items).
import { Suspense } from "react";
import FeedList from "@/app/components/FeedList";
import { NoAccess, NoData, PageHeader, SourcesFooter } from "@/app/components/Page";
import { timeAgo } from "@/lib/format";
import { loadFeed, NEWS_SOURCES } from "@/lib/load-feed";
import { createClient } from "@/lib/supabase/server";

export default function News() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <NewsPage />
    </Suspense>
  );
}

async function NewsPage() {
  const supabase = await createClient(); // request time first (connection()), then the clock
  const now = new Date();
  const loaded = await loadFeed(supabase, "news", NEWS_SOURCES, 50);
  if (loaded.kind === "no-role") return <NoAccess />;
  const finnhub = loaded.sources.get("finnhub");
  const run = finnhub?.lastRun ?? null;
  return (
    <main className="flex flex-col gap-6">
      <PageHeader title="News" description="General market news, newest first. Headlines open on the publisher's site." />
      {run ? (
        <p className="-mt-3 text-xs text-muted-foreground">
          Updated {timeAgo(run.ended_at, now)}
          {run.result === "failed" ? " · the last update failed; showing what was stored before" : ""}
        </p>
      ) : null}
      {loaded.items.length ? (
        <FeedList items={loaded.items} now={now} label="Market news" />
      ) : (
        <NoData>No news has been loaded yet.</NoData>
      )}
      <SourcesFooter credits={["Source: Finnhub (finnhub.io); each headline belongs to its publisher"]} fred={false} />
    </main>
  );
}
