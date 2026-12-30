// What one company's valuation is calculated from (SPEC-0027 REQ-2701, REQ-2703; ADR-0120 point 2): the document the Companies job stored
// of the company's filings, the stored close its page uses, and the stored ten-year Treasury yield the site shows. Read only through
// `ownerOnly()`, and `keep` says no, so nothing of them stays between requests. The numbers go on as text: nothing is rounded here.
import type { SupabaseClient } from "@supabase/supabase-js";
import { cachedMany, ownerOnly } from "@/lib/cached";
import { DGS10 } from "@/lib/registry";
import { every, loadClose, schema } from "./load";
import type { StoredInputs } from "./valuation-service";

const DAY_MS = 86_400_000;
const iso = (at: number) => new Date(at).toISOString().slice(0, 10);

/** null: no document of this company is stored. Throws for anyone but the owner, and when the database does not answer. */
export const storedInputs = (supabase: SupabaseClient, company: string): Promise<StoredInputs | null> =>
  ownerOnly(supabase, { what: "valuation-inputs", params: company, tags: ["company"], age: "company", keep: () => false }, async () => {
    const today = iso(Date.now());
    const [[stored], close] = await Promise.all([
      every<{ document: unknown }>(schema(supabase), "valuation_inputs_current", "document", ["company_id"], (query) => query.eq("company_id", company)),
      loadClose(supabase, company),
    ]);
    if (!stored) return null;
    const rate = await rateOf(supabase, close?.day ?? today);
    return {
      document: stored.document,
      market: { close: close?.close ?? null, close_day: close?.day ?? null, risk_free: rate?.value ?? null, risk_free_day: rate?.day ?? null, today },
    };
  });

/** The stored yield of a day, the latest on or before it (SPEC-0027 §4c), in percent: the calculation takes any number for a percent, so a series whose registry row names another unit
 *  gives none, and so does a value that is no finite number. A stored yield has two decimals, and the shortest text of such a number is
 *  the number itself. */
async function rateOf(supabase: SupabaseClient, day: string): Promise<{ value: string; day: string } | null> {
  const loaded = await cachedMany(supabase, [{ ids: [DGS10.id], since: iso(Date.parse(day) - 366 * DAY_MS) }]);
  const series = loaded.kind === "readable" ? loaded.series.get(DGS10.id) : undefined;
  const newest = series?.row.units === DGS10.units ? series.points.findLast((point) => point.date <= day) : undefined;
  return newest && Number.isFinite(newest.value) ? { value: String(newest.value), day: newest.date } : null;
}
