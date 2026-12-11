// News, /markets/news (SPEC-0004 REQ-406): Finnhub's general market news, newest first — headline, source, category,
// time ago, link. Read per request as the logged-in user through row-level security; nothing is fetched from Finnhub
// here (the daily job stores the items). Layout (D-040, owner 2026-12-08): the feed on the left; on the right a Market
// Snapshot (the tracked ETFs' 1-day change) and the headlines by category as a donut. The category comes from keyword
// rules on the headline (lib/news-category.ts), not from a model. Cards and category chips (owner, 2026-12-08): a
// picture or the publisher's logo on each card; chips filter by category (?c=<name>), each with its count. SPEC-0008: a
// card judged by the AI digest carries its sentiment chip (reason on hover); the donut shows category or sentiment
// (?d=sentiment).
import Link from "next/link";
import { Suspense } from "react";
import Donut from "@/app/components/Donut";
import FeedCards, { Chips } from "@/app/components/FeedCards";
import { NoAccess, NoData, PageHeader, SourcesFooter } from "@/app/components/Page";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatValue, timeAgo } from "@/lib/format";
import { loadSentiment, sentimentCounts } from "@/lib/load-digest";
import { loadFeed, NEWS_SOURCES } from "@/lib/load-feed";
import { loadMany, type SeriesData } from "@/lib/load-many";
import { categorize, categoryCounts } from "@/lib/news-category";
import { ETFS, signed, signOf } from "@/lib/overview";
import { createClient } from "@/lib/supabase/server";

type Props = { searchParams: Promise<{ c?: string | string[]; d?: string | string[] }> };

export default function News({ searchParams }: Props) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <NewsPage searchParams={searchParams} />
    </Suspense>
  );
}

async function NewsPage({ searchParams }: Props) {
  const { c: asked, d } = await searchParams;
  const bySentiment = d === "sentiment";
  const supabase = await createClient(); // request time first (connection()), then the clock
  const now = new Date();
  const since = new Date(now.getTime() - 14 * 86_400_000).toISOString().slice(0, 10); // two weeks hold two trading days
  const [loaded, prices] = await Promise.all([
    loadFeed(supabase, "news", NEWS_SOURCES, 50),
    loadMany(supabase, [{ ids: ETFS, since }]),
  ]);
  if (loaded.kind === "no-role") return <NoAccess />;
  const finnhub = loaded.sources.get("finnhub");
  const run = finnhub?.lastRun ?? null;
  const slices = categoryCounts(loaded.items.map((it) => it.title));
  // owner only, through row-level security; without it (or if it cannot be read) the cards carry no chip
  const judged = await loadSentiment(supabase, loaded.items.map((it) => it.link)).catch(() => new Map());
  const all = loaded.items.map((it) => ({ ...it, label: categorize(it.title), sentiment: judged.get(it.link) }));
  const moods = sentimentCounts(loaded.items.map((it) => it.link), judged);
  const keep = (c: string | null, mode: "category" | "sentiment") => {
    const q = new URLSearchParams();
    if (c) q.set("c", c);
    if (mode === "sentiment") q.set("d", "sentiment");
    const s = q.toString();
    return s ? `/markets/news?${s}` : "/markets/news";
  };
  const mode = bySentiment && judged.size ? "sentiment" : "category";
  const chosen = slices.find((c) => c.name === asked)?.name ?? null; // anything else: all categories
  const items = chosen ? all.filter((it) => it.label === chosen) : all;
  return (
    <main className="flex flex-col gap-6">
      <PageHeader title="News" description="General market news, newest first. Headlines open on the publisher's site." />
      {run ? (
        <p className="-mt-3 text-xs text-muted-foreground">
          Updated {timeAgo(run.ended_at, now)}
          {run.result === "failed" ? " · the last update failed; showing what was stored before" : ""}
        </p>
      ) : null}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">
          {all.length ? (
            <>
              <Chips
                label="Category"
                chips={[
                  { href: keep(null, mode), text: "All", count: all.length, current: chosen === null },
                  ...slices.map((c) => ({
                    href: keep(c.name, mode),
                    text: c.name,
                    count: c.count,
                    current: chosen === c.name,
                  })),
                ]}
              />
              <FeedCards items={items} now={now} label="Market news" pictures />
            </>
          ) : (
            <NoData>No news has been loaded yet.</NoData>
          )}
        </div>
        <aside className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-4">
          <Snapshot series={prices.kind === "readable" ? prices.series : new Map()} />
          {slices.length ? (
            <Card className="gap-3" data-testid="news-donut">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <CardTitle>
                  <h2 className="text-base font-semibold">Headlines by {mode}</h2>
                </CardTitle>
                {judged.size ? (
                  <Chips
                    label="Donut"
                    chips={[
                      { href: keep(chosen, "category"), text: "Category", current: mode === "category" },
                      { href: keep(chosen, "sentiment"), text: "Sentiment", current: mode === "sentiment" },
                    ]}
                  />
                ) : null}
              </CardHeader>
              <CardContent>
                {mode === "sentiment" ? (
                  <Donut slices={moods} label={`The ${loaded.items.length} latest headlines by the AI digest's sentiment`} />
                ) : (
                  <Donut slices={slices} label={`The ${loaded.items.length} latest headlines by category`} />
                )}
              </CardContent>
            </Card>
          ) : null}
        </aside>
      </div>
      <SourcesFooter
        credits={[
          "Source: Finnhub (finnhub.io); each headline belongs to its publisher",
          ...(prices.kind === "readable"
            ? [...new Set([...prices.series.values()].filter((s) => s.points.length).map((s) => s.row.credit_line))].sort()
            : []),
        ]}
        fred={false}
      />
    </main>
  );
}

const VARIANT = { 1: "up", 0: "flat", [-1]: "down" } as const;

/** The tracked ETFs' latest close and their change on the close before, each opening its chart. */
function Snapshot({ series }: { series: Map<string, SeriesData> }) {
  const rows = ETFS.flatMap((id) => {
    const pts = series.get(id)?.points ?? [];
    if (pts.length < 2) return [];
    const [prev, last] = pts.slice(-2);
    const text = prev.value ? signed(((last.value - prev.value) / prev.value) * 100, "%", 2) : "n/a";
    return [{ id, price: `$${formatValue(last.value, "")}`, text, sign: signOf(text) }];
  });
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle>
          <h2 className="text-base font-semibold">Market Snapshot</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {rows.length ? (
          <ul aria-label="Market Snapshot" className="flex flex-col divide-y">
            {rows.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/series/${r.id}`}
                  className="flex min-h-11 items-center justify-between gap-3 text-sm hover:text-primary"
                >
                  <span className="font-medium">{r.id}</span>
                  <span className="flex items-center gap-3 tabular-nums">
                    <span className="text-muted-foreground">{r.price}</span>
                    <Badge variant={r.sign === null ? "flat" : VARIANT[r.sign]} className="min-w-16">
                      {r.text}
                    </Badge>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <NoData>No prices have been loaded yet.</NoData>
        )}
      </CardContent>
    </Card>
  );
}
