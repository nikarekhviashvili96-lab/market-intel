// Today, / (SPEC-0023 as reopened on 2026-12-26; before it SPEC-0016 REQ-1631): the home page and where login lands, in
// the layout of the owner's order of 2026-12-26 (design/OWNER-ORDER-2026-12-26.md): "Title: the date; the three cities'
// times on the right. Row 1: main story two thirds, the lari one third, as three rows (name, change in words, small
// line, rate). Row 2: watchlist's movers one third, how the markets compare two thirds. Row 3: new from regulators,
// two columns. The blocks of the second pull request follow in the same card style." Those are "From the digest",
// policy rates and inflation and the newsletter card. On a phone: one column in the same order. Sources stand in one
// small line at the end, built for the reader. "Market mood" waits for the owner's look at its test (PLAN-0008 T11):
// the page holds no place for it. Read per request as the logged-in user through row-level security, so a reader sees
// in a block only what the page it links to would show them, and a block with nothing readable is left out: a viewer
// gets nothing of the digest, the watchlist or a source that is not shared. Each block streams in on its own behind a
// skeleton (SPEC-0016 REQ-1606). No outside call and no model call.
import Link from "next/link";
import { connection } from "next/server";
import { cache, Suspense } from "react";
import { AccountLinks } from "@/app/components/AppNav";
import { CARD_ROWS, CardBlock } from "@/app/components/CardBlock";
import CompareChart from "@/app/components/CompareChart";
import { AiNote, DigestDates, WatchNext } from "@/app/components/DigestCard";
import { LinesChart } from "@/app/components/lazy-charts";
import { SourceLogo } from "@/app/components/Logo";
import { NoData } from "@/app/components/Page";
import { NoAccessCard } from "@/app/components/SectionCard";
import { ThemeTag } from "@/app/components/RadarFilters";
import { Bone, CardSkeleton, RowsSkeleton } from "@/app/components/Skeleton";
import SentimentChip from "@/app/components/SentimentChip";
import Sparkline from "@/app/components/Sparkline";
import StoryPicture from "@/app/components/StoryPicture";
import Updated from "@/app/components/Updated";
import { Badge } from "@/components/ui/badge";
import { easternDate, isStale } from "@/lib/business-days";
import { badgeOf, tickerTone } from "@/lib/change-tone";
import {
  cachedDigests as loadDigests,
  cachedFeed as loadFeed,
  cachedMany as loadMany,
  cachedManyInOneAnswer as loadManyInOneAnswer,
  cachedNewsItem as loadNewsItem,
  cachedNewsSince as loadNewsSince,
  cachedPictureStories as loadPictureStories,
  cachedWatchedSymbols as loadWatchedSymbols,
} from "@/lib/cached";
import { companyHref } from "@/lib/company/format";
import { COMPARE_FUNDS } from "@/lib/compare-funds";
import { formatDate, timeAgo, trueMinus } from "@/lib/format";
import { localMoney } from "@/lib/fx";
import { ISSUE_PLACES, loadIssues, periodText } from "@/lib/issues";
import { LARI_CARDS, lariCard } from "@/lib/lari";
import { loadSentiment } from "@/lib/load-digest";
import { latestSuccess } from "@/lib/load-feed";
import { firstTwoSentences, storyCause, wholeHttps } from "@/lib/main-story";
import { marketWord } from "@/lib/market-hours";
import { withoutAdverts } from "@/lib/news-adverts";
import { newsTopic } from "@/lib/news-topic";
import { signedPct, signOf } from "@/lib/money-format";
import { biggestMoves, HEADLINE_DAYS, headlineFor, type Mover } from "@/lib/movers";
import { DAILY_WINDOW_DAYS, daysBefore } from "@/lib/overview";
import { policyRates, RATE_IDS, ratesSince, type RateChart } from "@/lib/policy-rates";
import { FRED_API_NOTICE, FRED_TERMS_URL, TERMS_ACCEPTANCE } from "@/lib/registry";
import { institution, publisherDomain, RADAR_IDS } from "@/lib/radar-institutions";
import { applyRadar, parseRadar } from "@/lib/radar-query";
import { roleAnswer } from "@/lib/role";
import { shownTitle } from "@/lib/shown-title";
import { isOwnPicture } from "@/lib/story-picture";
import { createClient } from "@/lib/supabase/server";
import { creditsOf, largePhoto, photoOfDay, photoTopic } from "@/lib/topic-photo";
import { cityTimes, digestHeadline, digestPoints, RADAR_READ, RADAR_SHOWN, tbilisiDay, tbilisiLongDate, todayCredits, writtenToday } from "@/lib/today";

