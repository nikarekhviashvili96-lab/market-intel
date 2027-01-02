// What the list of companies says of each (SPEC-0026 REQ-2602, REQ-2622, REQ-2625), from the stored rows.
import { formatDate } from "@/lib/format";
import { DAY_FULL, OPEN_MINUTES, OPEN_MS, type CompanyLink, type CompanySuggestion, type Said } from "./ask";
import { noIndustry, playbookOf } from "./playbooks";
import { ALREADY, sameTicker, type CompanyRow, type Listed, type Reading } from "./load";

export type ListRow = { id: string; href: string | null; name: string; facts: string[]; state: string; note: string | null };

/** The sentence of a company the site has no figures for; null for one it has. `stored`: whether any is stored, which a company from outside the
 *  group "US companies" may or may not have. */
export const noFiguresBecause = (company: Pick<CompanyRow, "kind" | "accounting_rules">, stored = false): string | null =>
  company.kind === "financial"
    ? "A bank, an insurer or another financial company comes with the banks’ method, which is built after stage 2. The measures of this page do not fit it, so none is shown."
    : company.accounting_rules !== "us_gaap" && !stored
      ? "Not covered yet: this company does not report under US accounting rules, so no figure of it is stored."
      : null;

/** The newest reading that says how the company's figures stand; that it was asked for a second time says nothing of them. */
const newestOf = (readings: Reading[], company: string): Reading | null => readings.find((r) => r.company_id === company && r.outcome !== ALREADY) ?? null;

/** What a company's newest reading leaves to say: that it failed, or what the owner must know of it. */
export function readingNote(reading: Reading | null): string | null {
  if (!reading) return null;
  if (reading.outcome === "stored") return reading.detail?.startsWith("The SEC now gives other figures") ? reading.detail : null;
  return `Could not be refreshed on ${formatDate(reading.ended_at.slice(0, 10))}; what was stored before is shown.${reading.detail ? ` ${reading.detail}` : ""}`;
}

const STATES: Record<string, string> = {
  "unknown ticker": "Unknown ticker",
  "day limit reached": "Waiting for another day",
  "could not be refreshed": "Could not be read",
  failed: "Could not be read",
};

/** A company asked for that is not on the site. */
export const wishState = (reading: Reading | null): { state: string; note: string | null } =>
  reading ? { state: STATES[reading.outcome] ?? "Asked for", note: reading.detail } : { state: "Waiting to be read", note: null };

export const linkOf = (company: Pick<CompanyRow, "id" | "name" | "ticker">): CompanyLink => ({ href: `/companies/${encodeURIComponent(company.ticker ?? company.id)}`, name: company.name });

/** The companies of his list as the search field offers them (Compare, and the choice of a company to value). */
export const mineOf = (companies: CompanyRow[]): CompanySuggestion[] =>
  companies.map((company) => ({ source: "list", symbol: company.ticker ?? company.id, name: company.name, legal: company.legal, exchange: null, site: { href: linkOf(company).href, ticker: company.ticker } }));

/** The milliseconds a wish without an answer still counts as on its way; 0 when it has taken too long. */
const leftOf = (asked: string, now: Date): number => Math.max(0, Date.parse(asked) + OPEN_MS - now.getTime());

/** In the list, of a wish without an answer. That no answer came is all the site knows: it does not ask GitHub. */
const openState = (asked: string, now: Date): { state: string; note: string | null } =>
  leftOf(asked, now) ? { state: "Waiting to be read", note: null } : { state: "No answer came", note: "The reading did not start, or it failed. Add it again." };

/** How the reading of a company asked for stands where it is waited for: on its way (`left`), or why there is nothing. */
export function waitingOf(asked: string, reading: Reading | null, now: Date): { text: string; left: number | null } {
  if (reading) {
    const { state, note } = wishState(reading);
    return { text: `${state}.${note ? ` ${note}` : ""}`, left: null };
  }
  const left = leftOf(asked, now);
  return left ? { text: "Reading, a few minutes. It shows here by itself.", left } : { text: `No answer came within ${OPEN_MINUTES} minutes: the reading failed, did not start, or still waits behind another one.`, left: null };
}

