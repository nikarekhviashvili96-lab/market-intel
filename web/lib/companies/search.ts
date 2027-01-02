// The companies suggested while the owner types (SPEC-0026 REQ-2602; the owner's order of 2026-12-30): only tickers of a list the site
// has stored itself (companies.listings, filled by the job), so no outside service hears what is typed. Eight at most, in the order the
// database gives: the ticker, the start of the name, the start of a word of it. `source` names the list; today there is the SEC's alone.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CompanyAnswer } from "./ask";
import { linkOf } from "./list";
import { loadTraits, schema, type CompanyRow } from "./load";
import { EXCEPTIONS, readableName } from "./names";
import { aboutOf, type RecordRow } from "./traits";

const MOST_LETTERS = 40;
const MOST_ROWS = 8;
type Row = { source: string; ticker: string; name: string; exchange: string | null; site_id: string | null; site_ticker: string | null } & RecordRow;

const letters = (text: string, apostrophe: "" | " "): string => text.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase().replace(/['’]/g, apostrophe).replace(/[^A-Z0-9]+/g, " ").trim();
/** The shown names whose letters differ from those of the list: "Charles Schwab" stands there as "SCHWAB CHARLES". */
const OTHERWISE = Object.entries(EXCEPTIONS).map(([listed, shown]) => [letters(shown, ""), letters(listed, "")] as const).filter(([shown, listed]) => !listed.startsWith(shown));
/** From this many letters on, the start of such a name is taken for it. */
const SURE = 4;

/** What is typed, in the forms the list may hold it: letters, digits and single spaces only, everything else parts two words. An apostrophe is
 *  written in both ways there ("MCDONALDS CORP", but "O REILLY AUTOMOTIVE INC" and "DILLARD'S, INC."), so both are asked for. */
export function queriesOf(raw: unknown): string[] {
  if (typeof raw !== "string") return [];
  const typed = raw.slice(0, MOST_LETTERS);
  const joined = letters(typed, "");
  const listed = OTHERWISE.filter(([shown]) => shown === joined || (joined.length >= SURE && shown.startsWith(joined))).map(([, name]) => name);
  // the list writes a founder's initials behind his name, the page before it: "D.R. Horton" is "HORTON D R INC"
  const turned = joined.replace(/^([A-Z]) ?([A-Z]) ([A-Z]{4,})/, "$3 $1 $2");
  return [...new Set([joined, letters(typed, " "), turned, ...listed])].filter(Boolean).slice(0, 4);
}

/** Before the migration has run there is no such function: then nothing is suggested, and the box works by the ticker as before. */
const NOT_THERE = ["PGRST202", "42883"];
type Db = ReturnType<typeof schema>;

/** The rows for one form of what was typed, with country and kind (20270102000100); before that migration has run, as the older function gives them. */
async function ask(db: Db, query: string) {
  const answer = await db.rpc("search_companies", { p_query: query });
  return answer.error && NOT_THERE.includes(answer.error.code) ? db.rpc("search_listings", { p_query: query }) : answer;
}

export async function searchCompanies(supabase: SupabaseClient, raw: unknown): Promise<CompanyAnswer> {
  const queries = queriesOf(raw);
  if (!queries.length) return { ok: true, suggestions: [] };
  const db = schema(supabase);
  const answers = await Promise.all(queries.map((query) => ask(db, query)));
  const error = answers.find((answer) => answer.error)?.error;
  if (error && NOT_THERE.includes(error.code)) return { ok: true, suggestions: [] };
  if (error || !answers.every(({ data }) => Array.isArray(data))) return { ok: false, message: "No suggestions just now: the stored list could not be read. Type the full ticker and press Add." };
  const found = answers.flatMap(({ data }) => data as Row[]);
  const data = found.filter((row, i) => found.findIndex((other) => other.source === row.source && other.ticker === row.ticker) === i).slice(0, MOST_ROWS);
  const there = [...new Set(data.flatMap((row) => row.site_id ?? []))];
  // which of them are not on his list; when it cannot be told, they count as on it, as before
  const [known, traits] = there.length ? await Promise.all([db.from("company_list").select("*").in("id", there), loadTraits(db, there)]) : [null, null];
  const compared = new Set(((known?.data ?? []) as CompanyRow[]).filter((company) => company.for_comparison).map((company) => company.id));
  return {
    ok: true,
    suggestions: data.map((row) => ({
      about: aboutOf(row, row.site_id ? traits?.get(row.site_id) : undefined) ?? undefined,
      source: row.source,
      symbol: row.ticker,
      name: readableName(row.name),
      legal: row.name,
      exchange: row.exchange,
      site: row.site_id ? { href: linkOf({ id: row.site_id, name: readableName(row.name), ticker: row.site_ticker }).href, ticker: row.site_ticker, comparison: compared.has(row.site_id) } : null,
    })),
  };
}
