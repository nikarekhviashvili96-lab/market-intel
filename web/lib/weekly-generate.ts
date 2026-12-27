// "Generate" at Markets → Weekly (SPEC-0020 REQ-2009; PLAN-0011 T11): which week a press means and what is stored for
// it. A week is named by its Friday, as the job names it (ingest/weekly_facts.py `Week`): its news runs from Saturday to
// Friday in UTC days, its prices from the last close on or before the Friday before to its own last close. The choice is
// the last finished week, or one past week from a list worked out here from the stored closes of the six funds and the
// stored posts of the AI companies; "partial" is read from those rows. What the browser sends is outside input: the word
// "last" or a Friday that must be on that list. Everything else of a start — the limits, the stored request, the
// workflow's four inputs — is lib/newsletter-generate.ts, shared with the regulatory newsletter.
// Database reads only, under the owner's session.
import type { SupabaseClient } from "@supabase/supabase-js";
import { readMarkets } from "./newsletter-generate";
import { addDays, utcDay } from "./newsletter-new-items";

// Three lists of the job, kept equal to it by web/tests/newsletter-generate.test.ts, which reads the job's files.
/** ingest/weekly_facts.py `FUNDS`. */
export const FUNDS = ["SPY", "QQQ", "IWM", "GLD", "TLT", "BNO"] as const;
/** ingest/weekly_terms.py `COMPANIES`: the sources whose items are an AI company's own posts. */
export const OWN_POSTS = ["googleai", "deepmind", "mistral", "nvidia", "openai"] as const;
/** ingest/weekly_facts.py `CLOSED_FRIDAYS`: on these the week's last trading day is the Thursday. */
export const CLOSED_FRIDAYS = ["2026-04-03", "2026-06-19", "2026-07-03", "2026-12-25", "2027-01-01", "2027-03-26", "2027-06-18", "2027-12-24", "2028-04-14"] as const;
/** ingest/weekly_terms.py `TERMS`, the rows marked "may be given to the writer": only their posts can become an AI
 *  item. A post of another company's feed is stored and listed under the letter as title and link only. */
export const WRITER_POSTS: readonly string[] = ["googleai", "deepmind", "mistral", "nvidia"];
/** How many weeks before the last finished one the list reaches. */
export const MAX_WEEKS = 26;
/** How far before the oldest listed week the closes are read, for that week's earlier end: the job takes the last
 *  close on or before the Friday before, however old (it reads 800 days); a gap longer than this is not looked for. */
const BASE_DAYS = 60;

const NO_RUN = "No letter was started, and no run was used.";

export type PastWeek = { friday: string; label: string; partial: boolean };
/** What is stored: per fund the days with a close, and the UTC day and source of every own post. */
export type Stored = { closes: ReadonlyMap<string, readonly string[]>; posts: readonly { day: string; source: string }[] };
/** `posts`: of the sources the writer may be given; `ownPosts`: of every AI company's feed. */
export type WeekState = { funds: number; posts: number; ownPosts: number; finished: boolean };

/** The Friday of the newest week whose Friday is over in UTC (ingest/weekly_facts.py `last_finished_week`). */
export function lastFinishedFriday(now: Date): string {
  const day = addDays(utcDay(now), -1);
  return addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 2) % 7)); // Friday is day 5
}

const MONTH_DAY = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
const monthDay = (day: string) => MONTH_DAY.format(new Date(`${day}T00:00:00Z`));

/** "December 12 – 18, 2026", as the letter itself says its week (ingest/weekly_facts.py `Week.text`). */
export function weekWords(friday: string): string {
  const first = addDays(friday, -6);
  const [year, lastYear] = [first.slice(0, 4), friday.slice(0, 4)];
  if (year !== lastYear) return `${monthDay(first)}, ${year} – ${monthDay(friday)}, ${lastYear}`;
  return `${monthDay(first)} – ${first.slice(0, 7) === friday.slice(0, 7) ? Number(friday.slice(8)) : monthDay(friday)}, ${lastYear}`;
}

/** The newest of the days that lies after `after` and not after `upTo`, or null. */
function newest(days: Iterable<string>, after: string, upTo: string): string | null {
  let found: string | null = null;
  for (const day of days) if (day > after && day <= upTo && (found === null || day > found)) found = day;
  return found;
}

/** What is stored for one week. A fund counts when it has a close on the last trading day at both ends of the week, as
 *  the job's `build` asks: the newest day any fund closed on in the week, and the newest one on or before the Friday
 *  before. "Finished" (REQ-2003): the closes of the week's last trading day are stored; a week with no close at all is
 *  a thin one, not an unfinished one. A post belongs to the week by its UTC day, Saturday to Friday. */
