// Today, / (SPEC-0023; before it SPEC-0016 REQ-1631): the home page and where login lands. In the owner's order: the
// head with three cities' times, the three lari cards, the main story, the watchlist's movers, the chart "How the
// markets compare", policy rates and inflation, the newsletter card and the Radar; the digest's four points stand after
// the movers. "Market mood" (block 4) waits for the owner's look at its test (PLAN-0008 T11): the page holds no place
// for it. Read per request as the logged-in user through row-level security, so a reader
// sees in a block only what the page it links to would show them, and a block with nothing readable is left out: a
// viewer gets nothing of the digest, the watchlist or a source that is not shared. Each block streams in on its own
// behind a skeleton (SPEC-0016 REQ-1606). No outside call and no model call.
import Link from "next/link";
import { connection } from "next/server";
import { cache, Suspense } from "react";
import CompareChart from "@/app/components/CompareChart";
import { AiNote, DigestDates, WatchNext } from "@/app/components/DigestCard";
import FeedCards from "@/app/components/FeedCards";
import { LinesChart } from "@/app/components/lazy-charts";
import { NoAccessBody, NoData, PageHeader, SourcesFooter } from "@/app/components/Page";
import { Bone, CardSkeleton, RowsSkeleton, TilesSkeleton } from "@/app/components/Skeleton";
import SentimentChip from "@/app/components/SentimentChip";
import Sparkline from "@/app/components/Sparkline";
import StoryPicture from "@/app/components/StoryPicture";
import Updated from "@/app/components/Updated";
import { Badge } from "@/components/ui/badge";
import { easternDate, isStale } from "@/lib/business-days";
import {
  cachedDigests as loadDigests,
  cachedFeed as loadFeed,
  cachedMany as loadMany,
  cachedManyInOneAnswer as loadManyInOneAnswer,
  cachedNewsItem as loadNewsItem,
  cachedNewsSince as loadNewsSince,
  cachedWatchedSymbols as loadWatchedSymbols,
} from "@/lib/cached";
import { companyHref } from "@/lib/company/format";
import { COMPARE_FUNDS } from "@/lib/compare";
import { formatDate, timeAgo, trueMinus } from "@/lib/format";
import { localMoney } from "@/lib/fx";
import { ISSUE_PLACES, loadIssues, periodText } from "@/lib/issues";
import { LARI_CARDS, lariCard } from "@/lib/lari";
import { loadSentiment } from "@/lib/load-digest";
import { latestSuccess } from "@/lib/load-feed";
import { isAllowedImage } from "@/lib/logos";
import { firstTwoSentences, storyCause, wholeHttps } from "@/lib/main-story";
import { marketWord } from "@/lib/market-hours";
import { signedPct, signOf } from "@/lib/money-format";
import { biggestMoves, HEADLINE_DAYS, headlineFor, type Mover } from "@/lib/movers";
import { DAILY_WINDOW_DAYS, daysBefore } from "@/lib/overview";
import { policyRates, RATE_IDS, ratesSince, type RateChart } from "@/lib/policy-rates";
import { institution, RADAR_IDS } from "@/lib/radar-institutions";
import { applyRadar, parseRadar } from "@/lib/radar-query";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";
import { cityTimes, digestHeadline, digestPoints, RADAR_READ, RADAR_SHOWN, tbilisiDay, tbilisiLongDate, writtenToday } from "@/lib/today";

/** A flat card in both themes (DESIGN.md, "Today only for now"). */
const CARD = "flex min-w-0 flex-col gap-1 rounded-panel border bg-card p-4";

export default function Today() {
  return (
    <main className="today-page flex flex-col gap-8">
      {/* the frame first (REQ-1606): the title is in the first bytes; the day needs the clock, so it follows at once */}
      <div className="flex flex-col gap-1">
        <PageHeader title="Today" />
        <Suspense fallback={<Bone className="h-5 w-48" />}>
          <TodayDate />
        </Suspense>
      </div>
      <Suspense fallback={null}>
        <NoRole />
      </Suspense>
      <Suspense fallback={<TilesSkeleton count={3} label="exchange rates" />}>
        <LariBlock />
      </Suspense>
      <Suspense fallback={<CardSkeleton label="main story" className="h-64" />}>
        <StoryBlock />
      </Suspense>
      <Suspense fallback={<TilesSkeleton count={2} label="movers" />}>
        <MoversBlock />
      </Suspense>
      <Suspense fallback={<CardSkeleton label="short points" className="h-64" />}>
        <PointsBlock />
      </Suspense>
      <Suspense fallback={<CardSkeleton label="chart" className="h-96" />}>
        <CompareBlock />
      </Suspense>
      <Suspense fallback={<CardSkeleton label="inflation" className="h-96" />}>
        <RatesBlock />
      </Suspense>
      {/* no skeleton: its label would name the owner's page to a reader who has none */}
      <Suspense fallback={null}>
        <NewsletterBlock />
      </Suspense>
      <Suspense fallback={<RowsSkeleton rows={3} label="radar" />}>
        <RadarBlock />
      </Suspense>
      <Suspense fallback={null}>
        <Footer />
      </Suspense>
    </main>
  );
}

