// The three INVENTED companies of the Companies tests (PLAN-0017 T5), as rows of the views and tables of the schema `companies`:
// tests/fixtures/companies-sample.json, which tests/companies_site_sample.py (Python) writes by running the real job on an invented
// SEC. ZZTOOL is an ordinary company with a restated revenue, a failed check, checks that could not run and empty cells; ZZBANK is a
// bank; ZZWAIT waits for its reading. ZZNONE is a ticker the SEC did not know. Read by the fake Supabase and by the unit tests.
import { readFileSync } from "node:fs";
import path from "node:path";

type Table = { columns: string[]; rows: unknown[][] };

export function companiesTables(name = "companies-sample.json"): Record<string, Record<string, unknown>[]> {
  const file = path.resolve(__dirname, "../tests/fixtures", name);
  const tables = JSON.parse(readFileSync(file, "utf8")) as Record<string, Table>;
  return Object.fromEntries(Object.entries(tables).map(([name, { columns, rows }]) => [name, rows.map((row) => Object.fromEntries(columns.map((column, i) => [column, row[i]])))]));
}

/** `tables` with three more INVENTED ordinary companies for Compare (PLAN-0017 T8), as the job made them
 *  (tests/fixtures/companies-compare-sample.json, written by the same Python command): ZZFORG, ZZMILL and ZZLOSS. */
/** What the view companies.list_measures (20261231000200) makes of the rows of measures_current: one row a company. */
export function listMeasures(measures: Record<string, unknown>[]) {
  const ids = ["operating_margin", "return_on_operating_assets", "revenue_growth", "revenue_shown"];
  const found = new Map<string, Record<string, unknown>[]>();
  for (const m of measures) {
    if (m.segment !== null || m.basis !== "fiscal year" || m.fiscal_year === null || !ids.includes(String(m.measure_id))) continue;
    const one = { id: m.measure_id, year: m.fiscal_year, end: m.period_end, value: m.value, reason: m.reason, detail: m.detail, failed: m.failed_checks };
    found.set(String(m.company_id), [...(found.get(String(m.company_id)) ?? []), one]);
  }
  return [...found].map(([company_id, results]) => ({ company_id, results }));
}

export function withCompared(tables: ReturnType<typeof companiesTables>): ReturnType<typeof companiesTables> {
  const more = companiesTables("companies-compare-sample.json");
  return Object.fromEntries(Object.entries(tables).map(([name, rows]) => [name, [...rows, ...(more[name] ?? [])]]));
}

/** `tables` with one more INVENTED company (tests/fixtures/companies-river-sample.json, by the same Python command): ZZBURN, whose newest
 *  year has an operating cash flow below nought, for the cash river. */
export function withRiver(tables: ReturnType<typeof companiesTables>): ReturnType<typeof companiesTables> {
  const more = companiesTables("companies-river-sample.json");
  return Object.fromEntries(Object.entries(tables).map(([name, rows]) => [name, [...rows, ...(more[name] ?? [])]]));
}

/** `tables` with two INVENTED companies that have their quarters (tests/fixtures/companies-quarters-sample.json, by the same Python
 *  command): ZZGRID, whose year is the calendar year, and ZZVALE, whose year ends in January. All the others have none. */
export function withQuarters(tables: ReturnType<typeof companiesTables>): ReturnType<typeof companiesTables> {
  const more = companiesTables("companies-quarters-sample.json");
  return { ...Object.fromEntries(Object.entries(tables).map(([name, rows]) => [name, [...rows, ...(more[name] ?? [])]])), quarters_current: more.quarters_current };
}

/** ZZTOOL with an INVENTED gain on investments in its last twelve months, below operating income, and a gain on a sale in fiscal 2026. */
export function withOneOffGains(tables: ReturnType<typeof companiesTables>): ReturnType<typeof companiesTables> {
  const tool = tables.company_list.find((row) => row.ticker === "ZZTOOL")!.id;
  const given: Record<string, number> = { "outside_business last twelve months": 1_450_000_000, "one_off_disposals fiscal year": 860_000_000, "operating_income_without_disposals fiscal year": 850_000_000 };
  return {
    ...tables,
    measures_current: tables.measures_current.map((row) => {
      const value = given[`${row.measure_id} ${row.basis}`];
      return value === undefined || row.company_id !== tool || (row.basis === "fiscal year" && row.fiscal_year !== 2026) ? row : { ...row, value, reason: null, detail: null, currency: "USD" };
    }),
  };
}

