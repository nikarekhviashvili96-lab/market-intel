// SPEC-0008 REQ-805: the AI Digest and the news sentiment, read as the logged-in user through row-level security
// (owner only — anyone else gets no rows and the cards stay hidden). Only digests the guard passed (`status = 'ok'`)
// are shown; a rejected one stays in the table for the record, and the site keeps the last good one. The card's numbers
// (tiles, VIX band, breadth, sentiment counts and net score) are the engine's, stored with each digest under
// `body.engine` by ingest/digest_panel.py; Claude wrote only the headline, the section texts and "watch next".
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
};
/** The full digest for /markets/digest (REQ-808); digests written before it have none and fall back to the short texts. */
export type FullDigest = { sections: Record<SectionKey, SectionText>; our_read: SectionText; risks: SectionText[] };
export type DigestBody = {
  headline: string;
  sections: Record<SectionKey, SectionText>;
  watch_next: string;
  engine: Engine;
  full: FullDigest | null;
};
/** `version`: 1, 2, 3… among the good digests of the same data date (a Regenerate adds one, never overwrites). */
export type Digest = { id: number; date: string; createdAt: string; model: string; body: DigestBody; version: number; versions: number };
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
  return {
    id: Number(r.id),
    date: String(r.digest_date),
    createdAt: String(r.created_at),
    model: String(r.model),
    body: { headline: b.headline, sections, watch_next: b.watch_next, engine: b.engine, full },
    version: 1,
    versions: 1,
  };
}

/** The data date a digest is about: the close its prices come from (its run date for a digest without one). */
export function dataDate(d: Digest): string {
  return d.body.engine.close_date ?? d.date;
}

/** Numbers the versions of each data date by their writing time (v1 the first); the input order is kept. */
export function numberVersions(digests: Digest[]): Digest[] {
  const byDate = new Map<string, Digest[]>();
  for (const d of digests) byDate.set(dataDate(d), [...(byDate.get(dataDate(d)) ?? []), d]);
  const version = new Map<number, [number, number]>();
  for (const group of byDate.values()) {
    const ordered = [...group].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id);
    ordered.forEach((d, i) => version.set(d.id, [i + 1, ordered.length]));
  }
  return digests.map((d) => ({ ...d, version: version.get(d.id)![0], versions: version.get(d.id)![1] }));
}

/** The good digests, newest first (`limit` 1 for the Overview card). */
export async function loadDigests(supabase: SupabaseClient, limit: number): Promise<Digest[]> {
  const answer = await supabase
    .schema("markets")
    .from("digests")
    .select("id, digest_date, created_at, model, body")
    .eq("status", "ok")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (answer.error) fail("the digests", answer.error);
  return numberVersions((answer.data as Record<string, unknown>[]).map(toDigest).filter((d): d is Digest => d !== null));
}

/** The newest judgement of each of these headlines (by link). */
export async function loadSentiment(supabase: SupabaseClient, links: readonly string[]): Promise<Map<string, Judgement>> {
  if (!links.length) return new Map();
  const answer = await supabase
    .schema("markets")
    .from("news_sentiment")
    .select("item_link, digest_id, label, confidence, assets, reason")
    .in("item_link", [...links])
    .order("digest_id", { ascending: false });
  if (answer.error) fail("the news sentiment", answer.error);
  const out = new Map<string, Judgement>();
  for (const r of answer.data as Record<string, unknown>[]) {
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
  return [...slices, { name: "Not judged", color: "var(--muted)", count: none }].filter((s) => s.count > 0);
}
