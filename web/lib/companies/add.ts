// "Add a company" on the site's server (SPEC-0026 REQ-2602, REQ-2625; PLAN-0017 T9): what one press checks, stores and starts.
// The wish is a row of companies.additions under the owner's own session, and `.github/workflows/companies.yml` reads every wish
// without an answer. No ticker leaves the site: the run gets its mode alone, because the repository's run pages are public.
//
// A wish can never be deleted (the table only adds), so all that can refuse a press is asked BEFORE the row is stored. The day's limit
// is the job's (ingest/companies/job.py), which holds it again and decides. The token goes to api.github.com alone (lib/newsletter-
// generate.ts `github`: a redirect is refused, not followed) and is never returned or logged.
import type { SupabaseClient } from "@supabase/supabase-js";
import { github, listRuns } from "@/lib/newsletter-generate";
import { MOST_A_DAY, OPEN_MS } from "./ask";
import { every, sameTicker, schema, type CompanyRow } from "./load";
import { withReadableName } from "./names";

const WORKFLOW = "companies.yml";
/** GitHub lists a new run some seconds after its start: for so long a second press is held by the stored wish. */
export const PRESS_MS = 2 * 60_000;

const table = (supabase: SupabaseClient, name: string) => schema(supabase).from(name);

/** The company with this ticker that is on the site already, or null. Throws when it cannot be read. */
export async function onTheSite(supabase: SupabaseClient, ticker: string): Promise<CompanyRow | null> {
  const { data, error } = await table(supabase, "company_list").select("*").eq("ticker", sameTicker(ticker));
  if (error) throw new Error("the companies could not be read");
  // two can carry one ticker after a renaming: one on his list is the one meant
  return (data as CompanyRow[]).map(withReadableName).sort((a, b) => Number(a.for_comparison ?? false) - Number(b.for_comparison ?? false))[0] ?? null;
}

/** Whether the SEC's list, as the job stored it, has this ticker. Throws when it cannot be read. */
export async function isListed(supabase: SupabaseClient, ticker: string): Promise<boolean> {
  const { data, error } = await table(supabase, "listings_current").select("ticker").eq("ticker", sameTicker(ticker)).limit(1);
  if (error) throw new Error("the stored list could not be read");
  return (data as unknown[]).length > 0;
}

/** Puts a company that was read for a comparison only on his list, under his own session: one mark, once. False: the database refused. */
export async function putOnList(supabase: SupabaseClient, owner: string, company: string): Promise<boolean> {
  const { error } = await table(supabase, "list_marks").insert({ company_id: company, created_by: owner });
  return !error || error.code === "23505"; // it has its mark already
}

/** Whether the day's new companies are used up: those whose FIRST stored reading ended since midnight in Tbilisi, whether they were asked
 *  for here or given by hand, and those still on their way; a new reading of a company that was there does not count. Two presses of the
 *  same moment can both pass here: the job, of which one run goes at a time, counts again and decides. Throws when it cannot be read. */
export async function dayIsFull(supabase: SupabaseClient, now: Date, ticker: string): Promise<boolean> {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tbilisi" }).format(now);
  const midnight = Date.parse(`${day}T00:00:00+04:00`); // Tbilisi is UTC+4 all year
  const [ended, wishes] = await Promise.all([
    every<{ addition_id: string | null; company_id: string; ended_at: string; outcome: string }>(schema(supabase), "readings", "addition_id, company_id, ended_at, outcome", ["ended_at", "id"], (query) => query),
    openWishes(supabase, now),
  ]);
  const stored = ended.filter((r) => r.outcome === "stored");
  const answered = new Set(ended.map((r) => r.addition_id));
  const open = new Set(wishes.filter((w) => !answered.has(w.id)).map((w) => sameTicker(w.ticker)));
  open.delete(sameTicker(ticker)); // asked for again, it is still one
  const before = new Set(stored.filter((r) => Date.parse(r.ended_at) < midnight).map((r) => r.company_id));
  return new Set(stored.map((r) => r.company_id).filter((company) => !before.has(company))).size + open.size >= MOST_A_DAY;
}

const openWishes = async (supabase: SupabaseClient, now: Date): Promise<{ id: string; ticker: string }[]> => {
  const { data, error } = await table(supabase, "additions").select("id, ticker").gte("created_at", new Date(now.getTime() - OPEN_MS).toISOString());
  if (error) throw new Error("the wishes could not be read");
  return data as { id: string; ticker: string }[];
};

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

/** Whether a run of the mode "read" waits for its turn: it reads every wish stored before it begins. The other modes, the daily check among
 *  them, read no wish and do not count, whoever started them; the run's name says the mode (companies.yml `run-name`). Throws when GitHub does not say. */
export async function isWaiting(token: string): Promise<boolean> {
  const res = await github(token, `workflows/${WORKFLOW}/runs?per_page=30`);
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  const { workflow_runs = [] } = (await res.json()) as { workflow_runs?: Record<string, unknown>[] };
  return workflow_runs.some((run) => run.status !== "completed" && run.status !== "in_progress" && run.display_title === "companies read");
}

/** Stores a wish for a comparison only. While a run goes it is stored too: GitHub lets the next run wait for the one that goes
 *  (companies.yml `concurrency`), so two to four companies can be chosen one after another. Throws when it could not be stored. */
export async function storeForComparison(supabase: SupabaseClient, owner: string, ticker: string): Promise<void> {
  const { error } = await table(supabase, "additions").insert({ ticker, created_by: owner, for_comparison: true });
  if (error) throw new Error("the wish could not be stored");
}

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
