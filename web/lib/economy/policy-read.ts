// The last accepted read of a policy rate's page (SPEC-0018 REQ-1820; PLAN-0012 T5), for the owner's pages — the
// country page and the series' own page ask it only once the database has said the reader is the owner. Apart from
// lib/economy/policy-rate.ts, which is rules only, because this one reads the database.
import type { SupabaseClient } from "@supabase/supabase-js";
import { cachedLastSuccess } from "@/lib/cached";
import { lastSuccessAnswer } from "@/lib/role";

/** The newest successful run of the page's own source (`core.last_success`) through the kept reader, and — when that
 *  gives nothing — whether the read of the runs itself failed (the same answer within one request: lib/role.ts), so
 *  that a failed read is never taken for "never read". */
export async function policyReadOf(supabase: SupabaseClient, source: string): Promise<{ lastRead: string | null; failed: boolean }> {
  const lastRead = await cachedLastSuccess(supabase, [source]);
  if (lastRead) return { lastRead, failed: false };
  const answer = await lastSuccessAnswer(supabase);
  return { lastRead: null, failed: Boolean(answer.error || !answer.data) };
}
