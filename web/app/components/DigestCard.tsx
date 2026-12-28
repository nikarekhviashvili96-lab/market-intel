// SPEC-0008 REQ-805, redesigned 2026-12-11: one digest as a page section — the headline with the data date ("Close of …")
// and when it was written (Tbilisi time); four boxes (Equities · Rates & FX · Commodities · Macro), each with the
// engine's mini tiles and Claude's one or two sentences, a cited cause shown as a small link to its headline; the market
// sentiment box (VIX band gauge, the AI-scored headlines' bar with its counts — no net score since the owner's order of
// 2026-12-28 — and breadth); and "watch next" as a callout. Every number on
// the card is the engine's (ingest/digest_panel.py, stored under body.engine); Claude wrote only the words and the
// sentiment labels. Colour is never the only signal: arrows, signs and written labels carry the same meaning.
import Link from "next/link";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { AssetStrip } from "@/app/components/AssetViews";
import RegenerateButton from "@/app/components/RegenerateButton";
import { CARD } from "@/app/components/CardBlock";
import { badgeOf, digestTone } from "@/lib/change-tone";
import { formatDate, trueMinus } from "@/lib/format";
import {
  SECTION_KEYS,
  SECTION_TITLE,
  tbilisiClock,
  tbilisiTime,
  type Digest,
  type Engine,
  type MiniTile,
  type SectionKey,
  type TopHeadline,
  type VixBand,
} from "@/lib/load-digest";
import { cn } from "@/lib/utils";
import { shownByAddress } from "@/lib/shown-title";

/** "Prices: close of Dec 10, 2026 · news to 16:40 · written Dec 11, 16:42 Tbilisi" (one digest per data date) */
export function DigestDates({ digest }: { digest: Digest }) {
  const e = digest.body.engine;
  const sameDay = (a: string, b: string) => tbilisiTime(a).split(",")[0] === tbilisiTime(b).split(",")[0];
  return (
    <p className="type-meta text-ink-3" data-testid="digest-dates">
      {e.close_date ? <>Prices: close of {formatDate(e.close_date)} · </> : null}
      {e.news_to ? (
        <>
          news to <time dateTime={e.news_to}>{sameDay(e.news_to, digest.createdAt) ? tbilisiClock(e.news_to) : tbilisiTime(e.news_to)}</time> ·{" "}
        </>
      ) : null}
      written <time dateTime={digest.createdAt}>{tbilisiTime(digest.createdAt)}</time> Tbilisi
    </p>
  );
}

export default function DigestCard({
  digest,
  title,
  pageLink,
  owner,
}: {
  digest: Digest;
  title: string;
  /** The link to the digest's own page, /markets/digest (no archive since the owner's order of 2026-12-27). */
  pageLink: boolean;
  owner: boolean;
}) {
  const b = digest.body;
  const e = b.engine;
  return (
    // the card of the owner's order of 2026-12-26; its parts are soft-fill areas, with no box inside the card
    <div data-slot="card" className={`${CARD} flex flex-col gap-4`} data-testid="digest">
      <div className="flex flex-col gap-x-4 gap-y-1 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="type-meta font-medium text-ink-2">{title}</span>
          {/* the digest is stored with hyphens; every text of it is shown with the minus sign U+2212 (DESIGN.md section 3, Figures) */}
          <h2 className="type-card-title text-balance">{trueMinus(b.headline)}</h2>
          <DigestDates digest={digest} />
        </div>
        {pageLink || owner ? (
          <div className="flex shrink-0 flex-wrap items-center gap-x-4 sm:flex-col sm:items-end">
            {pageLink ? (
              <Link href="/markets/digest" className="type-meta inline-flex min-h-11 items-center font-medium text-primary underline-offset-2 hover:underline">
                Full digest
              </Link>
            ) : null}
            {owner ? <RegenerateButton /> : null}
          </div>
        ) : null}
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {SECTION_KEYS.map((k) => (
          <SectionBox key={k} k={k} tiles={e.sections[k] ?? []} text={b.sections[k].text} cause={causeOf(e, b.sections[k].cause_id)} />
        ))}
      </div>
      {b.market_read ? <MarketRead read={b.market_read} engine={e} /> : null}
      <MarketSentiment engine={e} />
      {e.assets?.length ? <AssetStrip assets={e.assets} /> : null}
      <WatchNext text={b.watch_next} />
      <AiNote />
    </div>
  );
}

