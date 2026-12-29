// What the list of companies says of each (SPEC-0026 REQ-2602, REQ-2622, REQ-2625), from the stored rows.
import { formatDate } from "@/lib/format";
import { ALREADY, sameTicker, type CompanyRow, type Listed, type Reading } from "./load";

export type ListRow = { id: string; href: string | null; name: string; facts: string[]; state: string; note: string | null };

/** The sentence of a company stage 1 has no figures for; null for one it has. */
export const noFiguresBecause = (company: Pick<CompanyRow, "kind" | "accounting_rules">): string | null =>
  company.kind === "financial"
    ? "A bank, an insurer or another financial company comes with the banks’ method, which is built after stage 2. The measures of this page do not fit it, so none is shown."
    : company.accounting_rules !== "us_gaap"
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

export function listRows({ companies, readings, wishes, industries }: Listed): ListRow[] {
  const industry = new Map(industries.map((one) => [one.company_id, one.playbook.replaceAll(/[-_]/g, " ")]));
  const there = new Set(companies.flatMap((c) => c.ticker ?? []));
  // the readings come newest first, so the first one found is the newest
  const rows = companies.map((c): ListRow => ({
    id: c.id,
    href: `/companies/${encodeURIComponent(c.ticker ?? c.id)}`,
    name: c.name,
    facts: [...(c.ticker ? [c.ticker] : []), industry.get(c.id) ?? (c.kind === "ordinary" ? "industry not set yet" : c.financial_kind === "other" ? "financial company" : c.financial_kind ?? "financial company")],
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
    rows.push({ id: wish.id, href: null, name: wish.ticker, facts: [`Asked for on ${formatDate(wish.created_at.slice(0, 10))}`], ...wishState(reading) });
  }
  return rows;
}