/** A row of two cards on a computer, two thirds and one third; one column on a phone. A card whose neighbour is left
 *  out takes the whole row, and a row with no card at all takes no room. */
const ROW = "flex flex-col gap-[var(--card-gap)] empty:hidden lg:flex-row lg:items-stretch";
const TWO_THIRDS = "min-w-0 lg:flex-[1_1_calc((100%_-_var(--card-gap))_*_2_/_3)]";
const ONE_THIRD = "min-w-0 lg:flex-[1_1_calc((100%_-_var(--card-gap))_/_3)]";
/** A link that stands alone: a 44 px target on a phone (SPEC-0023 AC-2322). */
const TARGET = "inline-flex min-h-11 min-w-11 items-center sm:min-h-0 sm:min-w-0";

export default function Today() {
  return (
    <main className="flex flex-col gap-[var(--card-gap)]">
      {/* the frame first (REQ-1606): the page's name is in the first bytes; the date needs the clock, so it follows at
          once. The title a reader sees is the date (the order: "Title: the date"); "Today" stays the page's name for a
          screen reader (SPEC-0023 section 10a, "The word Today"). */}
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <h1 className="sr-only">Today</h1>
        <Suspense fallback={<Bone className="h-8 w-72" />}>
          <TodayDate />
        </Suspense>
      </header>
      <Suspense fallback={null}>
        <NoRole />
      </Suspense>
      <div className={ROW}>
        <Suspense fallback={<div className={TWO_THIRDS}><CardSkeleton label="main story" className="h-64" /></div>}>
          <StoryBlock />
        </Suspense>
        <Suspense fallback={<div className={ONE_THIRD}><CardSkeleton label="exchange rates" className="h-64" /></div>}>
          <LariBlock />
        </Suspense>
      </div>
      <div className={ROW}>
        <Suspense fallback={<div className={ONE_THIRD}><CardSkeleton label="movers" className="h-96" /></div>}>
          <MoversBlock />
        </Suspense>
        <Suspense fallback={<div className={TWO_THIRDS}><CardSkeleton label="chart" className="h-96" /></div>}>
          <CompareBlock />
        </Suspense>
      </div>
      <Suspense fallback={<RowsSkeleton rows={3} label="radar" />}>
        <RadarBlock />
      </Suspense>
      <Suspense fallback={<CardSkeleton label="short points" className="h-64" />}>
        <PointsBlock />
      </Suspense>
      <Suspense fallback={<CardSkeleton label="inflation" className="h-96" />}>
        <RatesBlock />
      </Suspense>
      {/* no skeleton: its label would name the owner's page to a reader who has none */}
      <Suspense fallback={null}>
        <NewsletterBlock />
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

/** The stored series of the lari card, the comparison chart and the rate charts, asked once per request: the first two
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
    <>
      <p className="type-page-title min-w-0 break-words" data-testid="today-date">
        <time dateTime={now.toISOString()}>{tbilisiLongDate(now)}</time>
      </p>
      {/* the moment the page was made: the times do not tick. "open" and "closed" only from the kept calendar */}
      <div data-testid="page-title-right" className="min-w-0">
        <ul aria-label="Time now" className="type-body flex flex-wrap gap-x-4 gap-y-1 text-ink-2" data-testid="today-times">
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
    </>
  );
}

/** An account without a role sees the same sentence as on every other page, and no block. */
async function NoRole() {
  return (await readRole()) === null ? <NoAccessCard /> : null;
}