/** So long after a press the line under the box still speaks of it. */
const SAID_MS = 60 * 60_000;

/** The line under the box (REQ-2625): how the company asked for last stands. Null when none was asked for within the last hour. */
export function saidOf({ companies, readings, wishes }: Listed, now: Date): Said | null {
  const wish = wishes[0]; // the newest one
  if (!wish || now.getTime() - Date.parse(wish.created_at) >= SAID_MS) return null;
  const { ticker } = wish;
  const say = (text: string, bad = false, link: CompanyLink | null = null): Said => ({ text, link, bad, left: null });
  const reading = readings.find((r) => r.addition_id === wish.id);
  if (!reading) {
    const left = leftOf(wish.created_at, now);
    return left
      ? { ...say(`${ticker} waits to be read. The list updates by itself for ${OPEN_MINUTES} minutes.`), left }
      : say(`No answer about ${ticker} came within ${OPEN_MINUTES} minutes. Add it again to start a new reading.`, true);
  }
  const company = companies.find((c) => c.id === reading.company_id);
  const link = company ? linkOf(company) : null;
  if (reading.outcome === ALREADY) return say(`${ticker} is already on the site.`, false, link);
  if (reading.outcome === "stored") {
    if (company?.kind === "financial") return say(`${ticker} is on the list with its name only. Banks and other financial companies come later.`, false, link);
    if (company && company.accounting_rules !== "us_gaap") return say(`${ticker} is on the site. It is not one of the US companies: its page shows what its annual reports give.`, false, link);
    return say(`${ticker} is on the site.`, false, link);
  }
  if (reading.outcome === "unknown ticker") return say(`The SEC’s list has no company with the ticker ${ticker}. Nothing was added.`, true);
  if (reading.outcome === "day limit reached") return say(`${ticker} was not read: ${DAY_FULL} Add it again after midnight in Tbilisi.`, true);
  return say(`${ticker} could not be read. The list says why.`, true);
}

/** `wishes` and `readings` come newest first. */
export function listRows({ companies, readings, wishes, industries }: Listed, now: Date): ListRow[] {
  const industry = new Map(industries.map((one) => [one.company_id, playbookOf(one.playbook)?.title ?? noIndustry(one.playbook)]));
  const there = new Set(companies.flatMap((c) => c.ticker ?? []));
  // the readings come newest first, so the first one found is the newest
  const rows = companies.map((c): ListRow => ({
    id: c.id,
    href: linkOf(c).href,
    name: c.name,
    facts: [...(c.ticker ? [c.ticker] : []), industry.get(c.id) ?? (c.kind === "ordinary" ? noIndustry(null) : c.financial_kind === "other" ? "financial company" : c.financial_kind ?? "financial company")],
    state: c.latest_filed ? `Latest report filed ${formatDate(c.latest_filed)}` : c.kind === "financial" ? "Comes with the banks’ method" : "Not covered yet",
    note: readingNote(newestOf(readings, c.id)),
  }));
  const told = new Set<string>();
  for (const wish of wishes) {
    const ticker = sameTicker(wish.ticker);
    const reading = readings.find((r) => r.addition_id === wish.id) ?? null;
    // the newest wish for a ticker speaks for it; one that is on the site stands above
    if (told.has(ticker) || there.has(ticker)) continue;
    told.add(ticker);
    if (reading?.outcome === "stored" || reading?.outcome === ALREADY) continue;
    rows.push({ id: wish.id, href: null, name: wish.ticker, facts: [`Asked for on ${formatDate(wish.created_at.slice(0, 10))}`], ...(reading ? wishState(reading) : openState(wish.created_at, now)) });
  }
  return rows;
}