type Values = Record<"revenue_growth" | "operating_margin" | "return_on_operating_assets" | "net_debt_to_ebitda" | "free_cash_flow_margin", number | string>;
type Peer = { ticker: string; name: string; playbook: string; revenue: number; end: string; values: Values; netCash?: boolean; failed?: string };
const NO_DIVISOR = "no meaningful value, because it would divide by zero or by a loss";
const TOOLS = "industrials-and-aerospace";
/** INVENTED companies to stand beside ZZTOOL (revenue 10.24 billion), the nearest in revenue first; a text in place of a value is the
 *  reason why there is none. ZZGEAR has more cash than debt; ZZCAST a loss; ZZBOLT's margin, the highest, rests on a failed check. */
const PEERS: Peer[] = [
  { ticker: "ZZGEAR", name: "Invented Gear Company", playbook: TOOLS, revenue: 11.9e9, end: "2026-06-30", netCash: true, values: { revenue_growth: 0.064, operating_margin: 0.192, return_on_operating_assets: 0.274, net_debt_to_ebitda: -0.41, free_cash_flow_margin: 0.121 } },
  { ticker: "ZZBOLT", name: "Invented Bolt and Fastener Works", playbook: TOOLS, revenue: 8.02e9, end: "2025-12-31", failed: "operating_margin", values: { revenue_growth: 0.031, operating_margin: 0.236, return_on_operating_assets: 0.188, net_debt_to_ebitda: 1.86, free_cash_flow_margin: 0.094 } },
  { ticker: "ZZCAST", name: "Invented Castings", playbook: TOOLS, revenue: 5.4e9, end: "2026-09-30", values: { revenue_growth: -0.118, operating_margin: -0.043, return_on_operating_assets: "not reported by the company", net_debt_to_ebitda: NO_DIVISOR, free_cash_flow_margin: -0.021 } },
  { ticker: "ZZRAIL", name: "Invented Rail Equipment", playbook: TOOLS, revenue: 17.3e9, end: "2025-12-31", values: { revenue_growth: 0.142, operating_margin: 0.118, return_on_operating_assets: 0.131, net_debt_to_ebitda: 2.74, free_cash_flow_margin: 0.052 } },
  { ticker: "ZZPUMP", name: "Invented Pumps", playbook: TOOLS, revenue: 2.15e9, end: "2026-06-30", values: { revenue_growth: 0.088, operating_margin: 0.151, return_on_operating_assets: 0.169, net_debt_to_ebitda: 0.92, free_cash_flow_margin: 0.121 } },
  { ticker: "ZZAERO", name: "Invented Aircraft Parts", playbook: TOOLS, revenue: 38.6e9, end: "2025-12-31", values: { revenue_growth: 0.057, operating_margin: 0.133, return_on_operating_assets: 0.102, net_debt_to_ebitda: 3.15, free_cash_flow_margin: 0.066 } },
];
/** What the job proposes for ZZTOOL from the whole list of the SEC (D-761 point 3): two of `PEERS`, four the site has not read, one of them
 *  named by the company itself and one weak; and the stored list the search finds, with one more. INVENTED. */
export function withProposals(companies: Record<string, unknown>[]) {
  const of = (ticker: string) => companies.find((row) => row.ticker === ticker)!;
  const same = "The same industry at the SEC: Metalworking Machinery & Equipment;";
  const rows: [string, string, string, string, string, string | null][] = [
    ["ZZVISE", "INVENTED VISE & CLAMP CORP", "990201", "named", "The company names it as a competitor in its annual report.", "Our principal competitors are Invented Vise & Clamp and a number of smaller regional makers of tools."],
    ["ZZGEAR", "INVENTED GEAR CO", String(of("ZZGEAR").cik), "same code", `${same} revenue $11.9bn.`, null],
    ["ZZLATH", "Invented Lathe Works of North America Holdings, Inc.", "990202", "same code", `${same} revenue $8.8bn.`, null],
    ["ZZBOLT", "INVENTED BOLT", String(of("ZZBOLT").cik), "related code", "A neighbouring industry at the SEC: Cutlery, Handtools & General Hardware; revenue $8.0bn.", null],
    ["ZZANVL", "Invented Anvil Inc.", "990203", "same code, other size", `${same} but far smaller: revenue $210m.`, null],
  ];
  const proposals = rows.map(([ticker, name, peer_cik, evidence, reason, quote], n) => ({
    company_id: of("ZZTOOL").id, place: n + 1, peer_cik, ticker, name, evidence, weak: evidence === "same code, other size", reason, quote, link: quote && "https://www.sec.gov/Archives/edgar/data/990001/000099000126000001/zztool.htm",
  }));
  const listings: [string, string, string | null, string][] = [...rows.map(([ticker, name, cik]): [string, string, string | null, string] => [ticker, name, "NYSE", cik]), ["ZZSAWS", "Invented Saws Inc.", "Nasdaq", "990204"]];
  return { proposals, listings };
}

