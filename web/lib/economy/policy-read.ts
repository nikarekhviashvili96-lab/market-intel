// The last accepted read of a policy rate's page (SPEC-0018 REQ-1820; PLAN-0012 T5), for the owner's pages — the
// country page and the series' own page ask it only once the database has said the reader is the owner. Apart from
// lib/economy/policy-rate.ts, which is rules only, because this one reads the database.
import type { SupabaseClient } from "@supabase/supabase-js";
import { sharedByRole } from "@/lib/cached";
import { latestSuccess } from "@/lib/load-feed";
import { lastSuccessAnswer } from "@/lib/role";

/** `lastRead`: the newest successful run of the page's own source, or null. `failed`: the runs could not be read — so
 *  null then means "not known", while null without it means the page was never read. */
export type PolicyRead = { lastRead: string | null; failed: boolean };

/** The newest successful run of the page's own source (`core.last_success`), kept between requests by a reader of its
 *  own — not `cachedLastSuccess`, which keeps no null and so would ask again on every request for a bank whose page has
 *  never been read. Here "never read" is an answer like any other and is kept; only a read that failed is not, so it
 *  is asked again by the next request and is never taken for "never read". */
export function policyReadOf(supabase: SupabaseClient, source: string): Promise<PolicyRead> {
  return sharedByRole<PolicyRead>(
    supabase,
    { what: "policy-read", params: { source }, tags: ["runs"], age: "feeds", keep: (v) => !v.failed },
    async () => {
      const answer = await lastSuccessAnswer(supabase);
      if (answer.error || !answer.data) return { lastRead: null, failed: true };
      return { lastRead: latestSuccess(answer.data.filter((r) => r.source_id === source).map((r) => ({ lastSuccess: r.ended_at }))), failed: false };
    },
  );
}
