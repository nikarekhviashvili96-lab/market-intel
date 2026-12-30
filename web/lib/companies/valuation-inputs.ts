// The stored inputs of one company's valuation, read as the owner's own records are: only through `ownerOnly()`, and `keep` says no,
// so nothing of them stays between requests (SPEC-0027 REQ-2701, ADR-0120 point 2).
import type { SupabaseClient } from "@supabase/supabase-js";
import { ownerOnly } from "@/lib/cached";
import type { StoredInputs } from "./valuation-service";

/** null: this company's inputs are not ready. Throws for anyone but the owner. */
export const storedInputs = (supabase: SupabaseClient, company: string): Promise<StoredInputs | null> =>
  ownerOnly(supabase, { what: "valuation-inputs", params: company, tags: ["company"], age: "company", keep: () => false }, read);

/** NOT BUILT, and a second reason why the block stays switched off: the rules that turn a company's stored figures into this request
 *  are Python (ingest/valuation_inputs), and no record says yet where they run for the site. No table holds their result: a
 *  suggestion made by a rule is not stored (REQ-2703, §4m). The tests and the pictures use made-up companies
 *  (tests/valuation_page_sample.py). */
const read = async (): Promise<StoredInputs | null> => null;
