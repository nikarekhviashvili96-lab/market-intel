// The companies suggested while the owner types (SPEC-0026 REQ-2602; the owner's order of 2026-12-30): only tickers of a list the site
// has stored itself (companies.listings, filled by the job), so no outside service hears what is typed. Eight at most, in the order the
// database gives: the ticker, the start of the name, the start of a word of it. `source` names the list; today there is the SEC's alone.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CompanyAnswer } from "./ask";
import { linkOf } from "./list";
import { schema, type CompanyRow } from "./load";
import { readableName } from "./names";

const MOST_LETTERS = 40;
type Row = { source: string; ticker: string; name: string; exchange: string | null; site_id: string | null; site_ticker: string | null };

/** What is typed, as it may reach the database: letters, digits and single spaces; everything else only parts two words, but an apostrophe
 *  parts nothing: "McDonald's" is "MCDONALDS CORP" in the SEC's list. */
export const cleanQuery = (raw: unknown): string =>
  typeof raw === "string" ? raw.slice(0, MOST_LETTERS).toUpperCase().replace(/['’]/g, "").replace(/[^A-Z0-9]+/g, " ").trim() : "";

/** Before the migration has run there is no such function: then nothing is suggested, and the box works by the ticker as before. */
const NOT_THERE = ["PGRST202", "42883"];

export async function searchCompanies(supabase: SupabaseClient, raw: unknown): Promise<CompanyAnswer> {
  const typed = cleanQuery(raw);
  if (!typed) return { ok: true, suggestions: [] };
  const { data, error } = await schema(supabase).rpc("search_listings", { p_query: typed });
  if (error && NOT_THERE.includes(error.code)) return { ok: true, suggestions: [] };
  if (error || !Array.isArray(data)) return { ok: false, message: "No suggestions just now: the stored list could not be read. Type the full ticker and press Add." };
  const there = [...new Set((data as Row[]).flatMap((row) => row.site_id ?? []))];
  // which of them are not on his list; when it cannot be told, they count as on it, as before
  const known = there.length ? await schema(supabase).from("company_list").select("*").in("id", there) : null;
  const compared = new Set(((known?.data ?? []) as CompanyRow[]).filter((company) => company.for_comparison).map((company) => company.id));
  return {
    ok: true,
    suggestions: (data as Row[]).map((row) => ({
      source: row.source,
      symbol: row.ticker,
      name: readableName(row.name),
      legal: row.name,
      exchange: row.exchange,
      site: row.site_id ? { href: linkOf({ id: row.site_id, name: readableName(row.name), ticker: row.site_ticker }).href, ticker: row.site_ticker, comparison: compared.has(row.site_id) } : null,
    })),
  };
}
