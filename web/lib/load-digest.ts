// SPEC-0008 REQ-805: the AI Digest and the news sentiment, read as the logged-in user through row-level security
// (owner only — anyone else gets no rows and the cards stay hidden). Only digests the guard passed (`status = 'ok'`)
// are shown; a rejected one stays in the table for the record, and the site keeps the last good one. The card's numbers
// (tiles, VIX band, breadth, sentiment counts and net score — the score is stored and shown nowhere, owner 2026-12-28) are the engine's, stored with each digest under
// `body.engine` by ingest/digest_panel.py; Claude wrote only the headline, the section texts, "watch next", the Market
// read and the full digest. One digest per data date (REQ-811).
import type { SupabaseClient } from "@supabase/supabase-js";

export type Sentiment = "Bullish" | "Neutral" | "Bearish";
export const SENTIMENTS: readonly Sentiment[] = ["Bullish", "Neutral", "Bearish"];

export const SECTION_KEYS = ["equities", "rates_fx", "commodities", "macro"] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];
export const SECTION_TITLE: Record<SectionKey, string> = {
  equities: "Equities",
  rates_fx: "Rates & FX",
  commodities: "Commodities",
  macro: "Macro",
};

/** Claude's words for one box, and the headline it cites as the cause (null: the move is described, not explained). */
export type SectionText = { text: string; cause_id: string | null };
/** A mini tile, written by the engine — Claude writes none of these numbers. */
export type MiniTile = {
  id: string;
  name: string;
  value: string;
  change: string | null;
  direction: "up" | "down" | "flat" | null;
  unusual?: boolean;
  previous?: string | null;
  /** The full page's context line: 1W / 1M / YTD moves and the place in the 1-year range (engine texts). */
  context?: string | null;
  period?: string;
  new?: boolean;
};
export type TopHeadline = { title: string; link: string; confidence: number };
export type VixBand = "calm" | "normal" | "elevated" | "stress";
export type Changes = {
  since_close_date: string;
  net: { now: number; prev: number | null; delta: number | null };
  vix_band: { now: VixBand | null; prev: VixBand | null; now_level: string | null; prev_level: string | null };
  breadth: { now: string | null; prev: string | null };
};
export type Engine = {
  close_date: string | null;
  /** The newest headline's time: prices stay at the close, a Regenerate brings newer news. */
  news_to?: string | null;
  changes?: Changes | null;
  sections: Record<SectionKey, MiniTile[]>;
  vix: { level_text: string; band: VixBand } | null;
  breadth: { up: number; down: number; flat: number; total: number; text: string } | null;
  sentiment: {
    counts: Record<Sentiment, number>;
    total: number;
    net: number;
    top_bullish: TopHeadline[];
    top_bearish: TopHeadline[];
  };
  causes: Record<string, { title: string; link: string }>;
  /** "What the market thinks" (SPEC-0009 REQ-903); digests written before it have none. */
  assets?: AssetView[];
};
/** Speculators' net futures position (CFTC Commitments of Traders), as the engine wrote it. */
export type Positioning = {
  asset: string;
  market: string;
  group: string;
  report_date: string;
  report_text: string;
  net: number;
  side: "long" | "short" | "flat";
  net_text: string;
  percentile: number;
  percentile_text: string;
  /** The direction, from the 3-year percentile (> 70 long, < 30 short), never from the sign; older digests have none. */
  crowding?: "long" | "short" | "neutral";
  crowding_text?: string;
  weeks: number;
  change: number;
  change_text: string;
};
export type AssetView = {
  id: string;
  name: string;
  /** label null: fewer than 3 tagged headlines ("—"). */
  news: { label: Sentiment | null; count: number; counts: Record<Sentiment, number>; net: number | null };
  positioning: Positioning | null;
  /** up / down / neutral only when the per-asset news tone and the positioning's percentile direction agree; mixed when
   * they do not; null when one is missing. */
  overall: "up" | "down" | "neutral" | "mixed" | null;
};
/** The full digest for /markets/digest (REQ-808); digests written before it have none and fall back to the short texts. */
export type FullDigest = { sections: Record<SectionKey, SectionText>; our_read: SectionText; risks: SectionText[] };
export type DigestBody = {
  headline: string;
  sections: Record<SectionKey, SectionText>;
  watch_next: string;
  engine: Engine;
  full: FullDigest | null;
  /** The Overview's "Market read" (2–3 sentences, a short Our read); digests written before it have none. */
  market_read: SectionText | null;
  /** Format rules the stored text still broke after the writer's second attempt (REQ-812); empty when clean. */
  warnings: string[];
};
/** One digest per data date (REQ-811): a Regenerate replaces it in place and `createdAt` is its writing time. */
export type Digest = { id: number; date: string; createdAt: string; model: string; body: DigestBody };
export type Judgement = { label: Sentiment; confidence: number; assets: string[]; reason: string };

