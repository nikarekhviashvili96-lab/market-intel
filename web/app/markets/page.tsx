// Overview, /markets (SPEC-0002 REQ-105; was /): the Treasury yield curve today, about a month and a year ago, and a tile per series
// or derived figure, grouped. Read per request as the logged-in user through row-level security; labels from the
// registry. Layout (D-039, owner 2026-12-08): the Markets cards on top; below them the curve on the left and the latest
// eight headlines on the right; then Rates and Economy on one grid. Every tile has the same height.
import { Suspense } from "react";
import DigestCard from "@/app/components/DigestCard";
import { LinesChart } from "@/app/components/lazy-charts";
import Link from "next/link";
import { CARD, CARD_GRID, CARD_ROWS } from "@/app/components/CardBlock";
import { NoData } from "@/app/components/Page";
import { NoAccessCard } from "@/app/components/SectionCard";
import { PageTitle } from "@/app/components/PageTitle";
import { SignalMark } from "@/app/components/SignalMark";
import { CardSkeleton, TilesSkeleton } from "@/app/components/Skeleton";
import SourcesLine from "@/app/components/SourcesLine";
import TileCard from "@/app/components/TileCard";
import { formatDate, timeAgo } from "@/lib/format";
import { cachedDigests as loadDigests, cachedFeed as loadFeed, cachedLastSuccess as loadLastSuccess, cachedMany as loadMany } from "@/lib/cached";
import Updated from "@/app/components/Updated";
import { NEWS_SOURCES, type FeedItem } from "@/lib/load-feed";
import type { SeriesData } from "@/lib/load-many";
import { seesTab } from "@/lib/menu-list";
import { HEADLINES_CREDIT } from "@/lib/registry";
import { withoutAdverts } from "@/lib/news-adverts";
import { buildTile, DAILY_IDS, DAILY_WINDOW_DAYS, daysBefore, GEORGIA_KEY_TILES, georgiaKeyWindows, SLOW_IDS, TENORS, tileGroups, US_KEY_TILES } from "@/lib/overview";
import { shownTitle } from "@/lib/shown-title";
import { createClient } from "@/lib/supabase/server";
import { curveDates as curveDatesOf, monthsBefore } from "@/lib/transforms";
import KeyFigures from "@/app/components/KeyFigures";
import OverviewBlock from "@/app/components/OverviewBlock";

export default function Overview() {
  return (
    <main className="flex flex-col gap-[var(--card-gap)]">
      {/* the frame first (SPEC-0016 REQ-1606): the title is in the first bytes, the data blocks stream in. No
          description under the title (the owner's order of 2026-12-26); every block below names what it shows. */}
      <PageTitle title="Overview" mark={<SignalMark size={28} section="overview" label="Overview" className="shrink-0" />} />
      <Suspense
        fallback={
          <>
            <TilesSkeleton count={6} label="markets" />
            <div className={ROW}>
              <div className={WIDE}>
                <CardSkeleton label="yield curve" />
              </div>
              <div className="min-w-0">
                <CardSkeleton label="headlines" />
              </div>
            </div>
            <TilesSkeleton count={8} label="rates and economy" />
          </>
        }
      >
        <OverviewPage />
      </Suspense>
    </main>
  );
}

