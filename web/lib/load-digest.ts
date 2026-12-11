// SPEC-0008 REQ-805: the AI Digest and the news sentiment, read as the logged-in user through row-level security
// (owner only — anyone else gets no rows and the cards stay hidden). Only digests the guard passed (`status = 'ok'`)
// are shown; a rejected one stays in the table for the record, and the site keeps the last good one.
import type { SupabaseClient } from "@supabase/supabase-js";

export type Sentiment = "Bullish" | "Neutral" | "Bearish";
export const SENTIMENTS: readonly Sentiment[] = ["Bullish", "Neutral", "Bearish"];

export type DigestBody = { headline: string; bullets: string[]; watch_next: string };
export type Digest = { id: number; date: string; createdAt: string; model: string; body: DigestBody };
export type Judgement = { label: Sentiment; confidence: number; assets: string[]; reason: string };

function fail(what: string, error: { message: string } | null): never {
  throw new Error(`could not read ${what}: ${error?.message ?? "no data"}`);
}

function toDigest(r: Record<string, unknown>): Digest | null {
  const b = r.body as Partial<DigestBody> | null;
  if (!b || typeof b.headline !== "string" || !Array.isArray(b.bullets) || typeof b.watch_next !== "string") return null;
  return {
    id: Number(r.id),
    date: String(r.digest_date),
    createdAt: String(r.created_at),
    model: String(r.model),
    body: { headline: b.headline, bullets: b.bullets.map(String), watch_next: b.watch_next },
  };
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
  return (answer.data as Record<string, unknown>[]).map(toDigest).filter((d): d is Digest => d !== null);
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