type Role = "owner" | "viewer" | null;

/** The reader's role, asked once per request whatever number of blocks need it (lib/role.ts). */
async function readRole(): Promise<Role> {
  const answer = await roleAnswer(await createClient());
  if (answer.error) throw new Error(`could not read the role: ${answer.error.message}`);
  return answer.data === "owner" || answer.data === "viewer" ? answer.data : null;
}

/** The newest good digest, asked once per request by the two blocks that show a part of it; null when there is none to
 *  this reader or it cannot be read, as the Overview reads its card. */
const newestDigest = cache(async () => (await loadDigests(await createClient(), 1).catch(() => []))[0] ?? null);

/** The stored series of the lari cards, the comparison chart and the rate charts, asked once per request: the first two
 *  over the Overview's own window for its daily series, the rates over their five years. */
const storedSeries = cache(async () => {
  const supabase = await createClient();
  const now = new Date();
  return loadManyInOneAnswer(supabase, [
    { ids: [...LARI_CARDS.map((c) => c.id), ...COMPARE_FUNDS.map((f) => f.id)], since: daysBefore(now, DAILY_WINDOW_DAYS) },
    { ids: [...RATE_IDS], since: ratesSince(now) },
  ]);
});

async function TodayDate() {
  await connection(); // the clock is request-time work
  const now = new Date();
  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-baseline sm:gap-x-6">
      <p className="font-serif text-[19px] text-ink-2" data-testid="today-date">
        <time dateTime={now.toISOString()}>{tbilisiLongDate(now)}</time> · Tbilisi time
      </p>
      {/* the moment the page was made: the times do not tick. "open" and "closed" only from the kept calendar */}
      <ul aria-label="Time now" className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground" data-testid="today-times">
        {cityTimes(now).map(({ city, time }) => {
          const word = marketWord(city, now);
          return (
            <li key={city} className="tabular-nums">
              {city} {time}
              {word ? ` ${word}` : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** An account without a role sees the same sentence as on every other page, and no block. */
async function NoRole() {
  return (await readRole()) === null ? <NoAccessBody /> : null;
}

function Block({
  id,
  title,
  href,
  link,
  children,
}: {
  id: string;
  title: string;
  /** The page the block is a part of; the lari cards link each to its own rate. */
  href?: string;
  link?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title} data-testid={`today-${id}`} className="flex min-w-0 flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="section-title min-w-0 flex-1">{title}</h2>
        {href ? (
          <Link href={href} data-testid={`today-${id}-link`} className="inline-flex min-h-11 shrink-0 items-center text-sm font-medium text-primary underline-offset-2 hover:underline">
            {link} →
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------- block 2: the lari

async function LariBlock() {
  const loaded = await storedSeries();
  if (loaded.kind === "no-role") return null;
  const now = new Date();
  const today = tbilisiDay(now);
  const cards = LARI_CARDS.flatMap(({ id, name }) => {
    const series = loaded.series.get(id);
    const card = series ? lariCard(series.points, today) : null;
    return series && card ? [{ id, name, row: series.row, ...card }] : [];
  });
  if (!cards.length) return null;
  return (
    <Block id="lari" title="The lari">
      <ul className="grid gap-3 sm:grid-cols-3">
        {cards.map((c) => (
          <li key={c.id} className={CARD} data-testid="lari-card">
            <h3 className="text-sm font-semibold text-ink-2">
              <Link href={`/series/${c.id}`} className="inline-flex min-h-11 items-center decoration-primary/60 underline-offset-2 hover:underline sm:min-h-0">
                {c.name}
              </Link>
            </h3>
            <p className="flex items-baseline gap-1.5">
              <span className="font-serif text-2xl leading-tight font-semibold tabular-nums" data-testid="lari-rate">{c.rate}</span>
              <span className="text-sm text-muted-foreground">lari</span>
            </p>
            {c.change ? (
              <p className="tabular-nums" data-testid="lari-change">
                {c.change.words}
                {c.change.amount ? ` ${c.change.amount} (${c.change.pct})` : null}
              </p>
            ) : null}
            {/* no coloured dot: a dearer dollar is neither good nor bad news here */}
            <Sparkline points={c.line} neutral />
            <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
              <span>
                Applies from <time dateTime={c.date}>{formatDate(c.date)}</time>
              </span>
              {isStale(c.date, easternDate(now), c.row.stale_after_business_days) ? <Badge variant="warn">stale</Badge> : null}
            </p>
            <p className="text-xs text-muted-foreground">{c.row.credit_line}</p>
          </li>
        ))}
      </ul>
    </Block>
  );
}

// ---------------------------------------------------------------- block 3: the main story

async function StoryBlock() {
  const supabase = await createClient();
  const now = new Date();
  const [role, digest] = await Promise.all([readRole(), newestDigest()]);
  // the Digest is the owner's: for anyone else there is nothing to read, and the block is left out
  if (role === null || (!digest && role !== "owner")) return null;
  if (!digest) {
    return (
      <Block id="story" title="Main story" href="/markets/digest" link="Full digest">
        <NoData>No digest yet today.</NoData>
      </Block>
    );
  }
  const cause = storyCause(digest);
  // the picture stands with the stored news item; a story without one is a headline alone, never a stand-in
  const cited = cause ? await loadNewsItem(supabase, cause.link).catch(() => null) : null;
  const picture = cited?.image_url && isAllowedImage(cited.image_url) ? cited : null;
  return (
    <Block id="story" title="Main story" href="/markets/digest" link="Full digest">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          {writtenToday(digest, now) ? null : <NotToday block="story" />}
          <h3 className="font-serif text-[30px] leading-tight font-semibold text-balance lg:text-[36px]" data-testid="today-story-headline">
            {digestHeadline(digest)}
          </h3>
          {digest.body.market_read ? (
            <p className="max-w-3xl leading-relaxed" data-testid="today-story-text">
              {trueMinus(firstTwoSentences(digest.body.market_read.text))}
            </p>
          ) : null}
          <DigestDates digest={digest} />
        </div>
        {picture ? (
          <StoryPicture src={picture.image_url!}>
            <OtherSite link={picture.link}>{picture.title}</OtherSite> · {picture.publisher}
          </StoryPicture>
        ) : null}
      </div>
    </Block>
  );
}

/** Above what a digest of an earlier day says (AC-2309). */
function NotToday({ block }: { block: "story" | "points" }) {
  return (
    <p className="flex flex-wrap items-center gap-2 text-ink-2" data-testid={`today-${block}-stale`}>
      <Badge variant="warn">No digest yet today</Badge>
      The latest one is shown.
    </p>
  );
}

/** A title from another site: plain text always, a link only when its stored address is a whole https one (AC-2324). */
function OtherSite({ link, children }: { link: string; children: React.ReactNode }) {
  const href = wholeHttps(link);
  if (!href) return <span className="font-medium text-foreground">{children}</span>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium text-foreground decoration-primary/60 underline-offset-2 hover:underline">
      {children}
    </a>
  );
}

// ---------------------------------------------------------------- block 5: the watchlist's movers

/** Enough days for a ticker's last two closes; one without a close in them is stale and takes no part anyway. */
const MOVERS_WINDOW_DAYS = 45;

async function MoversBlock() {
  // the watchlists are the owner's: for anyone else nothing is read at all
  if ((await readRole()) !== "owner") return null;
  const supabase = await createClient();
  const now = new Date();
  const symbols = await loadWatchedSymbols(supabase);
  if (!symbols.length) return null;
  const loaded = await loadMany(supabase, [{ ids: symbols, since: daysBefore(now, MOVERS_WINDOW_DAYS) }]);
  if (loaded.kind === "no-role") return null;
  const { up, down } = biggestMoves(
    [...loaded.series.values()].map(({ row, points }) => ({
      symbol: row.id,
      name: row.title,
      fundFamily: row.fund_family ?? null,
      staleAfter: row.stale_after_business_days,
      currency: row.currency ?? "USD",
      isIndex: row.instrument_type === "INDEX",
      points,
    })),
    now,
  );
  if (!up && !down) return null;
  const news = await loadNewsSince(supabase, daysBefore(now, HEADLINE_DAYS)).catch(() => []);
  const card = (side: "up" | "down", m: Mover | null) => {
    if (!m) return null;
    const headline = headlineFor(m, news, now);
    return (
      <li className={CARD} data-testid={`mover-${side}`} data-symbol={m.symbol}>
        <h3 className="text-sm font-semibold text-ink-2">{side === "up" ? "Biggest rise" : "Biggest fall"}</h3>
        <p className="flex flex-wrap items-baseline gap-x-2">
          <Link href={companyHref(m.symbol)} className="inline-flex min-h-11 items-center text-lg font-semibold decoration-primary/60 underline-offset-2 hover:underline sm:min-h-0">
            {m.symbol}
          </Link>
          <span className="min-w-0 text-sm text-muted-foreground" data-testid="mover-name">{m.name}</span>
        </p>
        <p className="flex flex-wrap items-center gap-2 tabular-nums">
          <Badge variant={signOf(m.pct) === 1 ? "up" : "down"} className="text-sm" data-testid="mover-pct">{signedPct(m.pct)}</Badge>
          <span data-testid="mover-close">
            {m.isIndex ? m.close.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : localMoney(m.close, m.currency ?? "USD")}
          </span>
        </p>
        <p className="text-xs text-muted-foreground">
          Close of <time dateTime={m.date}>{formatDate(m.date)}</time>
        </p>
        {headline ? (
          <p className="mt-1 border-t pt-2" data-testid="mover-headline">
            <OtherSite link={headline.link}>{headline.title}</OtherSite>
            <span className="block text-xs text-muted-foreground">
              {headline.publisher} · <time dateTime={headline.published_at} title={formatDate(headline.published_at.slice(0, 10))}>{timeAgo(headline.published_at, now)}</time>
            </span>
          </p>
        ) : null}
      </li>
    );
  };
  return (
    <Block id="movers" title="Your watchlist's movers" href="/portfolio" link="Watchlist">
      <ul className="grid gap-3 sm:grid-cols-2">
        {card("up", up)}
        {card("down", down)}
      </ul>
    </Block>
  );
}

// ---------------------------------------------------------------- block 6: from the digest

async function PointsBlock() {
  const digest = await newestDigest();
  // none to read: the main story above says so to the owner, and this block is left out
  if (!digest) return null;
  const today = writtenToday(digest, new Date());
  const points = digestPoints(digest);
  // the tone is the stored judgement of the headline a point cites; a point that cites none has none
  const cited = points.flatMap((p) => (p.cites ? [p.cites] : []));
  const tones = await loadSentiment(await createClient(), cited).catch(() => new Map());
  return (
    <Block id="points" title="From the digest" href="/markets/digest" link="Full digest">
      {today ? null : (
        <>
          <NotToday block="points" />
          <DigestDates digest={digest} />
        </>
      )}
      <ul className="grid gap-3 sm:grid-cols-2">
        {points.map((p) => {
          const tone = p.cites ? tones.get(p.cites) : undefined;
          return (
            <li key={p.section} className={CARD} data-testid="digest-point">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h3 className="text-sm font-semibold text-ink-2">{p.title}</h3>
                {tone ? <SentimentChip judgement={tone} /> : null}
              </div>
              <p className="leading-relaxed">{p.text}</p>
            </li>
          );
        })}
      </ul>
      {digest.body.watch_next ? <WatchNext text={digest.body.watch_next} /> : null}
      <AiNote />
    </Block>
  );
}

// ---------------------------------------------------------------- block 7: how the markets compare

async function CompareBlock() {
  const loaded = await storedSeries();
  if (loaded.kind === "no-role") return null;
  const now = new Date();
  const funds = COMPARE_FUNDS.map(({ id }) => {
    const series = loaded.series.get(id);
    return { id, fund: series?.row.title ?? id, row: series?.row ?? null, points: series?.points ?? [] };
  });
  // nothing stored, or nothing this reader may read: no block, and no empty frame
  if (!funds.some((f) => f.points.length)) return null;
  const late = funds.filter((f) => f.row && f.points.length && isStale(f.points.at(-1)!.date, easternDate(now), f.row.stale_after_business_days));
  const credits = [...new Set(funds.flatMap((f) => (f.row && f.points.length ? [f.row.credit_line] : [])))];
  const newest = funds.map((f) => f.points.at(-1)?.date ?? "").reduce((a, b) => (b > a ? b : a));
  return (
    <Block id="compare" title="How the markets compare" href="/markets" link="Overview">
      <CompareChart funds={funds.map(({ id, fund, points }) => ({ id, fund, points }))} />
      {late.map((f) => (
        <p key={f.id} className="flex items-center gap-2 text-sm text-muted-foreground" data-testid="compare-stale">
          <Badge variant="warn">stale</Badge>
          {f.id}: last close {formatDate(f.points.at(-1)!.date)}
        </p>
      ))}
      <p className="text-xs text-muted-foreground">
        Closes to {formatDate(newest)}. {credits.join(" · ")}
      </p>
    </Block>
  );
}

// ---------------------------------------------------------------- block 8: policy rates and inflation

async function RatesBlock() {
  const loaded = await storedSeries();
  if (loaded.kind === "no-role") return null;
  const { charts, credits } = policyRates(loaded.series, new Date(), loaded.role);
  if (!charts.length) return null;
  const card = ({ id, title, lines, rows, latest, note }: RateChart) => (
    <div key={id} className={`${CARD} gap-3 ${id === "rates" ? "lg:col-span-2" : ""}`} data-chart-of={id}>
      <h3 className="text-sm font-semibold text-ink-2">{title}</h3>
      <LinesChart data={rows} xKey="date" xFormat="date" lines={lines} unitSymbol="%" />
      <ul className="flex flex-col gap-1 text-sm text-muted-foreground tabular-nums">
        {latest.map((l) => (
          <li key={l.name} data-testid="rates-latest">
            {l.name}: <span className="font-medium text-foreground">{l.value}</span>, <time dateTime={l.date}>{formatDate(l.date)}</time>{" "}
            {l.stale ? <Badge variant="warn">stale</Badge> : null}
          </li>
        ))}
      </ul>
      {note ? <p className="text-sm text-muted-foreground" data-testid="rates-note">{note}</p> : null}
    </div>
  );
  return (
    <Block id="rates" title="Policy rates and inflation" href="/economy/georgia" link="Economy">
      <div className="grid gap-3 lg:grid-cols-2">{charts.map(card)}</div>
      <p className="text-xs text-muted-foreground">Five years. {credits.join(" · ")}</p>
    </Block>
  );
}

// ---------------------------------------------------------------- block 9: the newsletter and the Radar

async function NewsletterBlock() {
  // the issues are the owner's: for anyone else nothing is read at all
  if ((await readRole()) !== "owner") return null;
  const [issue] = await loadIssues(await createClient(), "regulatory", 1).catch(() => []);
  if (!issue) return null;
  const { path } = ISSUE_PLACES.regulatory;
  const period = periodText(issue.periodStart, issue.periodEnd);
  return (
    <Block id="newsletter" title="Newsletter" href={path} link="All issues">
      <div className={CARD}>
        <h3 className="text-lg font-semibold">
          <Link href={`${path}/${issue.id}`} className="inline-flex min-h-11 items-center decoration-primary/60 underline-offset-2 hover:underline sm:min-h-0">
            {issue.title}
          </Link>
        </h3>
        {period ? <p className="text-sm text-muted-foreground">{period}</p> : null}
      </div>
    </Block>
  );
}

async function RadarBlock() {
  const supabase = await createClient();
  const now = new Date();
  const loaded = await loadFeed(supabase, "radar", RADAR_IDS, RADAR_READ);
  if (loaded.kind === "no-role") return null;
  // nothing a viewer may read (every Radar source is owner-only today): the block is left out
  if (!loaded.items.length && loaded.role !== "owner") return null;
  // the Radar page's own naming, labels and order (newest first), with no filter set
  const named = loaded.items.map((it) => ({ ...it, publisher: institution(it.source_id)?.short ?? it.publisher }));
  const { asked, ...state } = parseRadar({});
  const shown = applyRadar(named, state, asked, now).matching.slice(0, RADAR_SHOWN);
  return (
    <Block id="radar" title="Radar" href="/regulatory/radar" link="Radar">
      {shown.length ? (
        <FeedCards items={shown.map((it) => ({ ...it, label: it.theme }))} now={now} label="New regulator publications" pictures={false} />
      ) : (
        <NoData>Nothing on the Radar yet.</NoData>
      )}
      <Updated at={latestSuccess(loaded.sources.values())} />
    </Block>
  );
}

// ---------------------------------------------------------------- the page's last part

async function Footer() {
  if ((await readRole()) === null) return null;
  return (
    <div data-testid="today-footer">
      <SourcesFooter credits={["Every figure on this page is the one on the page it links to, where its source is named"]} fred={false} />
    </div>
  );
}
