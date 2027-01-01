// What the block Peers shows (SPEC-0026 REQ-2613, §4a; PLAN-0017 T7): this company and its peers side by side, the six measures, each
// company's latest fiscal year. Every value, reason and source is made by ./view from the stored rows, as on the company's own page.
import { formatAxisDate } from "@/lib/format";
import type { PeerRows, Stored } from "./load";
import { best, FEWEST_PEERS, PEER_ROWS } from "./peer-rules";
import { buildPage, NET_CASH, NO_DIVISOR, NO_MEANING, type Detail, type Page, type Report } from "./view";
import { NOT_CALCULATED, upper } from "./words";

/** Whether /companies/compare exists (PLAN-0017 T8 built it): its address is `compareHref`, which lib/companies/compare.ts `parseChoice` reads. */
export const COMPARE_PAGE: boolean = true;

export type PeerColumn = { id: string; /** The ticker, or the name of a company without one. */ short: string; ticker: string | null; name: string; href: string; end: string };
export type PeerCell = { text: string; value: number | null; reason: string | null; best: boolean; detail: Detail };
export type PeerRow = { id: string; label: string; /** The everyday name, where the definition has one. */ short?: string; words: string; cells: PeerCell[] };
export type Peers = {
  company: string;
  /** This company first, then its peers in their order. */
  columns: PeerColumn[];
  /** The fiscal year of all of them, when all end on one day; else each column names its own. */
  period: string | null;
  rows: PeerRow[];
  /** The figures that rest on a failed audit check, company by company. */
  failed: string[];
  chosen: boolean;
  none: string | null;
  /** How many are missing for a set of four. */
  missing: number;
  compare: string | null;
  options: { id: string; text: string; same: boolean }[];
  /** The reports behind the peers' figures; their places go on after those of the page. */
  reports: Report[];
  /** The peers with a reason for each, from all companies of the SEC (D-761 point 3); null: none proposed yet, and the site's own stand alone. */
  list: PeerList | null;
};
export type PeerItem = { cik: string; ticker: string; name: string; /** Its page; null: not on the site. */ href: string | null; reason: string; quote: string | null; link: string | null; weak: boolean; his: boolean };
export type PeerList = {
  text: string;
  peers: PeerItem[];
  /** The company and its first three peers; `unread`: those of them the site has not read. */
  compare: { href: string; with: string[]; unread: string[] } | null;
};

const HIS_OWN = "You chose it.";
function listOf(own: Stored, rows: NonNullable<PeerRows["list"]>): PeerList {
  const peers = rows.peers.map(({ cik, ticker, name, site, his, proposed }) => ({
    cik, ticker, name, his, href: site ? `/companies/${encodeURIComponent(site.ticker ?? site.id)}` : null,
    reason: proposed?.reason ?? HIS_OWN, quote: proposed?.quote ?? null, link: proposed?.link ?? null, weak: proposed?.weak ?? false,
  }));
  const few = peers.length < FEWEST_PEERS ? ` ${peers.length ? `Only ${peers.length} so far` : "None so far"}; add one yourself, or wait for the next reading.` : "";
  const first = peers.slice(0, 3).map(({ ticker }) => ticker);
  const href = compareHref([own.company.ticker, ...first]);
  return {
    text: (rows.confirmed ? "Peers confirmed by you." : "Proposed from all companies that report to the SEC, the best evidence first.") + few,
    peers,
    compare: href ? { href, with: first, unread: rows.peers.slice(0, 3).filter(({ site }) => !site).map(({ ticker }) => ticker) } : null,
  };
}

/** The address of Compare with this company and its first three peers, or null while there is no such page. */
export function compareHref(tickers: (string | null)[], exists = COMPARE_PAGE): string | null {
  const known = tickers.filter((ticker) => ticker !== null).slice(0, 4);
  return exists && tickers[0] && known.length > 1 ? `/companies/compare?companies=${known.map(encodeURIComponent).join(",")}` : null;
}

