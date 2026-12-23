// Today, / (SPEC-0016 REQ-1631): the home page and where login lands. Five blocks, each built from the same stored data
// and the same functions as the page it links to — no number of its own and no new source: the latest digest's top
// three points (lib/load-digest.ts), the portfolio's day change (lib/load-today.ts → lib/portfolio-summary.ts), five
// markets from the Overview's tiles (lib/overview.ts), the Radar's items of today and yesterday, Tbilisi time
// (lib/radar-query.ts), and quick links to every section (lib/nav.ts). Read per request as the logged-in user through
// row-level security, so a reader sees in a block only what the linked page would show them: a viewer gets no
// portfolio block and nothing from a non-shareable source, and a block with nothing readable is left out. Each block
// streams in on its own behind a skeleton (REQ-1606) and says so when it is empty or out of date. No outside call.
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { DigestDates } from "@/app/components/DigestCard";
import FeedCards from "@/app/components/FeedCards";
import KeyFigures from "@/app/components/KeyFigures";
import { NoAccessBody, NoData, PageHeader, SourcesFooter } from "@/app/components/Page";
import { Bone, CardSkeleton, PillsSkeleton, RowsSkeleton, TilesSkeleton } from "@/app/components/Skeleton";
import Updated from "@/app/components/Updated";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";
import { cachedDigests as loadDigests, cachedFeed as loadFeed, cachedLastSuccess as loadLastSuccess, cachedMany as loadMany } from "@/lib/cached";
import { latestSuccess } from "@/lib/load-feed";
import { loadDayChange } from "@/lib/load-today";
import { signOf, signedMoney, signedPct } from "@/lib/money-format";
import { COUNTRY_TABS } from "@/lib/economy/countries";
import { MARKETS_TABS, PORTFOLIO_TABS } from "@/lib/nav";
import { DAILY_WINDOW_DAYS, daysBefore, tileGroups } from "@/lib/overview";
import { institution, RADAR_IDS } from "@/lib/radar-institutions";
import { applyRadar, parseRadar } from "@/lib/radar-query";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";
import {
  digestHeadline,
  digestPoints,
  MARKET_IDS,
  MARKETS_GROUP,
  marketTiles,
  publishedLately,
  RADAR_READ,
  RADAR_SHOWN,
  tbilisiLongDate,
  writtenToday,
} from "@/lib/today";
import { cn } from "@/lib/utils";

const TOP_ROW = "flex flex-col gap-8 lg:flex-row lg:items-start";
const PORTFOLIO_COLUMN = "lg:w-72 lg:shrink-0";