/** A part inside the digest's card: a soft-fill area, no line of its own ("Every block is a card" — a part of a card
 *  is not a second card). */
export const PART = "min-w-0 rounded-[10px] bg-soft p-3 sm:p-4";
/** A part's small title: 14/600 in the text colour, written as it is (no capitals). */
export const PART_TITLE = "type-body font-semibold";

/** The Overview's "Market read": the short form of the full digest's Our read (SPEC-0008 REQ-814). */
export function MarketRead({ read, engine }: { read: { text: string; cause_id: string | null }; engine: Engine }) {
  const cause = causeOf(engine, read.cause_id);
  return (
    <section aria-label="Market read" data-testid="market-read" className={`${PART} flex flex-col gap-2`}>
      <h3 className={PART_TITLE}>
        Market read <span className="font-normal text-ink-2">— interpretation, not fact</span>
      </h3>
      <p className="type-body italic">{trueMinus(read.text)}</p>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        {cause ? (
          <a href={cause.link} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-6 max-w-full items-baseline gap-1 text-xs text-primary underline-offset-2 hover:underline">
            <span className="shrink-0 text-muted-foreground">Source:</span>
            <span className="truncate">{shownByAddress(cause.title, cause.link)}</span>
          </a>
        ) : (
          <span />
        )}
        <Link href="/markets/digest" className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-2 hover:underline" data-testid="market-read-link">
          Full digest →
        </Link>
      </div>
    </section>
  );
}

export function WatchNext({ text }: { text: string }) {
  return (
    <aside data-testid="watch-next" className={PART}>
      <span className={`${PART_TITLE} block`}>Watch next</span>
      <p className="type-body mt-1">{trueMinus(text)}</p>
    </aside>
  );
}

export function AiNote() {
  return (
    <p className="type-meta text-ink-3">
      Words and sentiment labels by Claude (AI); every number is the engine&apos;s, from the stored data, and each one in the
      text was checked against it before the digest was shown.
    </p>
  );
}

export function causeOf(e: Engine, id: string | null) {
  return id ? (e.causes[id] ?? null) : null;
}