export function buildPeers(own: Stored, page: Page, rows: PeerRows): Peers {
  const reports: Report[] = [];
  const all = rows.peers.length ? [{ company: own.company, page, from: 0 }, ...rows.stored.map((stored) => {
    const its = buildPage({ ...own, ...stored, reading: null, industry: null, checks: [] });
    const from = page.reports.length + reports.length;
    reports.push(...its.reports);
    return { company: stored.company, page: its, from };
  })] : [];
  const short = ({ company }: (typeof all)[number]): string => company.ticker ?? company.name;

  const cellOf = (one: (typeof all)[number], id: string) => {
    const last = one.page.years.at(-1);
    const row = last && one.page.more.measures.find((r) => r.id === id);
    const cell = row?.cells[one.page.years.length - 1];
    const found = row?.details.find((d) => d.period === last?.name);
    if (!last || !cell || !found) return { value: null, reason: NOT_CALCULATED, failed: false, netCash: false, text: "no figure", detail: { period: last?.name ?? "No fiscal year read yet", text: `${upper(NOT_CALCULATED)}.`, empty: true, from: [], reports: [], notes: [] } };
    const netCash = cell.full.startsWith(upper(NET_CASH));
    const meaningless = cell.reason === NO_DIVISOR || cell.full.startsWith(upper(NO_MEANING));
    const detail: Detail = { ...found, reports: found.reports.map((n) => n + one.from), notes: one.from ? found.notes.map((note) => note.replace("stands under “More detail”", "stands on its own page under “More detail”")) : found.notes };
    return { value: cell.value, reason: cell.reason, failed: cell.failed.length > 0, netCash, text: meaningless ? NO_MEANING : cell.reason === null ? cell.text : "no figure", detail };
  };

  const table = PEER_ROWS.flatMap((id) => {
    const definition = own.definitions.filter((d) => d.id === id).reduce<Stored["definitions"][number] | null>((a, b) => (a && a.version > b.version ? a : b), null);
    if (!definition) return [];
    const cells = all.map((one) => cellOf(one, id));
    // a row without any figure is not shown; "not meaningful" is something to read
    if (!cells.some((cell) => cell.value !== null || cell.text === NO_MEANING)) return [];
    const top = best(definition, cells);
    return [{ id, label: definition.label, short: definition.short ?? undefined, words: definition.words, cells: cells.map(({ text, value, reason, failed, detail }, i) => ({ text, value, reason, failed, detail, best: top.includes(i) })) }];
  });

  const ends = new Set(all.map((one) => one.page.years.at(-1)?.end));
  return {
    company: own.company.id,
    columns: all.map((one) => {
      const end = one.page.years.at(-1)?.end;
      return { id: one.company.id, short: short(one), ticker: one.company.ticker, name: one.company.name, href: `/companies/${encodeURIComponent(one.company.ticker ?? one.company.id)}`, end: end ? formatAxisDate(end) : "not read yet" };
    }),
    period: ends.size === 1 ? (page.years.at(-1)?.name ?? null) : null,
    rows: table.map(({ cells, ...row }) => ({ ...row, cells: cells.map(({ text, value, reason, best: top, detail }) => ({ text, value, reason, best: top, detail })) })),
    failed: all.flatMap((one, i) => {
      const labels = table.filter((row) => row.cells[i].failed && row.cells[i].value !== null).map((row) => row.short ?? row.label);
      return labels.length ? [`${short(one)}: ${labels.join(", ")}`] : [];
    }),
    chosen: rows.chosen,
    none: rows.none,
    missing: Math.max(0, FEWEST_PEERS - rows.peers.length),
    compare: compareHref(all.map(({ company }) => company.ticker)),
    options: rows.others.map(({ company, same }) => ({ id: company.id, text: company.ticker ? `${company.ticker}, ${company.name}` : company.name, same })),
    reports,
    list: rows.list && listOf(own, rows.list),
  };
}