async function OverviewPage() {
  const supabase = await createClient(); // request time first (connection()), then the clock
  const now = new Date();
  const [loaded, feed, digests, pricesAt] = await Promise.all([
    loadMany(supabase, [
      { ids: DAILY_IDS, since: daysBefore(now, DAILY_WINDOW_DAYS) },
      // a YoY tile's 1Y change needs the YoY of a year earlier, which needs the index a year before that: 3 years + slack
      { ids: SLOW_IDS, since: daysBefore(now, 1200) },
      // the Georgia block's four figures, read in the same call with the windows the Georgia page uses (REQ-1632)
      ...georgiaKeyWindows(now.toISOString().slice(0, 10), monthsBefore),
    ]),
    // the headlines are a side panel: if they cannot be read, the Overview still shows, with the panel's empty note
    loadFeed(supabase, "news", NEWS_SOURCES, 8).catch(() => null),
    // SPEC-0008: the newest good digest on top (owner only; nothing for anyone else, nor when it cannot be read)
    loadDigests(supabase, 1).catch(() => []),
    // SPEC-0013 REQ-1323: the prices-and-macro run (prices from Yahoo, rates and figures from FRED)
    loadLastSuccess(supabase, ["yahoo", "fred"]).catch(() => null),
  ]);
  if (loaded.kind === "no-role") return <NoAccessCard />;
  // an ETF tile without data is left out, not shown empty (owner, 2026-11-29) — lib/overview.ts tileGroups
  const groups = tileGroups(loaded.series, loaded.role, now);
  const [top, ...rest] = groups;
  const credits = [...new Set([...loaded.series.values()].map((s) => s.row.credit_line))].sort();
  const headlines = feed?.kind === "readable" ? withoutAdverts(feed.items) : [];
  return (
    <>
      <div className="-mt-2">
        <Updated at={pricesAt} what="Prices updated" />
      </div>
      {digests[0] ? <DigestCard digest={digests[0]} title="Today's digest" pageLink owner={loaded.role === "owner"} /> : null}
      {top ? (
        <section aria-label={top.title === "Markets" ? "Latest figures" : top.title} className="flex flex-col gap-3">
          <h2 className="type-card-title">{top.title}</h2>
          <div className={TILES}>
            {top.tiles.map((t) => (
              <TileCard key={t.key} tile={t} />
            ))}
          </div>
        </section>
      ) : null}
      {/* the curve two thirds, the headlines one third; one column on a phone */}
      <div className={ROW}>
        <div className={WIDE}>
          <Curve series={loaded.series} />
        </div>
        <div className="min-w-0">
          <Headlines items={headlines} now={now} all={seesTab(ALL_NEWS, loaded.role) ? ALL_NEWS : null} />
        </div>
      </div>
      <OverviewBlock id="us" title="US Economy" href="/economy/united-states">
        <KeyFigures label="US Economy key figures" tiles={US_KEY_TILES.map((def) => buildTile(def, loaded.series, loaded.role, now))} />
      </OverviewBlock>
      <OverviewBlock id="georgia" title="Georgia" href="/economy/georgia">
        <KeyFigures label="Georgia key figures" tiles={GEORGIA_KEY_TILES.map((def) => buildTile(def, loaded.series, loaded.role, now))} />
      </OverviewBlock>
      {rest.length ? (
        <div className={TILES}>
          {rest.map((g) => (
            <section key={g.title} aria-label={g.title} className="contents">
              <h2 className="type-card-title col-span-full [&:not(:first-child)]:mt-2">{g.title}</h2>
              {g.tiles.map((t) => (
                <TileCard key={t.key} tile={t} />
              ))}
            </section>
          ))}
        </div>
      ) : null}
      <SourcesLine credits={headlines.length ? [...credits, HEADLINES_CREDIT] : credits} fred />
    </>
  );
}

const ALL_NEWS = "/news/global";
/** A row of cards: three columns on a computer, one on a phone, 16 px between the cards. */
const ROW = `${CARD_GRID} lg:grid-cols-3`;
const WIDE = "min-w-0 lg:col-span-2";
/** The tiles: one column on a phone, two from 768 px, three from 1024, four from 1280 (D-039, owner 2026-12-08). */
const TILES = `${CARD_GRID} grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4`;

/** The latest eight headlines beside the curve (D-039), each opening on the publisher's site. `all`: the link to the News
 *  page, for a reader whose menu has it (SPEC-0018 REQ-1818: nothing of a hidden entry is in a viewer's page). */
