// PLAN-0018 T0 (a): who may open the trial and where. Only the owner, asked through the same `ownerOnly()` as his own
// records, and only on a preview deployment. On the live site, and on a laptop, it does not exist (VERCEL_ENV is set by the host).
import type { SupabaseClient } from "@supabase/supabase-js";
import { ownerOnly } from "./cached";

export async function mayRunProof(supabase: SupabaseClient): Promise<boolean> {
  if (process.env.VERCEL_ENV !== "preview") return false;
  try {
    // `keep` says no: nothing of the trial is stored between requests
    return await ownerOnly(supabase, { what: "valuation-proof", params: null, tags: ["company"], age: "company", keep: () => false }, async () => true);
  } catch {
    return false;
  }
}
