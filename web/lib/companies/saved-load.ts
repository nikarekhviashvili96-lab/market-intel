// The owner's saved cases of a company (SPEC-0027 REQ-2729), read on the server through `ownerOnly()` alone and never kept between requests.
// It never throws: without the table (its migration has not been applied) or without an answer the lab stands as it is, and says so.
import type { SupabaseClient } from "@supabase/supabase-js";
import settings from "@/api/_engine/valuation_inputs/settings.json";
import { ownerOnly } from "@/lib/cached";
import { schema } from "./load";
import { basisOf } from "./valuation-inputs";
import { namesOf, type Basis, type Saved, type SavedRow } from "./saved-valuations";

/** The version of the rules' settings, as the calculation beside the site holds them. */
export const rulesVersion: number = settings.version;
/** The site's code, the engine with it; null: not known, as on a computer of ours. */
export const siteVersion = (): string | null => /^[0-9a-f]{8}/.exec(process.env.VERCEL_GIT_COMMIT_SHA ?? "")?.[0] ?? null;

const COLUMNS = "id, created_at, name, state, inputs, methods, depth, rules_version, site_version, price::text, price_day, risk_free::text, risk_free_day, report, report_end, figures, " +
  "equity_premium::text, equity_premium_day, beta_unlevered::text, beta_group, beta_of, debt_spread::text, debt_rating, debt_spread_of, document_print";
/** The data API's and the database's own words for a table that is not there. */
const NO_TABLE = ["PGRST205", "42P01"];
const PAGE = 1000;

export const basisNow = (supabase: SupabaseClient, company: string): Promise<Basis> =>
  ownerOnly(supabase, { what: "saved-basis", params: company, tags: ["company"], age: "company", keep: () => false }, async () => ({ ...(await basisOf(supabase, company)), rules_version: rulesVersion, site_version: siteVersion() }));

/** Every row of his for a company, newest first; "not yet" without the table. Throws when the database does not answer. */
export const savedRows = (supabase: SupabaseClient, company: string): Promise<SavedRow[] | "not yet"> =>
  ownerOnly<SavedRow[] | "not yet">(supabase, { what: "saved-valuations", params: company, tags: ["company"], age: "company", keep: () => false }, async () => {
    const all: SavedRow[] = [];
    for (;;) {
      const { data, error } = await schema(supabase).from("saved_valuations").select(COLUMNS).eq("company_id", company).order("created_at", { ascending: false }).order("id").range(all.length, all.length + PAGE - 1);
      if (error?.code && NO_TABLE.includes(error.code)) return "not yet";
      if (error) throw new Error("the saved valuations could not be read");
      all.push(...(data as unknown as SavedRow[]));
      if (data.length < PAGE) return all;
    }
  });

export async function loadSaved(supabase: SupabaseClient, company: string): Promise<Saved> {
  try {
    const rows = await savedRows(supabase, company);
    if (rows === "not yet") return { is: "not yet" };
    // what stands today is read only where there is a case to hold it against
    return { is: "ready", ...namesOf(rows), now: rows.length ? await basisNow(supabase, company).catch(() => null) : null };
  } catch {
    return { is: "failed" };
  }
}