/** A block of the page: a card with its title and, at the title's right, the link to the page it is a part of. */
function Block({ id, title, href, link, className, children }: { id: string; title: string; href?: string; link?: string; className?: string; children: React.ReactNode }) {
  return (
    <CardBlock
      title={title}
      data-testid={`today-${id}`}
      className={className}
      action={
        href ? (
          <Link href={href} data-testid={`today-${id}-link`} className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-2 hover:underline">
            {link} →
          </Link>
        ) : undefined
      }
    >
      {children}
    </CardBlock>
  );
}

// ---------------------------------------------------------------- row 1: the main story

/** The main story's picture (D-739): the stored news item its digest cites, when that has a picture of its own — not one
 *  that three stories of its publisher share, which is a logo — and the photo of our library that stands in without one,
 *  or if it does not load: of the topic the cited title shows, else the digest's headline. A read that fails counts as
 *  "no picture of its own". The story itself is chosen before this, by importance. Asked once per request by the picture
 *  and by the page's line of sources. */
const storyPicture = cache(async () => {
  const digest = await newestDigest();
  if (!digest) return null;
  const cause = storyCause(digest);
  const photo = photoOfDay(photoTopic("", newsTopic(cause?.title ?? "") ? cause!.title : digestHeadline(digest)), digest.createdAt);
  if (!cause) return { own: null, photo };
  const supabase = await createClient();
  const cited = await loadNewsItem(supabase, cause.link).catch(() => null);
  const url = cited?.image_url;
  if (!cited || !url) return { own: null, photo };
  // the second read only for a picture that could be shown
  const own = isOwnPicture(url, 1) && isOwnPicture(url, await loadPictureStories(supabase, cited.publisher, url).catch(() => Infinity));
  return { own: own ? { ...cited, image_url: url } : null, photo };
});

/** The story's picture arrives by itself (review C3 of pull request 2): the headline and the text never wait for it. */
async function Picture() {
  const picture = await storyPicture();
  if (!picture) return null;
  const { own, photo } = picture;
  // under our own photo no title and no publisher, which would make it look like the event: only its credit, if it asks for one
  const [credit] = creditsOf([photo]);
  return (
    <StoryPicture
      src={own?.image_url ?? null}
      photo={largePhoto(photo)}
      credit={
        credit ? (
          <>
            Photo: <a href={credit.page} rel="noopener noreferrer" className="underline underline-offset-2">{credit.author}</a>,{" "}
            <a href={credit.licence_url} rel="noopener noreferrer" className="underline underline-offset-2">{credit.licence}</a>, {credit.changes}
          </>
        ) : null
      }
    >
      {own ? (
        <>
          <OtherSite link={own.link}>{shownTitle(own.title, own.publisher)}</OtherSite> · {own.publisher}
        </>
      ) : null}
    </StoryPicture>
  );
}

/** While the picture's item is read: a box of the picture's own size and place, so nothing moves when it arrives. */
function PictureWaiting() {
  return (
    <div className="flex w-full max-w-96 shrink-0 flex-col gap-2 sm:w-64 xl:w-72" data-testid="today-story-picture-waiting">
      <Bone className="aspect-video w-full rounded-panel" />
      <Bone className="h-4 w-2/3" />
    </div>
  );
}

async function StoryBlock() {
  const [role, digest] = await Promise.all([readRole(), newestDigest()]);
  const now = new Date(); // after the request's own reads: the clock is request-time work
  // the Digest is the owner's: for anyone else there is nothing to read, and the block is left out
  if (role === null || (!digest && role !== "owner")) return null;
  if (!digest) {
    return (
      <Block id="story" title="Main story" href="/markets/digest" link="Full digest" className={TWO_THIRDS}>
        <NoData>No digest yet today.</NoData>
      </Block>
    );
  }
  return (
    <Block id="story" title="Main story" href="/markets/digest" link="Full digest" className={TWO_THIRDS}>
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          {writtenToday(digest, now) ? null : <NotToday block="story" />}
          {/* the page's one main element: 34/700 at every width, and no other text as large (the order; AC-2302) */}
          <h3 className="type-headline text-balance" data-testid="today-story-headline">
            {digestHeadline(digest)}
          </h3>
          {digest.body.market_read ? (
            <p className="type-body max-w-3xl text-ink-2" data-testid="today-story-text">
              {trueMinus(firstTwoSentences(digest.body.market_read.text))}
            </p>
          ) : null}
          <DigestDates digest={digest} />
        </div>
        {/* the cited item's own picture, or a calm photo for the story's topic (D-739) */}
        <Suspense fallback={<PictureWaiting />}>
          <Picture />
        </Suspense>
      </div>
    </Block>
  );
}