export function SectionBox({
  k,
  tiles,
  text,
  cause,
  withContext = false,
}: {
  k: SectionKey;
  tiles: MiniTile[];
  text: string;
  cause: { title: string; link: string } | null;
  withContext?: boolean;
}) {
  const context = withContext ? tiles.filter((t) => t.context) : [];
  return (
    <section aria-label={SECTION_TITLE[k]} data-testid="digest-section" className={`${PART} flex min-w-0 flex-col gap-3`}>
      <h3 className={PART_TITLE}>{SECTION_TITLE[k]}</h3>
      {tiles.length ? (
        <ul className={cn("grid gap-2", tiles.length === 3 ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2")}>
          {tiles.map((t) => (
            <li key={t.id} className="min-w-0">
              <DigestTile tile={t} section={k} />
            </li>
          ))}
        </ul>
      ) : null}
      {context.length ? (
        <ul className="type-meta flex flex-col gap-1 border-l border-[var(--rule)] pl-3 text-ink-2 tabular-nums" data-testid="digest-context">
          {context.map((t) => (
            <li key={t.id}>
              <span className="font-medium text-foreground/80">{t.id}</span> {trueMinus(t.context ?? "")}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="type-body">{trueMinus(text)}</p>
      {cause ? (
        <a
          href={cause.link}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="digest-cause"
          className="-mt-1 inline-flex min-h-6 max-w-full items-baseline gap-1 text-xs text-primary underline-offset-2 hover:underline"
        >
          <span className="shrink-0 text-muted-foreground">Source:</span>
          <span className="truncate">{shownByAddress(cause.title, cause.link)}</span>
          <span aria-hidden="true">↗</span>
        </a>
      ) : null}
    </section>
  );
}

export function Arrow({ direction }: { direction: "up" | "down" }) {
  return (
    <svg viewBox="0 0 10 10" aria-hidden="true" className="size-2.5 fill-current">
      {direction === "up" ? <path d="M5 1 9.5 8.5H.5z" /> : <path d="M5 9 .5 1.5h9z" />}
    </svg>
  );
}

/** `section`: green and red only where the section holds prices of things one can own (equities, commodities); a yield,
 *  an exchange rate or a macro figure is grey — its arrow and its sign say which way it went (lib/change-tone.ts). */
export function DigestTile({ tile, section }: { tile: MiniTile; section: SectionKey }) {
  const d = tile.direction;
  const tone = digestTone(section);
  return (
    <div data-testid="digest-tile" data-tone={tone} className="flex h-full min-w-0 flex-col gap-1 rounded-md bg-card px-2.5 py-2">
      {/* a long name takes a second line: on a phone nothing shows a cut name's `title` (D-714) */}
      <span className="text-xs break-words text-muted-foreground" title={tile.name}>
        {tile.name}
      </span>
      {/* the engine stores its figures with a hyphen; the page shows the minus sign U+2212 (owner, 2026-12-15) */}
      <span className="text-base leading-tight font-semibold tabular-nums">{trueMinus(tile.value)}</span>
      <span className="flex flex-wrap items-center gap-1">
        {tile.change ? (
          <Badge variant={badgeOf(tone, d === "up" ? 1 : d === "down" ? -1 : 0)} aria-label={`day change ${trueMinus(tile.change)}`}>
            {d === "up" || d === "down" ? <Arrow direction={d} /> : null}
            {trueMinus(tile.change)}
          </Badge>
        ) : tile.previous ? (
          <span className="text-xs text-muted-foreground tabular-nums">prev {trueMinus(tile.previous)}</span>
        ) : null}
        {tile.unusual ? (
          <Badge variant="warn" data-testid="unusual">
            Unusual move
          </Badge>
        ) : null}
        {tile.new ? <Badge variant="outline">New</Badge> : null}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------- market sentiment

// Our convention, labelled on the card; ingest/digest_facts.py vix_band() uses the same edges. The gauge ends at 50.
const VIX_SCALE = 50;
const VIX_BANDS: { band: VixBand; from: number; to: number; tone: string; label: string }[] = [
  { band: "calm", from: 0, to: 15, tone: "bg-up/25", label: "calm < 15" },
  { band: "normal", from: 15, to: 20, tone: "bg-muted-foreground/25", label: "normal 15–20" },
  { band: "elevated", from: 20, to: 30, tone: "bg-warn/30", label: "elevated 20–30" },
  { band: "stress", from: 30, to: VIX_SCALE, tone: "bg-down/30", label: "stress > 30" },
];

export function MarketSentiment({ engine }: { engine: Engine }) {
  const s = engine.sentiment;
  return (
    <section aria-label="Market sentiment" data-testid="market-sentiment" className={`${PART} flex flex-col gap-4`}>
      <h3 className={PART_TITLE}>Market sentiment</h3>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3 lg:gap-6">
        {engine.vix ? <VixGauge level={engine.vix.level_text} band={engine.vix.band} /> : null}
        {s.total ? <NewsBar sentiment={s} /> : null}
        {engine.breadth ? <Breadth b={engine.breadth} /> : null}
      </div>
      {s.top_bullish.length || s.top_bearish.length ? (
        <div className="grid grid-cols-1 gap-4 border-t border-[var(--rule)] pt-4 sm:grid-cols-2">
          <TopList title="Most bullish headlines" items={s.top_bullish} tone="up" />
          <TopList title="Most bearish headlines" items={s.top_bearish} tone="down" />
        </div>
      ) : null}
    </section>
  );
}

function Label({ children }: { children: ReactNode }) {
  return <span className="text-sm font-medium">{children}</span>;
}

function VixGauge({ level, band }: { level: string; band: VixBand }) {
  const value = Number(level.replace(/,/g, ""));
  const at = Math.min(Math.max(value, 0), VIX_SCALE) / VIX_SCALE;
  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="vix-gauge">
      <span className="flex items-baseline justify-between gap-2">
        <Label>VIX</Label>
        <span className="text-sm tabular-nums">
          <span className="text-lg font-semibold">{level}</span> · <span className="font-medium capitalize">{band}</span>
        </span>
      </span>
      <div className="relative pt-1" role="img" aria-label={`VIX ${level}, ${band} band`}>
        <div className="flex h-2.5 overflow-hidden rounded-full">
          {VIX_BANDS.map((x) => (
            <span key={x.band} className={x.tone} style={{ width: `${((x.to - x.from) / VIX_SCALE) * 100}%` }} />
          ))}
        </div>
        <span
          className="absolute top-0 h-4.5 w-1 -translate-x-1/2 rounded-full bg-foreground ring-2 ring-card"
          style={{ left: `${at * 100}%` }}
          aria-hidden="true"
        />
      </div>
      <span className="text-xs leading-relaxed text-muted-foreground">
        Bands are our convention: {VIX_BANDS.map((x) => x.label).join(" · ")}.
      </span>
    </div>
  );
}

function NewsBar({ sentiment: s }: { sentiment: Engine["sentiment"] }) {
  const parts = [
    { name: "Bullish", n: s.counts.Bullish, tone: "bg-up" },
    { name: "Neutral", n: s.counts.Neutral, tone: "bg-muted-foreground/45" },
    { name: "Bearish", n: s.counts.Bearish, tone: "bg-down" },
  ] as const;
  // The net score (`s.net`, bullish share minus bearish share) is stored with every digest and shown nowhere on the
  // site (the owner's order of 2026-12-28: it follows the tone of business headlines, not the market). The plain
  // counts stay; the figure on the right is how many headlines were labelled, so the three gauges keep one shape.
  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="news-sentiment">
      <span className="flex items-baseline justify-between gap-2">
        <Label>AI-scored headlines</Label>
        <span className="text-sm tabular-nums">
          <span className="text-lg font-semibold">{s.total}</span> labelled
        </span>
      </span>
      <div
        className="flex h-2.5 gap-0.5 overflow-hidden rounded-full"
        role="img"
        aria-label={parts.map((p) => `${p.name} ${p.n}`).join(", ")}
      >
        {parts.map((p) => (p.n ? <span key={p.name} className={p.tone} style={{ flexGrow: p.n }} /> : null))}
      </div>
      <span className="flex flex-wrap gap-x-3 text-xs tabular-nums">
        {parts.map((p) => (
          <span key={p.name} className="inline-flex items-center gap-1">
            <span className={cn("size-2 rounded-full", p.tone)} aria-hidden="true" />
            {p.name} {p.n}
          </span>
        ))}
      </span>
      <span className="text-xs leading-relaxed text-muted-foreground">
        Each headline labelled by Claude; the counts are the engine&apos;s.
      </span>
    </div>
  );
}

function Breadth({ b }: { b: NonNullable<Engine["breadth"]> }) {
  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="breadth">
      <span className="flex items-baseline justify-between gap-2">
        <Label>Breadth</Label>
        <span className="text-lg font-semibold tabular-nums">{b.text}</span>
      </span>
      <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={`${b.up} up, ${b.down} down, ${b.flat} flat`}>
        {b.up ? <span className="bg-up" style={{ flexGrow: b.up }} /> : null}
        {b.flat ? <span className="bg-muted-foreground/45" style={{ flexGrow: b.flat }} /> : null}
        {b.down ? <span className="bg-down" style={{ flexGrow: b.down }} /> : null}
      </div>
      <span className="text-xs tabular-nums text-muted-foreground">
        {b.up} up · {b.flat} flat · {b.down} down — the Overview&apos;s daily tiles, change on the day.
      </span>
    </div>
  );
}

function TopList({ title, items, tone }: { title: string; items: TopHeadline[]; tone: "up" | "down" }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className={cn("type-meta inline-flex items-center gap-1.5 font-semibold", tone === "up" ? "text-up" : "text-down-text")}>
        <Arrow direction={tone} />
        {title}
      </span>
      {items.length ? (
        <ol className="flex flex-col divide-y divide-[var(--rule)]">
          {items.map((h) => (
            <li key={h.link} className="py-1.5 first:pt-0">
              <a
                href={h.link}
                target="_blank"
                rel="noopener noreferrer"
                title={shownByAddress(h.title, h.link)}
                className="block text-sm leading-snug decoration-primary/60 underline-offset-2 hover:underline"
              >
                {/* the clamp is on the text, not on the link: a clamped link would cut off its own 44 px tap area (REQ-1624) */}
                <span className="line-clamp-2">{shownByAddress(h.title, h.link)}</span>
              </a>
            </li>
          ))}
        </ol>
      ) : (
        <span className="text-sm text-muted-foreground">None today.</span>
      )}
    </div>
  );
}
