// News, /news/<region> (SPEC-0004 REQ-406; moved by SPEC-0018 REQ-1817: each region of lib/news-regions.ts is an address,
// /news/global, /news/ai and /news/georgia, and any other is "not found"): Finnhub's general market news, newest first — headline, source, category,
// time ago, link. Read per request as the logged-in user through row-level security; nothing is fetched from Finnhub
// here (the daily job stores the items). Layout (D-040, owner 2026-12-08): the feed on the left; on the right a Market
// Snapshot (the tracked ETFs' 1-day change) and the headlines by category as a donut. The category comes from keyword
// rules on the headline (lib/news-category.ts), not from a model. Cards and category chips (owner, 2026-12-08): a
// picture on each card, the story's own or our library's photo for its topic (D-739); chips filter by category (?c=<name>), each with its count. SPEC-0008: a
// card judged by the AI digest carries its sentiment chip (reason on hover); the donut shows category or sentiment
// (?d=sentiment). SPEC-0012: a tab per region, in the section's row (layout.tsx) — Georgia shows its
// outlets' headlines with their own four topics, the same cards, chips and donut, and the count per outlet in place of
// the Market Snapshot. SPEC-0013: a third region, AI (the AI labs' and outlets' feeds plus Finnhub's headlines
// the shared AI keyword rule matches), with its five topics and the digest's sentiment; 10 headlines a page with a
// numbered pager (?page=), the chips and the donut counting every headline loaded; "Updated … Tbilisi" from the newest
// successful run of the region's sources. SPEC-0021: a fourth region, Investing — its own feeds and the Finnhub headlines
// that one rule (lib/news-investing.ts) sends there; Global keeps the rest, a headline about AI is in the AI tab only,
// and under both lists the owner reads how many headlines of the last 7 days were left out as advice and the like.
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import Donut from "@/app/components/Donut";
import FeedCards, { Chips } from "@/app/components/FeedCards";
import { CARD, CARD_GRID } from "@/app/components/CardBlock";
import { NoData } from "@/app/components/Page";
import { NoAccessCard } from "@/app/components/SectionCard";
import { PageTitle } from "@/app/components/PageTitle";
import { SignalMark } from "@/app/components/SignalMark";
import { CardSkeleton, PillsSkeleton, RowsSkeleton } from "@/app/components/Skeleton";
import SourcesLine from "@/app/components/SourcesLine";
import Pager from "@/app/components/Pager";
import PhotoCredits from "@/app/components/PhotoCredits";
import Updated from "@/app/components/Updated";
import { Badge } from "@/components/ui/badge";
import { isAiHeadline, onAiTab } from "@/lib/ai-news";
import { formatValue } from "@/lib/format";
import { loadSentiment, sentimentCounts } from "@/lib/load-digest";
import { cachedFeed as loadFeed, cachedMany as loadMany } from "@/lib/cached";
import { latestSuccess, type FeedItem, type LoadedFeed, type SourceInfo } from "@/lib/load-feed";
import type { SeriesData } from "@/lib/load-many";
import { categorizeItem, donutSlices, labelCounts, NO_TOPIC, onGeorgiaTopics, type CategoryName } from "@/lib/news-category";
import { withoutAdverts } from "@/lib/news-adverts";
import { splitNews } from "@/lib/news-investing";
import { newsHref, regionOf, REGIONS, type RegionDef } from "@/lib/news-regions";
import { ETFS, signed, signOf } from "@/lib/overview";
import { pageCount, pageOf, pageSlice, PAGE_SIZE } from "@/lib/pager";
import { withOwnPictures } from "@/lib/story-picture";
import { createClient } from "@/lib/supabase/server";
import { photoTopic, withPhotos } from "@/lib/topic-photo";

/** `labels`: each item's topic when the read already knows it; `leftOut`: Global's and Investing's count (SPEC-0021). */
type NewsRead = LoadedFeed & { labels?: CategoryName[]; leftOut?: number };
type SearchParams = Promise<{ c?: string | string[]; d?: string | string[]; page?: string | string[] }>;

/** The newest headlines read per region: 10 pages' worth and more, for the chips and the donut (SPEC-0013 REQ-1314). */
const NEWS_LIMIT = 200;
/** Finnhub headlines read by Global, Investing and AI alike: one kept answer for the three, so the split of the
 *  headlines between them cannot disagree (the shared AI rule picks about one in five). */