/** One of another industry: never proposed, and his to choose. */
const SHOP: Peer = { ticker: "ZZSHOP", name: "Invented Stores", playbook: "retail", revenue: 10.3e9, end: "2026-01-31", values: { revenue_growth: 0.021, operating_margin: 0.047, return_on_operating_assets: 0.143, net_debt_to_ebitda: 1.2, free_cash_flow_margin: 0.031 } };

/** `tables` with the first `count` of these companies and the shop: ZZTOOL's own rows of its last fiscal year, as the job made them,
 *  under other names, numbers and days (its amounts of money in the measure of the revenue). ZZTOOL's rows stay as they are. */
export function withPeers(tables: ReturnType<typeof companiesTables>, count: number): ReturnType<typeof companiesTables> {
  const out = Object.fromEntries(Object.entries(tables).map(([name, rows]) => [name, [...rows]]));
  const tool = tables.company_list.find((row) => row.ticker === "ZZTOOL")!;
  const measures = tables.measures_current.filter((row) => row.company_id === tool.id && row.basis === "fiscal year" && row.fiscal_year === 2026);
  [...PEERS.slice(0, count), SHOP].forEach((peer, n) => {
    const id = `00000000-0000-4000-8000-0000e000000${n + 1}`;
    const [number, paper] = [1_000_000 * (n + 1), `00000000-0000-4000-8000-0000e00000${n + 1}0`];
    const [start, year] = [`${Number(peer.end.slice(0, 4)) - 1}-${peer.end.slice(5)}`, Number(peer.end.slice(0, 4))];
    const size = peer.revenue / 10.24e9;
    const its = { company_id: id, period_start: start, period_end: peer.end };
    const links = tables.measure_figures.filter((row) => measures.some((m) => m.id === row.measure_id));
    const used = tables.figures_current.filter((row) => links.some((link) => link.figure_id === row.id));
    out.company_list.push({ ...tool, id, cik: String(990100 + n), name: peer.name, ticker: peer.ticker, year_end_month: Number(peer.end.slice(5, 7)), latest_filed: peer.end });
    out.industries_current.push({ company_id: id, playbook: peer.playbook, second_playbook: null, reason: "Invented.", created_by: null });
    out.documents.push({ id: paper, company_id: id, link: `https://www.sec.gov/invented/${peer.ticker}`, form: "10-K", kind: "annual", is_amendment: false, period_start: start, period_end: peer.end, filed: peer.end });
    out.figures_current.push(...used.map((row) => ({ ...row, ...its, period_start: row.period_start && start, id: (row.id as number) + number, document_id: paper, value: row.unit === "money" ? Math.round((row.value as number) * size) : row.value })));
    out.measure_figures.push(...links.map((row) => ({ measure_id: (row.measure_id as number) + number, figure_id: (row.figure_id as number) + number, company_id: id })));
    out.measures_current.push(...measures.map((row) => {
      const given = row.measure_id === "revenue_shown" ? peer.revenue : row.measure_id === "net_debt" ? (peer.netCash ? -6e8 : 9e8) : peer.values[row.measure_id as keyof Values];
      const none = typeof given === "string";
      return { ...row, ...its, id: (row.id as number) + number, fiscal_year: year, value: none ? null : (given ?? row.value), reason: none ? given : row.reason, restated: false, notes: [], failed_checks: peer.failed === row.measure_id ? ["the balance sheet balances"] : [] };
    }));
  });
  return out;
}