/** Above what a digest of an earlier day says (AC-2309). */
function NotToday({ block }: { block: "story" | "points" }) {
  return (
    <p className="type-body flex flex-wrap items-center gap-2 text-ink-2" data-testid={`today-${block}-stale`}>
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
    <a href={href} target="_blank" rel="noopener noreferrer" className={`${TARGET} font-medium text-foreground decoration-primary/60 underline-offset-2 hover:underline`}>
      {children}
    </a>
  );
}

// ---------------------------------------------------------------- row 1: the lari

async function LariBlock() {
  const loaded = await storedSeries();
  if (loaded.kind === "no-role") return null;
  const now = new Date();
  const today = tbilisiDay(now);
  const rows = LARI_CARDS.flatMap(({ id, name }) => {
    const series = loaded.series.get(id);
    const card = series ? lariCard(series.points, today) : null;
    return series && card ? [{ id, name, row: series.row, ...card }] : [];
  });
  if (!rows.length) return null;
  // one card of three rows: name, change in words, small line, rate. Neutral grey, no green and no red: "an exchange
  // rate is neutral grey with its sign, because higher is not better there" — the sign is in the words.
  return (
    <Block id="lari" title="The lari" className={ONE_THIRD}>
      <ul className={CARD_ROWS}>
        {rows.map((c) => (
          <li key={c.id} className="flex flex-col gap-1" data-testid="lari-card">
            <div className="grid grid-cols-[minmax(0,1fr)_4rem_auto] items-center gap-3">
              <div className="flex min-w-0 flex-col">
                <h3 className="type-body font-semibold">
                  <Link href={`/series/${c.id}`} className={`${TARGET} decoration-primary/60 underline-offset-2 hover:underline`}>
                    {c.name}
                  </Link>
                </h3>
                {c.change ? (
                  <p className="type-meta text-ink-2 tabular-nums" data-testid="lari-change">
                    {c.change.words}
                    {c.change.amount ? ` ${c.change.amount} (${c.change.pct})` : null}
                  </p>
                ) : null}
              </div>
              {/* no coloured dot: a dearer dollar is neither good nor bad news here */}
              <Sparkline points={c.line} neutral />
              <span className="type-figure tabular-nums" data-testid="lari-rate">{c.rate}</span>
            </div>
            <p className="type-meta flex flex-wrap items-center gap-x-2 text-ink-3">
              <span>
                Lari for one · applies from <time dateTime={c.date}>{formatDate(c.date)}</time>
              </span>
              {isStale(c.date, easternDate(now), c.row.stale_after_business_days) ? <Badge variant="warn">stale</Badge> : null}
            </p>
          </li>
        ))}
      </ul>
    </Block>
  );
}

// ---------------------------------------------------------------- row 2: the watchlist's movers

/** Enough days for a ticker's last two closes; one without a close in them is stale and takes no part anyway. */
const MOVERS_WINDOW_DAYS = 45;

/** The day's biggest rise and fall of the owner's watchlists, asked once per request by the block and by the page's
 *  line of sources. The watchlists are the owner's: for anyone else nothing is read at all. */
const watchlistMovers = cache(async () => {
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
  const credits = [up, down].flatMap((m) => (m ? [loaded.series.get(m.symbol)?.row.credit_line ?? ""] : [])).filter(Boolean);
  return { up, down, credits, now };
});

/** The stored headlines of the last days, for the movers: their window depends on the clock alone, so they are read
 *  beside the movers, not after them (review C4 of pull request 2). The watchlist is the owner's: for anyone else
 *  nothing is read. */
const moversNews = cache(async () => {
  if ((await readRole()) !== "owner") return [];
  return loadNewsSince(await createClient(), daysBefore(new Date(), HEADLINE_DAYS)).then(withoutAdverts, () => []);
});

