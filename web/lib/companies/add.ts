// "Add a company" on the site's server (SPEC-0026 REQ-2602, REQ-2625; PLAN-0017 T9): what one press checks, stores and starts.
// The wish is a row of companies.additions under the owner's own session, and `.github/workflows/companies.yml` reads every wish
// without an answer. No ticker leaves the site: the run gets its mode alone, because the repository's run pages are public.
//
// A wish can never be deleted (the table only adds), so all that can refuse a press is asked BEFORE the row is stored. The day's limit
// is the job's (ingest/companies/job.py), which holds it again and decides. The token goes to api.github.com alone (lib/newsletter-
// generate.ts `github`: a redirect is refused, not followed) and is never returned or logged.
import type { SupabaseClient } from "@supabase/supabase-js";
import { github, listRuns } from "@/lib/newsletter-generate";
import type { CompanyLink } from "./ask";
import { linkOf } from "./list";
import { every, sameTicker, schema, type CompanyRow } from "./load";

const WORKFLOW = "companies.yml";
/** New companies a day in Tbilisi, as the job counts them: those asked for here and those given by hand in GitHub, together. */
export const MOST_A_DAY = 10;
/** GitHub lists a new run some seconds after its start: for so long a second press is held by the stored wish. */
export const PRESS_MS = 2 * 60_000;

const table = (supabase: SupabaseClient, name: string) => schema(supabase).from(name);

/** The company with this ticker that is on the site already, or null. Throws when it cannot be read. */
export async function onTheSite(supabase: SupabaseClient, ticker: string): Promise<CompanyLink | null> {
  const { data, error } = await table(supabase, "company_list").select("id, name, ticker").eq("ticker", sameTicker(ticker)).limit(1);
  if (error) throw new Error("the companies could not be read");
  const [company] = data as Pick<CompanyRow, "id" | "name" | "ticker">[];
  return company ? linkOf(company) : null;
}

/** Whether the day's new companies are used up: those whose FIRST stored reading ended since midnight in Tbilisi, whether they were asked
 *  for here or given by hand; a new reading of a company that was there does not count. Throws when it cannot be read. */
export async function dayIsFull(supabase: SupabaseClient, now: Date): Promise<boolean> {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tbilisi" }).format(now);
  const midnight = Date.parse(`${day}T00:00:00+04:00`); // Tbilisi is UTC+4 all year
  const stored = await every<{ company_id: string; ended_at: string }>(schema(supabase), "readings", "company_id, ended_at", ["ended_at", "id"], (query) => query.eq("outcome", "stored"));
  const before = new Set(stored.filter((r) => Date.parse(r.ended_at) < midnight).map((r) => r.company_id));
  return new Set(stored.map((r) => r.company_id).filter((company) => !before.has(company))).size >= MOST_A_DAY;
}

type Wished = { id: string; created_at: string };
const wishedSince = async (supabase: SupabaseClient, from: number): Promise<Wished[]> => {
  const { data, error } = await table(supabase, "additions").select("id, created_at").gte("created_at", new Date(from).toISOString());
  if (error) throw new Error("the wishes could not be read");
  return data as Wished[];
};

/** Whether a company was asked for so short a time ago that its run may not be in GitHub's list yet. Throws when it cannot be read. */
export const askedJustNow = async (supabase: SupabaseClient): Promise<boolean> => (await wishedSince(supabase, Date.now() - PRESS_MS)).length > 0;

/** Whether a run is going or waiting. Throws when GitHub does not say. */
export const isReading = async (token: string): Promise<boolean> => (await listRuns(token, WORKFLOW)).some((run) => run.status !== "completed");

/** Stores the wish under the owner's own session: the database's rule decides whether it may be. "joined": another press stored one at the
 *  same moment and starts the run, which reads this wish too. Throws when it could not be stored. */
export async function storeWish(supabase: SupabaseClient, owner: string, ticker: string): Promise<"start" | "joined"> {
  const stored = await table(supabase, "additions").insert({ ticker, created_by: owner }).select("id, created_at").single();
  const row = stored.data as Wished | null;
  if (stored.error || !row) throw new Error("the wish could not be stored");
  const mine = Date.parse(row.created_at);
  // the row stays whatever this second look says; when it fails, the run is started: a second one would only find nothing to do
  const near = await wishedSince(supabase, mine - PRESS_MS).catch((): Wished[] => []);
  return near.some((r) => Date.parse(r.created_at) < mine || (Date.parse(r.created_at) === mine && r.id < row.id)) ? "joined" : "start";
}

/** Starts the reading on the default branch. False: GitHub refused. Throws when it is not known whether it started: no answer, or an
 *  error of GitHub's own. */
export async function startReading(token: string): Promise<boolean> {
  const res = await github(token, `workflows/${WORKFLOW}/dispatches`, { ref: "main", inputs: { mode: "read" } });
  if (res.status >= 500) throw new Error(`GitHub answered ${res.status}`);
  return res.status === 204 || res.status === 200;
}