export function weekState(friday: string, stored: Stored): WeekState {
  const before = addDays(friday, -7);
  const days = [...stored.closes.values()].flat();
  const last = newest(days, before, friday);
  const base = newest(days, "", before);
  const lastOpen = (CLOSED_FRIDAYS as readonly string[]).includes(friday) ? addDays(friday, -1) : friday;
  const funds = last === null || base === null ? 0 : [...stored.closes.values()].filter((d) => d.includes(last) && d.includes(base)).length;
  const own = stored.posts.filter((post) => post.day > before && post.day <= friday);
  return { funds, posts: own.filter((post) => WRITER_POSTS.includes(post.source)).length, ownPosts: own.length, finished: last === null || last >= lastOpen };
}

/** The form's words for a week: what is stored, what the letter will lack, or why no run is started. A week from
 *  which the job would have no fund figure and no post to read is refused here: its run would stop with "no material"
 *  and use one of the day's three. (A post may still prove unreadable on the day; that the run finds out.) */
export function sayWeek(state: WeekState): { count: string; partial: boolean; refusal: string | null; notes: string[] } {
  const count = `${state.funds} of ${FUNDS.length} funds with a close at both ends of the week · ${state.posts} ${state.posts === 1 ? "post" : "posts"} by AI companies`;
  let refusal: string | null = null;
  if (!state.finished) refusal = `The closes of this week's last trading day are not stored yet. ${NO_RUN}`;
  else if (state.funds === 0 && state.posts === 0) refusal = `Nothing to write from is stored for this week: no fund has a close at both ends of it, and there is no post by an AI company that may be summarised. ${NO_RUN}`;
  const notes: string[] = [];
  if (refusal === null) {
    if (state.funds === 0) notes.push("Partial: no fund has a stored close at both ends of the week. The letter will have no fund figures.");
    else if (state.funds < FUNDS.length) notes.push(`Partial: only ${state.funds} of the ${FUNDS.length} funds have a stored close at both ends of the week. The others are named under “Not in this issue”.`);
    if (state.posts === 0) notes.push("Partial: no post by an AI company that may be summarised is stored for this week. The letter will have no AI part.");
  }
  return { count, partial: state.funds < FUNDS.length || state.posts === 0, refusal, notes };
}

/** The weeks before the last finished one that have stored closes and stored own posts (REQ-2009) and that a run can
 *  write from. Newest first. */
export function pastWeeks(stored: Stored, last: string): PastWeek[] {
  const weeks: PastWeek[] = [];
  for (let n = 1; n <= MAX_WEEKS; n++) {
    const friday = addDays(last, -7 * n);
    const state = weekState(friday, stored);
    const said = sayWeek(state);
    if (state.funds > 0 && state.ownPosts > 0 && said.refusal === null) weeks.push({ friday, label: weekWords(friday), partial: said.partial });
  }
  return weeks;
}

async function readStored(supabase: SupabaseClient, last: string): Promise<Stored> {
  const oldest = addDays(last, -7 * MAX_WEEKS - 6); // the Saturday of the oldest listed week
  const [prices, items] = await Promise.all([
    readMarkets(supabase, "observations_latest", "series_id, observation_date", (q) =>
      q.in("series_id", [...FUNDS]).gte("observation_date", addDays(oldest, -BASE_DAYS)).not("value", "is", null).order("series_id").order("observation_date")),
    readMarkets(supabase, "feed_items", "source_id, published_at", (q) =>
      q.eq("kind", "news").in("source_id", [...OWN_POSTS]).gte("published_at", `${oldest}T00:00:00Z`).order("published_at").order("link")),
  ]);
  const closes = new Map<string, string[]>();
  for (const row of prices) {
    const fund = String(row.series_id);
    closes.set(fund, [...(closes.get(fund) ?? []), String(row.observation_date).slice(0, 10)]);
  }
  return { closes, posts: items.map((row) => ({ day: utcDay(String(row.published_at)), source: String(row.source_id) })) };
}

export type WeeklyChoice = { friday: string; start: string; end: string; words: string; count: string; partial: boolean; refusal: string | null; notes: string[]; weeks: PastWeek[] };

/** What a choice means today, or what is wrong with it. `asked` is outside input: `week` must be the word "last" or a
 *  Friday of the list made here — nothing of it is used but that one comparison. */
export async function readWeeklyChoice(supabase: SupabaseClient, asked: object, now: Date): Promise<WeeklyChoice | { error: string }> {
  const { week } = asked as Record<string, unknown>;
  if (typeof week !== "string") return { error: "Choose a week." };
  const last = lastFinishedFriday(now);
  const stored = await readStored(supabase, last);
  const weeks = pastWeeks(stored, last);
  const friday = week === "last" ? last : weeks.find((w) => w.friday === week)?.friday;
  if (!friday) return { error: "This week is not on the list." };
  return { friday, start: addDays(friday, -6), end: friday, words: weekWords(friday), ...sayWeek(weekState(friday, stored)), weeks };
}