/** The two movers with the stored headline that names each, or null; asked once per request by the block and by the
 *  page's line of sources. */
const moversWithNews = cache(async () => {
  const [movers, news] = await Promise.all([watchlistMovers(), moversNews()]);
  if (!movers) return null;
  const { up, down, now } = movers;
  return { ...movers, headlines: { up: up ? headlineFor(up, news, now) : null, down: down ? headlineFor(down, news, now) : null } };
});

async function MoversBlock() {
  const movers = await moversWithNews();
  if (!movers) return null;
  const { up, down, now, headlines } = movers;
  const row = (side: "up" | "down", m: Mover | null) => {
    if (!m) return null;
    const headline = headlines[side];
    return (
      <li className="flex min-w-0 flex-col gap-1" data-testid={`mover-${side}`} data-symbol={m.symbol}>
        <h3 className="type-meta text-ink-2">{side === "up" ? "Biggest rise" : "Biggest fall"}</h3>
        <p className="flex flex-wrap items-baseline gap-x-2">
          <Link href={companyHref(m.symbol)} className={`${TARGET} text-lg font-semibold decoration-primary/60 underline-offset-2 hover:underline`}>
            {m.symbol}
          </Link>
          <span className="type-body min-w-0 text-ink-2" data-testid="mover-name">{m.name}</span>
        </p>
        {/* green and red only for the price of a thing one can own (the order's colour rule): an index of the watchlist is grey, with its sign */}
        <p className="type-body flex flex-wrap items-center gap-2 tabular-nums">
          <Badge variant={badgeOf(tickerTone(m.isIndex), signOf(m.pct))} className="text-sm" data-testid="mover-pct" data-tone={tickerTone(m.isIndex)}>{signedPct(m.pct)}</Badge>
          <span data-testid="mover-close">
            {m.isIndex ? m.close.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : localMoney(m.close, m.currency ?? "USD")}
          </span>
        </p>
        <p className="type-meta text-ink-3">
          Close of <time dateTime={m.date}>{formatDate(m.date)}</time>
        </p>
        {headline ? (
          <p className="type-body mt-1" data-testid="mover-headline">
            <OtherSite link={headline.link}>{shownTitle(headline.title, headline.publisher)}</OtherSite>
            <span className="type-meta block text-ink-3">
              {headline.publisher} · <time dateTime={headline.published_at} title={formatDate(headline.published_at.slice(0, 10))}>{timeAgo(headline.published_at, now)}</time>
            </span>
          </p>
        ) : null}
      </li>
    );
  };
  return (
    // beside the taller chart the two rows share the card's height, so no empty area gathers under them
    <Block id="movers" title="Your watchlist's movers" href="/portfolio" link="Watchlist" className={`${ONE_THIRD} lg:flex lg:flex-col`}>
      <ul className={`${CARD_ROWS} lg:flex-1 lg:[&>li]:flex-1`}>
        {row("up", up)}
        {row("down", down)}
      </ul>
    </Block>
  );
}

// ---------------------------------------------------------------- row 2: how the markets compare

/** The funds of the comparison chart as this reader may read them; null when there is nothing to draw. */
async function compareFunds() {
  const loaded = await storedSeries();
  if (loaded.kind === "no-role") return null;
  const funds = COMPARE_FUNDS.map(({ id, word }) => {
    const series = loaded.series.get(id);
    return { id, word, fund: series?.row.title ?? id, row: series?.row ?? null, points: series?.points ?? [] };
  });
  return funds.some((f) => f.points.length) ? funds : null;
}

async function CompareBlock() {
  const funds = await compareFunds();
  // nothing stored, or nothing this reader may read: no block, and no empty frame
  if (!funds) return null;
  const now = new Date();
  const late = funds.filter((f) => f.row && f.points.length && isStale(f.points.at(-1)!.date, easternDate(now), f.row.stale_after_business_days));
  const newest = funds.map((f) => f.points.at(-1)?.date ?? "").reduce((a, b) => (b > a ? b : a));
  return (
    <Block id="compare" title="How the markets compare" href="/markets" link="Overview" className={TWO_THIRDS}>
      <div className="flex flex-col gap-3">
        <CompareChart funds={funds.map(({ id, word, fund, points }) => ({ id, word, fund, points }))} />
        {late.map((f) => (
          <p key={f.id} className="type-body flex items-center gap-2 text-ink-2" data-testid="compare-stale">
            <Badge variant="warn">stale</Badge>
            {f.id}: last close {formatDate(f.points.at(-1)!.date)}
          </p>
        ))}
        <p className="type-meta text-ink-3">Closes to {formatDate(newest)}.</p>
      </div>
    </Block>
  );
}