function Headlines({ items, now, all }: { items: FeedItem[]; now: Date; all: string | null }) {
  return (
    // the section keeps its own name ("Latest headlines"): the viewer checks find the block by it (e2e/cache.spec.ts)
    <section aria-label="Latest headlines" className={`${CARD} h-full`}>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="type-card-title min-w-0">Latest headlines</h2>
        {all ? (
          <Link href={all} className="type-meta inline-flex min-h-11 shrink-0 items-center font-medium text-primary underline-offset-2 hover:underline">
            All news
          </Link>
        ) : null}
      </div>
      {items.length ? (
        <ul className={`${CARD_ROWS} [&>*]:py-2`}>
          {items.map((it) => (
            <li key={it.link} className="flex flex-col gap-0.5">
              <a
                href={it.link}
                target="_blank"
                rel="noopener noreferrer"
                title={shownTitle(it.title, it.publisher)}
                className="type-body block font-medium decoration-primary/60 underline-offset-2 hover:underline"
              >
                {/* the clamp is on the text, not on the link: a clamped link would cut off its own 44 px tap area (REQ-1624) */}
                <span className="line-clamp-2">{shownTitle(it.title, it.publisher)}</span>
              </a>
              <span className="type-meta text-ink-3">
                {it.publisher} · <time dateTime={it.published_at}>{timeAgo(it.published_at, now)}</time>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <NoData>No headlines have been loaded yet.</NoData>
      )}
    </section>
  );
}

function Curve({ series }: { series: Map<string, SeriesData> }) {
  const tenors = TENORS.map(([id, label]) => ({ label, points: series.get(id)?.points ?? [] }));
  const dates = curveDatesOf(tenors.map((t) => t.points));
  const at = (points: { date: string; value: number }[], date: string | null) =>
    date === null ? null : (points.find((p) => p.date === date)?.value ?? null);
  const data = dates
    ? tenors.map((t) => ({
        tenor: t.label,
        latest: at(t.points, dates.latest),
        monthAgo: at(t.points, dates.monthAgo),
        yearAgo: at(t.points, dates.yearAgo),
      }))
    : [];
  const lines = dates
    ? [
        // legend in this order: latest → about a month ago → about a year ago
        // the order's three chart lines, in their order; the oldest is dashed too, so no line is told apart by colour alone
        { key: "latest", name: `Latest (${formatDate(dates.latest)})`, color: "var(--line-a)" },
        ...(dates.monthAgo
          ? [{ key: "monthAgo", name: `1M ago (${formatDate(dates.monthAgo)})`, color: "var(--line-b)" }]
          : []),
        ...(dates.yearAgo
          ? [{ key: "yearAgo", name: `1Y ago (${formatDate(dates.yearAgo)})`, color: "var(--line-c)", dashed: true }]
          : []),
      ]
    : [];
  return (
    <section aria-label="US Treasury yield curve" data-slot="card" className={`${CARD} flex h-full flex-col gap-3`}>
      <div className="flex flex-col gap-1">
        <h2 className="type-card-title">US Treasury yield curve</h2>
        <p data-slot="card-description" className="type-meta text-ink-3">
          Constant-maturity yields from 1 month to 30 years, %: the latest day against about a month and a year earlier.
        </p>
      </div>
      {/* on a computer the chart takes the height its row has (the taller headlines stand beside it), so the card is
          not half empty: "No large empty areas" — as the country pages' main chart does */}
      <div data-slot="card-content" className="min-w-0 lg:flex lg:flex-1 lg:flex-col lg:[&>div]:flex-1 lg:[&_[data-slot=chart]]:h-auto lg:[&_[data-slot=chart]]:min-h-72 lg:[&_[data-slot=chart]]:flex-1">
        {dates ? (
          <LinesChart data={data} xKey="tenor" lines={lines} unitSymbol="%" testId="yield-curve" />
        ) : (
          <NoData>The yield curve cannot be drawn yet: not every maturity has data.</NoData>
        )}
      </div>
    </section>
  );
}
