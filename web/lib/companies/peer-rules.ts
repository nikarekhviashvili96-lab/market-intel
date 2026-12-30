// The two rules of Peers that are decided by code alone (SPEC-0026 REQ-2613, REQ-2615; PLAN-0017 T7): which companies are proposed,
// and which value of a row is the best. No figure is calculated here.
import type { CompanyRow, Definition } from "./load";
import { RULE_MEASURES } from "./not-the-business";
import { NONE, playbookOf } from "./playbooks";

/** A set holds four to six companies; with fewer the page says how many are missing. */
export const FEWEST_PEERS = 4;
export const MOST_PEERS = 6;
/** The six measures of SPEC-0026 §4a in its order: those the registry places in "peers" (held to it by tests/companies-peers.test.tsx). */
export const PEER_ROWS = ["revenue_shown", "revenue_growth", "operating_margin", "return_on_operating_assets", "net_debt_to_ebitda", "free_cash_flow_margin"];
/** With net debt, which tells a ratio below zero from cash apart from one that means nothing, and with what tells that a year holds a large one-off gain. */
export const PEER_MEASURES = [...PEER_ROWS, "net_debt", ...RULE_MEASURES];

/** The companies that share a playbook with this one, the nearest in revenue first, at most six: the revenue of each one's latest
 *  fiscal year, by the plain difference. One without a stored revenue stands last; one not read yet is not proposed. */
export function proposePeers(own: string, others: readonly CompanyRow[], books: ReadonlyMap<string, readonly (string | null)[]>, revenue: ReadonlyMap<string, number | null>): { peers: string[]; same: string[]; none: string | null } {
  const mine = (books.get(own) ?? []).filter((name): name is string => name !== null && name !== NONE);
  if (!mine.length) return { peers: [], same: [], none: "No peers are proposed, because this company has no industry playbook." };
  const same = others.filter(({ id }) => books.get(id)?.some((name) => name !== null && mine.includes(name)));
  const its = revenue.get(own) ?? null;
  const far = (id: string): number => (its === null || (revenue.get(id) ?? null) === null ? Infinity : Math.abs(revenue.get(id)! - its));
  const near = same.filter(({ id }) => revenue.has(id)).sort((a, b) => (far(a.id) === far(b.id) ? a.name.localeCompare(b.name) : far(a.id) - far(b.id)));
  const titles = mine.map((name) => `“${playbookOf(name)?.title ?? name}”`).join(" or ");
  const none = near.length ? null : same.length ? `No peers yet: the companies on the site with the playbook ${titles} have not been read yet.` : `No peers are on the site yet: no other company here has the playbook ${titles}.`;
  return { peers: near.slice(0, MOST_PEERS).map(({ id }) => id), same: same.map(({ id }) => id), none };
}

export type Compared = { value: number | null; /** It rests on a failed audit check. */ failed: boolean; /** Net debt itself is below zero: more cash than debt. */ netCash?: boolean };

/** The places of the best value in a row, as ingest/companies/measures.py `compare` and `best` decide it (both are held to
 *  tests/fixtures/companies_best.json): more than one when they are equal; none without a better direction or with fewer than two values. A
 *  value that rests on a failed audit check is left out. Of multiples the lowest is the best, but a negative one never is — except
 *  net debt to EBITDA below zero because cash is larger than debt (the owner, 2026-12-29); all such companies count as equal there and
 *  are the best together, or the one with the smallest earnings would win for that (2026-12-30). */
export function best({ id, unit, better }: Pick<Definition, "id" | "unit" | "better">, row: readonly Compared[]): number[] {
  const counts = ({ value, failed, netCash }: Compared): boolean => value !== null && !failed && !(unit === "times" && value < 0 && !(netCash && id.startsWith("net_debt_to_ebitda")));
  const values = row.filter(counts).map(({ value }) => value!);
  if (better === "none" || values.length < 2) return [];
  const top = better === "high" ? Math.max(...values) : Math.min(...values);
  return row.flatMap((one, i) => (counts(one) && (one.value === top || (unit === "times" && top < 0 && one.value! < 0)) ? [i] : []));
}