// ---------------------------------------------------------------- row 3: new from regulators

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
    <Block id="radar" title="New from regulators" href="/regulatory/radar" link="Radar">
      <div className="flex flex-col gap-3">
        {shown.length ? (
          // two columns on a computer (the order: "new from regulators, two columns"), one on a phone
          <ul aria-label="New regulator publications" className="grid gap-x-8 gap-y-4 md:grid-cols-2">
            {shown.map((it) => (
              <li key={it.link} className="flex min-w-0 gap-3">
                <SourceLogo name={it.publisher} domain={publisherDomain(it.publisher)} size={36} className="mt-0.5" />
                <span className="flex min-w-0 flex-col gap-1">
                  {/* a stored address that is not whole https is no link: the title stands as text */}
                  {wholeHttps(it.link) ? (
                    <a href={it.link} target="_blank" rel="noopener noreferrer" className={`${TARGET} type-body font-medium text-foreground decoration-primary/60 underline-offset-2 hover:underline`}>
                      <span className="line-clamp-3">{it.title}</span>
                    </a>
                  ) : (
                    <span className="type-body line-clamp-3 font-medium text-foreground">{it.title}</span>
                  )}
                  <span className="type-meta flex flex-wrap items-center gap-x-2 gap-y-1 text-ink-3">
                    <span className="font-medium text-ink-2">{it.publisher}</span>
                    {it.theme ? <ThemeTag theme={it.theme} /> : null}
                    <time dateTime={it.published_at} title={formatDate(it.published_at.slice(0, 10))}>
                      {timeAgo(it.published_at, now)}
                    </time>
                  </span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <NoData>Nothing on the Radar yet.</NoData>
        )}
        <Updated at={latestSuccess(loaded.sources.values())} />
      </div>
    </Block>
  );
}

// ---------------------------------------------------------------- then: from the digest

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
      <div className="flex flex-col gap-4">
        {today ? null : (
          <>
            <NotToday block="points" />
            <DigestDates digest={digest} />
          </>
        )}
        <ul className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
          {points.map((p) => {
            const tone = p.cites ? tones.get(p.cites) : undefined;
            return (
              <li key={p.section} className="flex min-w-0 flex-col gap-1" data-testid="digest-point">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <h3 className="type-body font-semibold">{p.title}</h3>
                  {tone ? <SentimentChip judgement={tone} /> : null}
                </div>
                <p className="type-body text-ink-2">{p.text}</p>
              </li>
            );
          })}
        </ul>
        {digest.body.watch_next ? <WatchNext text={digest.body.watch_next} /> : null}
        <AiNote />
      </div>
    </Block>
  );
}

// ---------------------------------------------------------------- then: policy rates and inflation

const RATE_COLUMNS = ["", "", "lg:grid-cols-2", "lg:grid-cols-3"];

