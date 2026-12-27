// The newest good text of a country's "What is happening" (SPEC-0018 REQ-1813; ADR-0114; PLAN-0014 T7), as the page
// reads it: one read of `markets.country_analyses`, never kept between requests (PLAN-0014 §4: a new text shows at
// once), as the logged-in user through row-level security — the database answers the owner alone until the viewer's
// rule is merged (ADR-0114 decision 5), and the page shows the block to the owner alone as well.
// The facts given to the writer (`markets.country_analysis_facts`) are never read by the site.
// What leaves this file is plain data: the sentences as strings, and of the stored headlines only those the text links
// whose address is a whole https one (lib/issues.ts safeLink, the rule of the Radar's and the newsletter's links).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AnalysisCountry } from "./country-generate";
import analysis from "./economy/analysis.json";
import { isRecord, safeLink } from "./issues";
import type { SeriesData } from "./load-many";

export type AnalysisHeadline = { href: string; title: string; outlet: string };
export type StoredAnalysis = {
  sentences: string[];
  headlines: AnalysisHeadline[];
  /** when the text was stored, an ISO time */
  writtenAt: string;
  /** the figures the text names, as they were when it was written */
  figures: { series: string; period: string; value: number }[];
  /** the source of everything the writer was given (ADR-0114 decision 4) */
  sources: string[];
};
/** What was read for a page: `text` null — no good text is stored yet; `unread` — the read failed. */
export type CountryAnalysis = { code: AnalysisCountry; text: StoredAnalysis | null; unread: boolean };

const CODES = new Map(Object.entries(analysis.countries).map(([code, page]) => [page.slug, code as AnalysisCountry]));
const FORECASTS = new Set(Object.values(analysis.countries).flatMap((page) => page.forecasts.map((f: { id: string }) => f.id)));

/** The analysis' own name of the country whose page has this address; null for a page with no analysis. */
export const analysisCodeOf = (slug: string): AnalysisCountry | null => CODES.get(slug) ?? null;

const text = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;

/** A stored row as the page shows it, or null when it is not of the shape the job stores (ingest/analysis_guard.py
 *  `store`) — a row that cannot be read whole is not shown in part. */
export function storedAnalysis(row: unknown): StoredAnalysis | null {
  if (!isRecord(row) || !isRecord(row.body) || !text(row.created_at) || Number.isNaN(Date.parse(row.created_at))) return null;
  const { sentences, items } = row.body;
  if (!Array.isArray(sentences) || sentences.length === 0 || !sentences.every((s) => isRecord(s) && text(s.text))) return null;
  if (!Array.isArray(row.sources) || !row.sources.every(text)) return null;
  const linked = new Set(sentences.flatMap((s) => (Array.isArray(s.item_ids) ? s.item_ids : [])));
  const headlines = (Array.isArray(items) ? items : []).flatMap((item): AnalysisHeadline[] => {
    if (!isRecord(item) || !linked.has(item.id) || !text(item.title) || !text(item.outlet)) return [];
    const href = safeLink(item.link);
    return href ? [{ href, title: item.title, outlet: item.outlet }] : [];
  });
  const figures = (Array.isArray(row.figures) ? row.figures : []).flatMap((f) =>
    isRecord(f) && text(f.series) && text(f.period) && typeof f.value === "number" ? [{ series: f.series, period: f.period, value: f.value }] : [],
  );
  return { sentences: sentences.map((s) => String(s.text)), headlines, writtenAt: row.created_at, figures, sources: row.sources };
}

/** "Figures have changed since this was written" (REQ-1813): a figure the text names has a stored value of a later
 *  period, or another value for the same period. A forecast is one year of a series that runs years ahead, so only
 *  its own year is compared. Read from the series the page already holds: no read of its own. */
export function figuresChanged(stored: StoredAnalysis, series: Map<string, SeriesData>): boolean {
  return stored.figures.some((f) => {
    const points = series.get(f.series)?.points ?? [];
    const same = points.find((p) => p.date === f.period);
    if (same && same.value !== f.value) return true;
    return !FORECASTS.has(f.series) && points.some((p) => p.date > f.period);
  });
}

/** The page's one read. Null: the page's country has no analysis at all. */
export async function loadCountryAnalysis(supabase: SupabaseClient, slug: string): Promise<CountryAnalysis | null> {
  const code = analysisCodeOf(slug);
  if (!code) return null;
  const answer = await supabase.schema("markets").from("country_analyses").select("created_at, body, figures, sources").eq("country", code).order("created_at", { ascending: false }).limit(1);
  if (answer.error || !Array.isArray(answer.data)) return { code, text: null, unread: true };
  if (answer.data.length === 0) return { code, text: null, unread: false };
  const stored = storedAnalysis(answer.data[0]);
  return { code, text: stored, unread: stored === null }; // a row that is not of the stored shape is not "none yet"
}