function fail(what: string, error: { message: string } | null): never {
  throw new Error(`could not read ${what}: ${error?.message ?? "no data"}`);
}

/** A digest in the sectioned shape with the engine's numbers; the first, bulleted digests (before 2026-12-11) are left out. */
function toDigest(r: Record<string, unknown>): Digest | null {
  const b = r.body as Partial<DigestBody> | null;
  if (!b || typeof b.headline !== "string" || typeof b.watch_next !== "string" || !b.engine || !b.sections) return null;
  const sections = b.sections;
  if (!SECTION_KEYS.every((k) => typeof sections[k]?.text === "string")) return null;
  const full = b.full && typeof b.full.our_read?.text === "string" && Array.isArray(b.full.risks) ? b.full : null;
  const marketRead = b.market_read && typeof b.market_read.text === "string" ? b.market_read : null;
  const warnings = Array.isArray(b.warnings) ? b.warnings.map(String) : [];
  return {
    id: Number(r.id),
    date: String(r.digest_date),
    createdAt: String(r.created_at),
    model: String(r.model),
    body: { headline: b.headline, sections, watch_next: b.watch_next, engine: b.engine, full, market_read: marketRead, warnings },
  };
}

/** The data date a digest is about: the close its prices come from (its run date for a digest without one). */
export function dataDate(d: Digest): string {
  return d.body.engine.close_date ?? d.date;
}

/** One digest per data date, newest date first (the database keeps one; this also holds for rows written before). */
export function onePerDate(digests: Digest[]): Digest[] {
  const newest = new Map<string, Digest>();
  for (const d of digests) {
    const seen = newest.get(dataDate(d));
    if (!seen || d.createdAt > seen.createdAt) newest.set(dataDate(d), d);
  }
  return [...newest.values()].sort((a, b) => dataDate(b).localeCompare(dataDate(a)) || b.createdAt.localeCompare(a.createdAt));
}

/** The good digests, newest first (`limit` 1 for the Overview card). */
export async function loadDigests(supabase: SupabaseClient, limit: number): Promise<Digest[]> {
  const answer = await supabase
    .schema("markets")
    .from("digests")
    .select("id, digest_date, created_at, model, body")
    .eq("status", "ok")
    .order("digest_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(limit);
  if (answer.error) fail("the digests", answer.error);
  return onePerDate((answer.data as Record<string, unknown>[]).map(toDigest).filter((d): d is Digest => d !== null));
}

/** The newest judgement of each of these headlines (by link). */
export async function loadSentiment(supabase: SupabaseClient, links: readonly string[]): Promise<Map<string, Judgement>> {
  if (!links.length) return new Map();
  // the links go in the request's address: 50 at a time keeps it short (SPEC-0013: a News page reads up to 200)
  const chunks: string[][] = [];
  for (let i = 0; i < links.length; i += 50) chunks.push(links.slice(i, i + 50));
  const answers = await Promise.all(
    chunks.map((chunk) =>
      supabase
        .schema("markets")
        .from("news_sentiment")
        .select("item_link, digest_id, label, confidence, assets, reason")
        .in("item_link", chunk)
        .order("digest_id", { ascending: false }),
    ),
  );
  const failed = answers.find((a) => a.error);
  if (failed) fail("the news sentiment", failed.error);
  const rows = answers.flatMap((a) => a.data as Record<string, unknown>[]);
  rows.sort((a, b) => Number(b.digest_id) - Number(a.digest_id));
  const out = new Map<string, Judgement>();
  for (const r of rows) {
    const link = String(r.item_link);
    const label = r.label as Sentiment;
    if (out.has(link) || !SENTIMENTS.includes(label)) continue;
    out.set(link, {
      label,
      confidence: Number(r.confidence),
      assets: Array.isArray(r.assets) ? r.assets.map(String) : [],
      reason: String(r.reason),
    });
  }
  return out;
}

export const SENTIMENT_COLOR: Record<Sentiment, string> = {
  Bullish: "var(--up)",
  Neutral: "var(--muted-foreground)",
  Bearish: "var(--down)",
};

/** "15:04" in Tbilisi time. */
export function tbilisiClock(iso: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Tbilisi", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(
    new Date(iso),
  );
}

/** "Dec 11, 15:04" in Tbilisi time — when the digest was written. */
export function tbilisiTime(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tbilisi",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));
}

/** Headlines by sentiment for the News donut; headlines without a judgement are counted as "Not judged". */
export function sentimentCounts(links: readonly string[], judged: Map<string, Judgement>) {
  const slices = SENTIMENTS.map((name) => ({
    name,
    color: SENTIMENT_COLOR[name],
    count: links.filter((l) => judged.get(l)?.label === name).length,
  }));
  const none = links.filter((l) => !judged.has(l)).length;
  return [...slices, { name: "Not judged", color: "var(--cat-other)", count: none }].filter((s) => s.count > 0);
}