export default function Today() {
  return (
    <main className="flex flex-col gap-8">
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
      <div className={TOP_ROW} data-testid="today-top">
        <Suspense fallback={<CardSkeleton label="digest" className="h-64" />}>
          <DigestBlock />
        </Suspense>
        <Suspense fallback={<CardSkeleton label="portfolio" className={cn("h-28", PORTFOLIO_COLUMN)} />}>
          <PortfolioBlock />
        </Suspense>
      </div>
      <Suspense fallback={<TilesSkeleton count={5} label="markets" />}>
        <MarketsBlock />
      </Suspense>
      <Suspense fallback={<RowsSkeleton rows={4} label="radar" />}>
        <RadarBlock />
      </Suspense>
      <Suspense fallback={<PillsSkeleton count={9} label="quick links" />}>
        <QuickLinks />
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

async function TodayDate() {
  await connection(); // the clock is request-time work
  const now = new Date();
  return (
    <p className="font-serif text-[19px] text-ink-2" data-testid="today-date">
      <time dateTime={now.toISOString()}>{tbilisiLongDate(now)}</time> · Tbilisi time
    </p>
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
  className,
  children,
}: {
  id: string;
  title: string;
  href: string;
  link: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title} data-testid={`today-${id}`} className={cn("flex min-w-0 flex-col gap-3", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="section-title min-w-0 flex-1">{title}</h2>
        <Link href={href} data-testid={`today-${id}-link`} className="inline-flex min-h-11 shrink-0 items-center text-sm font-medium text-primary underline-offset-2 hover:underline">
          {link} →
        </Link>
      </div>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------- 1. the digest

async function DigestBlock() {
  const supabase = await createClient();
  const now = new Date();
  // as the Overview reads its card: the newest good digest, nothing when it cannot be read
  const [role, digests] = await Promise.all([readRole(), loadDigests(supabase, 1).catch(() => [])]);
  const digest = digests[0] ?? null;
  // the Digest is the owner's: for anyone else there is nothing to read, and the block is left out
  if (role === null || (!digest && role !== "owner")) return null;
  return (
    <Block id="digest" title="Digest" href="/markets/digest" link="Full digest" className="flex-1">
      {digest ? (
        <div className="flex flex-col gap-3">
          {writtenToday(digest, now) ? null : (
            <p className="flex flex-wrap items-center gap-2 text-sm text-ink-2" data-testid="today-digest-stale">
              <Badge variant="warn">No digest yet today</Badge>
              The latest one is shown.
            </p>
          )}
          <h3 className="font-serif text-xl leading-snug font-semibold text-balance sm:text-2xl" data-testid="today-digest-headline">
            {digestHeadline(digest)}
          </h3>
          <DigestDates digest={digest} />
          <ol className="flex flex-col divide-y border-y" data-testid="today-digest-points">
            {digestPoints(digest).map((p) => (
              <li key={p.key} className="flex flex-col gap-1 py-3 sm:flex-row sm:gap-4">
                <span className="shrink-0 text-xs font-semibold tracking-wider text-muted-foreground uppercase sm:w-28 sm:pt-0.5">{p.title}</span>
                <span className="text-sm leading-relaxed text-foreground/85">{p.text}</span>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <NoData>No digest yet today.</NoData>
      )}
    </Block>
  );
}

// ---------------------------------------------------------------- 2. the portfolio's day change

async function PortfolioBlock() {
  const supabase = await createClient();
  const now = new Date();
  const data = await loadDayChange(supabase, now);
  // owner only (a viewer or an account without a role reads nothing of it); nor before the schema is switched on
  // nor when the owner has flagged no portfolio "Show on Today" (owner, 2026-12-20 — PLAN-0003 T24): the block is
  // left out and the Digest beside it takes the full width
  if (data.kind !== "ok") return null;
  const { selected, summary, totals } = data;
  const priced = summary.holdings.some((h) => h.marketValue !== null);
  const sign = signOf(totals.dayChange);
  return (
    <Block id="portfolio" title="Portfolio" href={`/portfolio/portfolios?p=${selected.id}`} link="Portfolios" className={PORTFOLIO_COLUMN}>
      {!data.lots ? (
        <NoData>No holdings yet in {selected.name}.</NoData>
      ) : !priced ? (
        <NoData>Prices for {selected.name} have not been loaded yet.</NoData>
      ) : (
        <div className="flex min-w-0 flex-col gap-0.5 border-t border-t-[var(--rule-strong)] pt-2 dark:rounded-panel dark:border dark:bg-card dark:p-3">
          <span className="text-xs font-semibold text-ink-2 dark:text-ink-3">Day change</span>
          <span
            data-testid="today-day-change"
            className={cn(
              "font-serif text-[34px] leading-tight font-semibold tracking-tight whitespace-nowrap tabular-nums",
              sign === 1 ? "text-[var(--up)]" : sign === -1 ? "text-[var(--down-text)]" : "",
            )}
          >
            {signedMoney(totals.dayChange)}
          </span>
          <span className="text-xs text-ink-2 tabular-nums" data-testid="today-day-change-pct">
            {signedPct(totals.dayChangePct)}
          </span>
          <span className="mt-1 text-xs text-ink-3">
            {selected.name}
            {data.latestDate ? <> · close of {formatDate(data.latestDate)}</> : null}
          </span>
          {summary.unpriced.length ? (
            <span className="text-xs text-ink-3">
              Not in the total until their prices{data.noRate.length ? " or exchange rates" : ""} arrive: {summary.unpriced.join(", ")}.
            </span>
          ) : null}
        </div>
      )}
    </Block>
  );
}

// ---------------------------------------------------------------- 3. five markets

async function MarketsBlock() {
  const supabase = await createClient();
  const now = new Date();
  const [loaded, pricesAt] = await Promise.all([
    // the Overview's own window for its daily series, so a tile's changes are the Overview's
    loadMany(supabase, [{ ids: MARKET_IDS, since: daysBefore(now, DAILY_WINDOW_DAYS) }]),
    loadLastSuccess(supabase, ["yahoo", "fred"]).catch(() => null),
  ]);
  if (loaded.kind === "no-role") return null;
  const tiles = marketTiles(tileGroups(loaded.series, loaded.role, now, [MARKETS_GROUP]));
  const readable = tiles.some((t) => t.value !== null);
  // nothing a viewer may read (every market's source is owner-only): the block is left out
  if (!readable && loaded.role !== "owner") return null;
  return (
    <Block id="markets" title="Markets" href="/markets" link="Overview">
      {readable ? (
        <>
          {/* dark on a phone: one column — the boxed tile in the mono face is too narrow for "+$1.23 (+0.45%)" */}
          <KeyFigures label="Five markets" tiles={tiles} columns="grid-cols-2 dark:max-sm:grid-cols-1 sm:grid-cols-3 lg:grid-cols-5" stale />
          <Updated at={pricesAt} what="Prices updated" />
        </>
      ) : (
        <NoData>No market prices have been loaded yet.</NoData>
      )}
    </Block>
  );
}

// ---------------------------------------------------------------- 4. the Radar, today and yesterday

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
  const lately = publishedLately(applyRadar(named, state, asked, now).matching, now);
  const shown = lately.slice(0, RADAR_SHOWN);
  return (
    <Block id="radar" title="Radar" href="/regulatory/radar" link="Radar">
      <p className="-mt-2 text-xs text-muted-foreground">Published today or yesterday, Tbilisi time.</p>
      {shown.length ? (
        <>
          <FeedCards items={shown.map((it) => ({ ...it, label: it.theme }))} now={now} label="New regulator publications" pictures={false} />
          {lately.length > shown.length ? (
            <p className="text-sm text-muted-foreground tabular-nums" data-testid="today-radar-more">
              {lately.length === RADAR_READ ? "More" : `${lately.length - shown.length} more`} on the Radar.
            </p>
          ) : null}
        </>
      ) : (
        <NoData>Nothing new on the Radar today or yesterday.</NoData>
      )}
      <Updated at={latestSuccess(loaded.sources.values())} />
    </Block>
  );
}

// ---------------------------------------------------------------- 5. quick links

const PILL =
  "inline-flex min-h-11 items-center rounded-full border bg-card px-3.5 text-sm whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground";
/** Pages only the owner can read: a viewer's list leaves them out, as their blocks are left out above. */
const OWNER_ONLY = new Set<string>(["/markets/digest", ...PORTFOLIO_TABS.map(([href]) => href)]);

async function QuickLinks() {
  const role = await readRole();
  if (role === null) return null;
  const groups: { title: string; tabs: readonly (readonly [string, string])[] }[] = [
    { title: "Markets", tabs: MARKETS_TABS },
    { title: "Economy", tabs: COUNTRY_TABS },
    { title: "Portfolio", tabs: PORTFOLIO_TABS },
  ]
    .map((g) => ({ title: g.title, tabs: g.tabs.filter(([href]) => role === "owner" || !OWNER_ONLY.has(href)) }))
    .filter((g) => g.tabs.length > 0);
  return (
    <>
      <nav aria-label="Quick links" data-testid="today-links" className="flex flex-col gap-3">
        <h2 className="section-title">Quick links</h2>
        {groups.map((g) => (
          <div key={g.title} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
            <span className="shrink-0 text-xs font-semibold tracking-wider text-muted-foreground uppercase sm:w-20">{g.title}</span>
            <ul className="flex flex-wrap gap-2">
              {g.tabs.map(([href, label]) => (
                <li key={href}>
                  <Link href={href} className={PILL}>
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <SourcesFooter credits={["Every figure on this page is the one on the page it links to, where its source is named"]} fred={false} />
    </>
  );
}
