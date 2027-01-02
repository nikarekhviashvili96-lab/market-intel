// "Add a company" (SPEC-0026 REQ-2602, REQ-2625; PLAN-0017 T9): what the box in the browser and the site's server both need. Plain
// words and one rule; nothing here reads or starts anything.

/** How long a company asked for counts as on its way; so long the list looks again by itself. The run may take 30 minutes at most
 *  (companies.yml), and reads a company in a few. */
export const OPEN_MS = 15 * 60_000;
export const OPEN_MINUTES = OPEN_MS / 60_000;

/** New companies a day in Tbilisi, those for the list and those for a comparison together, asked for here or given by hand in GitHub: the job's
 *  own number (ingest/companies/job.py MOST_A_DAY; tests/companies-add.test.ts holds the two together). Every sentence takes it from here. */
export const MOST_A_DAY = 20;
export const DAY_FULL = `${MOST_A_DAY} new companies a day is the limit, those for a comparison and those added by hand included.`;

/** The table's own rule for a ticker (companies.additions); the letters as they are typed, small ones too. */
const TYPED = /^[a-z0-9][a-z0-9.-]{0,14}$/i;
export const BAD_TICKER = "Type a ticker of at most 15 letters, digits, dots or hyphens, for example MSFT or BRK.B.";

/** Outside input: the ticker as the table takes it, or null. */
export function cleanTicker(raw: unknown): string | null {
  const text = typeof raw === "string" ? raw.trim() : "";
  return TYPED.test(text) ? text.toUpperCase() : null;
}

/** The SEC and the stored rows write BRK-B where a person may write BRK.B. */
export const sameTicker = (ticker: string): string => ticker.toUpperCase().replaceAll(".", "-");
/** Whether a suggestion has exactly the ticker typed. */
export const sameListing = (typed: string, symbol: string): boolean => sameTicker(typed.trim()) === sameTicker(symbol);

export type CompanySuggestion = {
  source: string;
  symbol: string;
  name: string;
  /** The source's own spelling, which is searched too. */
  legal?: string;
  /** Null when the list names none. */
  exchange: string | null;
  /** Country, kind and whether structured figures exist, in one line; not there when nothing is known. */
  about?: string;
  /** The page of the company when it is on the site already, and the ticker it has there. */
  site: { href: string; ticker: string | null; /** It was read for a comparison only and is not on his list. */ comparison?: boolean } | null;
};
export type CompanyAnswer = { ok: true; suggestions: CompanySuggestion[] } | { ok: false; message: string };

export type CompanyLink = { href: string; name: string };
/** The line under the box. `left`: the milliseconds the list still looks again by itself; null when nothing is on its way. */
export type Said = { text: string; link: CompanyLink | null; bad: boolean; left: number | null };