const FINNHUB_LIMIT = 600;
const LIST_LABEL: Partial<Record<RegionDef["id"], string>> = { ai: "AI news", investing: "Investing news" };

/** The regions of the list: their frames (title and description) are ready before a request arrives. */
export function generateStaticParams() {
  return REGIONS.map((r) => ({ region: r.id }));
}

/** The frame first (SPEC-0016 REQ-1606). The region is in the address and is matched here, above every placeholder and
 *  before any read: an address that names no region is "not found". */
export default async function News({ params, searchParams }: { params: Promise<{ region: string }>; searchParams: SearchParams }) {
  const asked = (await params).region;
  const region = REGIONS.find((r) => r.id === asked);
  if (!region) notFound();
  return (
    <main className="flex flex-col gap-[var(--card-gap)]">
      {/* no description under the title (the owner's order of 2026-12-26): what the region shows is said in the small
          line at the end of the page, with the sources */}
      <PageTitle title="News" mark={<SignalMark size={28} section="news" label="News" className="shrink-0" />} />
      <Suspense
        fallback={
          <>
            <PillsSkeleton count={5} label="categories" />
            <CardSkeleton label="summary" className="h-56" />
            <RowsSkeleton rows={8} label="headlines" />
          </>
        }
      >
        <NewsPage region={region} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function NewsPage({ region, searchParams }: { region: RegionDef; searchParams: SearchParams }) {
  const { c: asked, d, page: askedPage } = await searchParams;
  const global = region.id === "global";
  const bySentiment = d === "sentiment";
  const supabase = await createClient(); // request time first (connection()), then the clock
  const now = new Date();
  const since = new Date(now.getTime() - 14 * 86_400_000).toISOString().slice(0, 10); // two weeks hold two trading days
  const [read, prices]: [NewsRead, Awaited<ReturnType<typeof loadMany>> | null] = await Promise.all([
    region.id === "ai" ? loadAi(supabase, region.sources)
      : region.id === "global" || region.id === "investing" ? loadSplit(supabase, region.id, now)
      : loadFeed(supabase, "news", region.sources, NEWS_LIMIT, region.id),
    global ? loadMany(supabase, [{ ids: ETFS, since }]) : Promise.resolve(null),
  ]);
  if (read.kind === "no-role") return <NoAccessCard note={region.description} />; // the region's sentence stays for an account with no role yet
  // Georgia shows its four topics only (owner, 2026-12-20): an item of no topic is left out here, after the read, so
  // the list, the chips, the donut and the outlets' counts all leave it out, for the owner and a viewer alike
  const loaded = region.id === "georgia" ? { ...read, items: onGeorgiaTopics(shownItems(read.items)) } : read;
  const run = latestRun([...loaded.sources.values()]);
  const updated = latestSuccess(loaded.sources.values());
  const labels = read.labels ?? loaded.items.map((it) => categorizeItem(it, region.id));
  const slices = labelCounts(labels, region.id);
  // owner only, through row-level security; without it (or if it cannot be read) the cards carry no chip
  const judged = await loadSentiment(supabase, loaded.items.map((it) => it.link)).catch(() => new Map());
  // the photos are chosen over the whole list, before the filter and the pages: neither can change one. An AI story whose
  // title shows no topic is still about technology.
  const all = withPhotos(
    loaded.items.map((it, i) => ({ ...it, label: labels[i] === NO_TOPIC.name ? ("" as const) : labels[i], sentiment: judged.get(it.link) })),
    (it) => (region.id === "ai" && !it.label ? "technology" : photoTopic(it.label, it.title, region.id === "georgia")),
  );
  const moods = sentimentCounts(loaded.items.map((it) => it.link), judged);
  const keep = (c: string | null, mode: "category" | "sentiment", page = 1) => newsHref(region.id, c, mode, page);
  const mode = bySentiment && judged.size ? "sentiment" : "category";
  const topics = slices.filter((c) => c.name !== NO_TOPIC.name); // no topic: under All only
  const chosen = topics.find((c) => c.name === asked)?.name ?? null; // anything else: all categories
  const items = chosen ? all.filter((it) => it.label === chosen) : all;
  const pages = pageCount(items.length);
  const page = pageOf(askedPage, pages);
  // Investing's outlets are named to a reader who gets their headlines only: with an empty list (a viewer who types the
  // address) neither their card, nor its "last update failed" line, nor the credit line is in the page
  const unnamed = region.id === "investing" && !all.length;
  const priceCredits =
    prices?.kind === "readable"
      ? [...new Set([...prices.series.values()].filter((s) => s.points.length).map((s) => s.row.credit_line))].sort()
      : [];
  return (
    <>
      <div className="-mt-2">
        <Updated at={updated} failed={run?.result === "failed"} />
      </div>
      <div className={`${CARD_GRID} grid-cols-1 items-start lg:grid-cols-3`}>
        <div className="flex min-w-0 flex-col gap-[var(--card-gap)] lg:col-span-2">
          {all.length ? (
            <>
              <Chips
                label="Category"
                chips={[
                  { href: keep(null, mode), text: "All", count: all.length, current: chosen === null },
                  ...topics.map((c) => ({
                    href: keep(c.name, mode),
                    text: c.name,
                    count: c.count,
                    current: chosen === c.name,
                  })),
                ]}
              />
              <FeedCards items={pageSlice(items, page)} now={now} label={LIST_LABEL[region.id] ?? "Market news"} />
              <Pager page={page} pages={pages} total={items.length} size={PAGE_SIZE} href={(n) => keep(chosen, mode, n)} />
              {read.leftOut !== undefined ? (
                <p data-testid="left-out" className="type-meta text-ink-3">
                  {read.leftOut} left out as advice, events or notices in the last 7 days
                </p>
              ) : null}
            </>
          ) : (
            <NoData>No news has been loaded yet.</NoData>
          )}
        </div>
        <aside className="flex min-w-0 flex-col gap-[var(--card-gap)] lg:sticky lg:top-4">
          {global ? (
            <Snapshot series={prices?.kind === "readable" ? prices.series : new Map()} />
          ) : unnamed ? null : (
            <Outlets items={loaded.items.map((it) => it.publisher)} sources={[...loaded.sources.values()]} />
          )}
          {slices.length ? (
            <div data-slot="card" className={`${CARD} flex flex-col gap-3`} data-testid="news-donut">
              <div className="flex flex-row flex-wrap items-center justify-between gap-2">
                <h2 className="type-card-title">Headlines by {mode}</h2>
                {judged.size ? (
                  <Chips
                    tone="card"
                    label="Donut"
                    chips={[
                      { href: keep(chosen, "category"), text: "Category", current: mode === "category" },
                      { href: keep(chosen, "sentiment"), text: "Sentiment", current: mode === "sentiment" },
                    ]}
                  />
                ) : null}
              </div>
              {mode === "sentiment" ? (
                <Donut slices={moods} label={`The ${loaded.items.length} latest headlines by the AI digest's sentiment`} />
              ) : (
                <Donut slices={donutSlices(slices)} label={`The ${loaded.items.length} latest headlines by category`} />
              )}
            </div>
          ) : null}
        </aside>
      </div>
      <SourcesLine credits={unnamed ? [] : [region.credit, ...priceCredits]} fred={false}>
        {/* what stood under the page title: which news the region shows, and its rules */}
        <p data-testid="news-about">{region.description}</p>
        <PhotoCredits photos={pageSlice(items, page).map((it) => it.photo)} />
      </SourcesLine>
    </>
  );
}

type Client = Awaited<ReturnType<typeof createClient>>;

/** What was read, as it may be shown (D-739): a picture only where it is the story's own — judged over all that was read,
 *  before the split into tabs — and no advertisement. */
const shownItems = <T extends FeedItem>(items: readonly T[], read: readonly FeedItem[] = items) => withoutAdverts(withOwnPictures(items, read));

const loadFinnhub = (supabase: Client) => loadFeed(supabase, "news", ["finnhub"], FINNHUB_LIMIT, "global");

/** Global and Investing (SPEC-0021 REQ-2102): Finnhub's headlines and Investing's own feeds, split by the one rule. Each
 *  item comes with its topic or kind, and both tabs with the same count of what was left out. Global shows nothing of
 *  the feeds, so its "Updated" time and its sources are Finnhub's alone. A viewer gets no row of either (row-level
 *  security), so both lists are empty for them. */
async function loadSplit(supabase: Client, tab: "global" | "investing", now: Date): Promise<NewsRead> {
  const [finnhub, feeds] = await Promise.all([
    loadFinnhub(supabase),
    loadFeed(supabase, "news", regionOf("investing").sources, NEWS_LIMIT, "investing"),
  ]);
  if (finnhub.kind === "no-role" || feeds.kind === "no-role") return { kind: "no-role" };
  const split = splitNews(shownItems([...finnhub.items, ...feeds.items]), [], now);
  const items = split[tab].slice(0, NEWS_LIMIT);
  const sources = tab === "global" ? finnhub.sources : new Map([...feeds.sources, ...finnhub.sources]);
  return { kind: "readable", role: finnhub.role, items, labels: items.map((it) => it.label), leftOut: split.leftOut, sources };
}

/** News → AI (SPEC-0013 REQ-1308): the AI sources' items (NVIDIA's by the rule, onAiTab) and the Finnhub headlines the
 *  shared AI keyword rule matches, newest first, one card per link. */
async function loadAi(supabase: Client, sources: readonly string[]): Promise<LoadedFeed> {
  const [own, finnhub] = await Promise.all([
    loadFeed(supabase, "news", sources, NEWS_LIMIT, "ai"),
    loadFinnhub(supabase),
  ]);
  if (own.kind === "no-role" || finnhub.kind === "no-role") return { kind: "no-role" };
  const seen = new Set<string>();
  const items = shownItems([...own.items.filter(onAiTab), ...finnhub.items.filter((it) => isAiHeadline(it.title))], [...own.items, ...finnhub.items])
    .sort((a, b) => b.published_at.localeCompare(a.published_at))
    .filter((it) => !seen.has(it.link) && seen.add(it.link))
    .slice(0, NEWS_LIMIT);
  return { kind: "readable", role: own.role, items, sources: new Map([...own.sources, ...finnhub.sources]) };
}

/** The newest run among a region's sources: whether that run failed. */
function latestRun(sources: SourceInfo[]): SourceInfo["lastRun"] {
  return sources.reduce<SourceInfo["lastRun"]>(
    (best, s) => (s.lastRun && (!best || s.lastRun.ended_at > best.ended_at) ? s.lastRun : best),
    null,
  );
}

/** Georgia: how many of the headlines shown come from each outlet, so the mix of editorial lines is visible. */
function Outlets({ items, sources }: { items: string[]; sources: SourceInfo[] }) {
  const counts = new Map<string, number>();
  for (const p of items) counts.set(p, (counts.get(p) ?? 0) + 1);
  const rows = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const failed = sources.filter((s) => s.lastRun?.result === "failed").map((s) => s.name);
  return (
    <div data-slot="card" className={`${CARD} flex flex-col gap-3`} data-testid="news-outlets">
      <h2 className="type-card-title">Headlines by outlet</h2>
      {rows.length ? (
        <ul aria-label="Headlines by outlet" className="flex flex-col divide-y divide-[var(--rule)]">
          {rows.map(([name, n]) => (
            <li key={name} className="type-body flex min-h-11 items-center justify-between gap-3">
              <span className="font-medium">{name}</span>
              <span className="text-ink-2 tabular-nums">{n}</span>
            </li>
          ))}
        </ul>
      ) : (
        <NoData>No headlines yet.</NoData>
      )}
      {failed.length ? <p className="type-meta text-ink-3">Last update failed for: {failed.join(", ")}.</p> : null}
    </div>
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
    <div data-slot="card" className={`${CARD} flex flex-col gap-3`}>
      <h2 className="type-card-title">Market Snapshot</h2>
      {rows.length ? (
        <ul aria-label="Market Snapshot" className="flex flex-col divide-y divide-[var(--rule)]">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/series/${r.id}`} className="type-body flex min-h-11 items-center justify-between gap-3 hover:text-primary">
                <span className="font-medium">{r.id}</span>
                <span className="flex items-center gap-3 tabular-nums">
                  <span className="text-ink-2">{r.price}</span>
                  {/* green and red are allowed here: the price of a fund, a thing one can own; the sign is in the text */}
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
    </div>
  );
}