async function RatesBlock() {
  const loaded = await storedSeries();
  if (loaded.kind === "no-role") return null;
  const { charts } = policyRates(loaded.series, new Date(), loaded.role);
  if (!charts.length) return null;
  // neutral grey: a rate or an inflation figure takes no green and no red, whatever its sign (the order's colour rule)
  const chart = ({ id, title, lines, rows, latest, note }: RateChart) => (
    <div key={id} className="flex min-w-0 flex-col gap-3" data-chart-of={id}>
      <h3 className="type-body font-semibold">{title}</h3>
      {/* two or three charts share the row from 1024 px: each is as narrow as a phone's, so it gets a phone's dates */}
      <LinesChart data={rows} xKey="date" xFormat="date" lines={lines} unitSymbol="%" narrow={charts.length > 1} />
      <ul className="type-body flex flex-col gap-1 text-ink-2 tabular-nums">
        {latest.map((l) => (
          <li key={l.name} data-testid="rates-latest">
            {l.name}: <span className="font-medium text-foreground">{l.value}</span>, <time dateTime={l.date}>{formatDate(l.date)}</time>{" "}
            {l.stale ? <Badge variant="warn">stale</Badge> : null}
          </li>
        ))}
      </ul>
      {note ? <p className="type-body text-ink-2" data-testid="rates-note">{note}</p> : null}
    </div>
  );
  return (
    <Block id="rates" title="Policy rates and inflation" href="/economy/georgia" link="Economy">
      <div className="flex flex-col gap-3">
        <div className={`grid gap-x-8 gap-y-6 ${RATE_COLUMNS[charts.length] ?? ""}`}>{charts.map(chart)}</div>
        <p className="type-meta text-ink-3">Each chart covers the last five years.</p>
      </div>
    </Block>
  );
}

// ---------------------------------------------------------------- then: the newsletter

async function NewsletterBlock() {
  // the issues are the owner's: for anyone else nothing is read at all
  if ((await readRole()) !== "owner") return null;
  const [issue] = await loadIssues(await createClient(), "regulatory", 1).catch(() => []);
  if (!issue) return null;
  const { path } = ISSUE_PLACES.regulatory;
  const period = periodText(issue.periodStart, issue.periodEnd);
  return (
    <Block id="newsletter" title="Newsletter" href={path} link="All issues">
      <h3 className="text-lg font-semibold">
        <Link href={`${path}/${issue.id}`} className={`${TARGET} decoration-primary/60 underline-offset-2 hover:underline`}>
          {issue.title}
        </Link>
      </h3>
      {period ? <p className="type-body text-ink-2">{period}</p> : null}
    </Block>
  );
}

// ---------------------------------------------------------------- the page's last part: one small line of sources

/** "Sources go in one small line at the end of the page" (the order). The line is built for the reader: it names the
 *  sources of what this reader is shown and no other, so a viewer's page holds no credit line of a source that is not
 *  shared (SPEC-0023 REQ-2303, AC-2319). */
async function Footer() {
  const role = await readRole();
  if (role === null) return null;
  const [loaded, funds, movers, picture] = await Promise.all([storedSeries(), compareFunds(), moversWithNews(), storyPicture()]);
  const credits: string[] = [];
  let fred = false;
  if (loaded.kind !== "no-role") {
    const today = tbilisiDay(new Date());
    for (const { id } of LARI_CARDS) {
      const series = loaded.series.get(id);
      if (series && lariCard(series.points, today)) credits.push(series.row.credit_line);
    }
    for (const f of funds ?? []) if (f.row && f.points.length) credits.push(f.row.credit_line);
    const rates = policyRates(loaded.series, new Date(), loaded.role);
    credits.push(...rates.credits);
    fred = rates.fred;
  }
  credits.push(...(movers?.credits ?? []));
  // a stored headline under a mover, or the main story's picture with its title: the headlines' source is named too
  const named = todayCredits(credits, Boolean(picture?.own || movers?.headlines.up || movers?.headlines.down));
  return (
    <footer className="type-meta flex flex-col gap-2 text-ink-3 sm:flex-row sm:items-center sm:justify-between" data-testid="today-footer">
      <div className="flex min-w-0 flex-col gap-1">
        <p data-testid="today-sources">{named.length ? named.join(" · ") : "Each block names its source on the page it links to."}</p>
        {/* a series of FRED's is drawn for this reader: its API notice, the acceptance sentence and the Terms of Use, as
            on every other page with FRED data (docs/domain/fred.md; review C1 of pull request 2) */}
        {fred ? (
          <p data-testid="today-fred">
            {FRED_API_NOTICE} {TERMS_ACCEPTANCE}{" "}
            <a href={FRED_TERMS_URL} rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-primary underline underline-offset-2 sm:min-h-0">
              FRED Terms of Use
            </a>
            .
          </p>
        ) : null}
      </div>
      {/* the account's links stood in the old footer too: change the password, sign out */}
      <AccountLinks />
    </footer>
  );
}
