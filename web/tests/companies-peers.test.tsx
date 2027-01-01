// PLAN-0017 T7 (SPEC-0026 REQ-2613, REQ-2615; AC-2613): Peers on a company's page, on INVENTED companies (e2e/companies-sample.ts), the
// proposal made by code, the rule of "best" beside that of the job, and the owner's choice.
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ role: "owner" as string | null, user: "owner-id" as string | null, refusal: null as { code: string } | null, companies: [] as Record<string, unknown>[], inserts: [] as unknown[], asked: [] as string[], refreshed: 0 }));
vi.mock("next/cache", () => ({ refresh: () => void db.refreshed++ }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: db.user ? { id: db.user } : null } }) },
    schema: () => ({
      rpc: async () => ({ data: db.role, error: null }),
      from: (table: string) => (db.asked.push(table), {
        select: () => ({ in: async (_: string, ids: string[]) => ({ data: db.companies.filter((c) => ids.includes(c.id as string)), error: null }) }),
        insert: async (rows: unknown) => (db.refusal ? { error: db.refusal } : (db.inserts.push([table, rows]), { error: null })),
      }),
    }),
  }),
}));

import { addToList, choosePeers } from "@/app/companies/actions";
import CompanyView from "@/app/companies/CompanyView";
import { companiesTables, withPeers } from "@/e2e/companies-sample";
import { loadCompany, type CompanyRow } from "@/lib/companies/load";
import { best, PEER_ROWS, proposePeers } from "@/lib/companies/peer-rules";
import { buildPeers, compareHref, type Peers } from "@/lib/companies/peers";
import { buildShown } from "@/lib/companies/periods";

const ROOT = path.resolve(__dirname, "../..");
const read = <T,>(name: string) => JSON.parse(readFileSync(path.join(ROOT, name), "utf8")) as T;
type Measure = { id: string; unit: "money" | "percent" | "times"; better: "high" | "low" | "none"; places: string[] };
const REGISTRY = read<{ measures: Measure[] }>("ingest/companies/measures.json").measures;
type Tables = Record<string, Row[]>;
const OWNER = "00000000-0000-4000-8000-00000000abcd";

/** A data API over these rows, as far as the loader asks it. */
function api(tables: Tables, broken: string[] = []) {
  const from = (table: string) => {
    let rows = [...(tables[table] ?? [])];
    let ends = [0, Infinity];
    const query = {
      select: () => query,
      eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), query),
      neq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] !== v)), query),
      in: (c: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(r[c]))), query),
      order: () => query,
      limit: (n: number) => ((ends = [0, n - 1]), query),
      range: (a: number, b: number) => ((ends = [a, b]), query),
      then: (done: (answer: unknown) => unknown) => Promise.resolve(broken.includes(table) ? { data: null, error: { message: "refused" } } : { data: rows.slice(ends[0], ends[1] + 1), error: null, count: rows.length }).then(done),
    };
    return query;
  };
  return { schema: () => ({ from }) } as never;
}
async function opened(tables: Tables, broken: string[] = []) {
  const found = await loadCompany(api(tables, broken), { ticker: "ZZTOOL" });
  if (found.is !== "company") throw new Error(found.is);
  const page = buildShown(found.stored, "year").page;
  const peers = found.peers && buildPeers(found.stored, page, found.peers);
  const doc = new DOMParser().parseFromString(renderToStaticMarkup(<CompanyView page={page} peers={peers} />), "text/html");
  return { page, peers: peers!, doc, block: doc.querySelector('[data-testid="peers"]')! };
}
const six = withPeers(companiesTables(), 6);
const idOf = (ticker: string) => six.company_list.find((c) => c.ticker === ticker)!.id as string;
const chosen = (...tickers: string[]): Tables => ({ ...six, peers_current: tickers.map((ticker, i) => ({ company_id: idOf("ZZTOOL"), created_by: OWNER, place: i + 1, peer_id: idOf(ticker) })) });
const tickers = (peers: Peers) => peers.columns.map((c) => c.short);
const cells = (peers: Peers, id: string) => peers.rows.find((r) => r.id === id)!.cells;

describe("best, as ingest/companies/measures.py decides it", () => {
  const cases = read<{ about: string; measure: string; net_cash?: boolean; row: { value: string | null; failed?: boolean }[]; best: number[] }[]>("tests/fixtures/companies_best.json");
  it("there are cases, the owner's exception among them", () => expect([cases.length >= 13, cases.some((one) => one.net_cash)]).toEqual([true, true]));
  it.each(cases.map((one) => [one.about, one] as const))("%s", (_, one) => {
    const row = one.row.map(({ value, failed = false }) => ({ value: value === null ? null : Number(value), failed, netCash: Number(value) < 0 && one.net_cash }));
    expect(best(REGISTRY.find((m) => m.id === one.measure)!, row)).toEqual(one.best);
  });
  it("net debt to EBITDA below zero without more cash than debt is never the best", () => {
    expect(best(REGISTRY.find((m) => m.id === "net_debt_to_ebitda")!, [{ value: -3, failed: false, netCash: false }, { value: 1, failed: false }, { value: 2, failed: false }])).toEqual([1]);
  });
  it("the six rows are those the registry places in Peers", () => {
    expect([...PEER_ROWS].sort()).toEqual(REGISTRY.filter((m) => m.places.includes("peers")).map((m) => m.id).sort());
  });
});

describe("the proposal (REQ-2613)", () => {
  const company = (id: string) => ({ id, name: `Company ${id}` }) as CompanyRow;
  const others = ["a", "b", "c", "d", "e", "f", "g", "h"].map(company);
  const books = new Map<string, (string | null)[]>([["own", ["retail", null]], ...others.map(({ id }) => [id, ["retail", null]] as [string, (string | null)[]])]);
  const revenue = new Map<string, number | null>([["own", 100], ["a", 500], ["b", 90], ["c", 120], ["d", 100], ["e", null], ["f", 60], ["g", 300]]);
  it("the nearest in revenue first, at most six; without a revenue last; not read yet, not at all", () => {
    expect(proposePeers("own", others, books, revenue).peers).toEqual(["d", "b", "c", "f", "g", "a"]);
    expect(proposePeers("own", others.filter(({ id }) => id !== "a"), books, revenue).peers).toEqual(["d", "b", "c", "f", "g", "e"]);
  });
  it("a second playbook counts, on both sides; another playbook does not", () => {
    const mixed = new Map([["own", ["software", "retail"]], ["a", ["consumer-staples", "retail"]], ["b", ["software", null]], ["c", ["consumer-staples", null]]]);
    expect(proposePeers("own", others, mixed, revenue).same).toEqual(["a", "b"]);
  });
  it("none without a playbook, or when nobody shares it, with the reason", () => {
    for (const mine of [undefined, ["none", null]]) {
      const found = proposePeers("own", others, new Map([...books, ["own", mine ?? []], ["a", ["none", null]]]), revenue);
      expect(found).toEqual({ peers: [], same: [], none: "No peers are proposed, because this company has no industry playbook." });
    }
    expect(proposePeers("own", others, new Map([["own", ["retail", null]]]), revenue).none).toBe("No peers are on the site yet: no other company here has the playbook “Retail”.");
  });
  it("companies that share the playbook and were not read yet are not denied (C3)", () => {
    const found = proposePeers("own", others.slice(0, 2), books, new Map([["own", 100]]));
    expect([found.peers, found.same]).toEqual([[], ["a", "b"]]);
    expect(found.none).toBe("No peers yet: the companies on the site with the playbook “Retail” have not been read yet.");
  });
});

describe("the block on the page", () => {
  it("six proposed peers beside the company, the six measures, and which is best", async () => {
    const { peers, block } = await opened(six);
    expect(tickers(peers)).toEqual(["ZZTOOL", "ZZGEAR", "ZZBOLT", "ZZCAST", "ZZRAIL", "ZZPUMP", "ZZAERO"]);
    expect(peers.rows.map((r) => r.id)).toEqual(PEER_ROWS);
    expect(block.textContent).toContain("Proposed: the same industry, nearest in revenue.");
    expect(block.textContent).not.toContain("more needed");
    const top = Object.fromEntries(peers.rows.map((r) => [r.id, r.cells.flatMap((c, i) => (c.best ? [peers.columns[i].short] : []))]));
    // ZZBOLT's margin is higher, and rests on a failed check; ZZGEAR has more cash than debt
    expect(top).toEqual({ revenue_shown: [], revenue_growth: ["ZZRAIL"], operating_margin: ["ZZGEAR"], return_on_operating_assets: ["ZZGEAR"], net_debt_to_ebitda: ["ZZGEAR"], free_cash_flow_margin: ["ZZGEAR", "ZZPUMP"] });
    expect([...block.querySelectorAll("[data-best]")].map((el) => el.textContent)).toEqual(Array(6).fill("best"));
    expect(peers.failed).toEqual(["ZZTOOL: Revenue growth, Return on capital", "ZZBOLT: Operating margin"]);
    // the everyday names on the page, the exact ones behind the tap (D-762)
    expect([...block.querySelectorAll("tbody th")].map((th) => th.textContent)).toEqual(["Revenue", "Revenue growth", "Operating margin", "Return on capital", "Net debt to EBITDA", "Free cash flow margin"]);
    expect(block.querySelector('[data-testid="peers-failed"]')!.textContent).toContain("never marked as best");
  });
  it("every company has its tile, in the table's heads and on the phone's buttons; one without a ticker has initials and no picture", async () => {
    const { block } = await opened({ ...six, company_list: six.company_list.map((c) => (c.ticker === "ZZPUMP" ? { ...c, ticker: null } : c)) });
    const tiles = (all: NodeListOf<Element>) => [...all].map((el) => [el.querySelectorAll("[data-logo]").length, el.querySelectorAll("img").length]);
    const heads = tiles(block.querySelectorAll('thead th[scope="col"]:not(:first-child)'));
    expect(heads).toHaveLength(7);
    expect(heads.filter(([tile]) => tile !== 1)).toEqual([]);
    expect(heads.filter(([, picture]) => picture === 0)).toHaveLength(1);
    const buttons = tiles(block.querySelectorAll("button[aria-pressed]"));
    expect(buttons.length).toBeGreaterThan(0);
    expect(buttons.filter(([tile]) => tile !== 1)).toEqual([]);
  });
  it("every value is a stored one, with its own report; an empty cell gives its reason behind a tap", async () => {
    const { peers, page, block } = await opened(six);
    const stored = new Set(six.measures_current.map((m) => m.value));
    const reports = [...page.reports, ...peers.reports];
    peers.rows.forEach((row) => row.cells.forEach((cell, i) => {
      if (cell.value === null) return expect(cell.detail.text.length, row.id).toBeGreaterThan(10);
      expect(stored.has(cell.value), `${row.id} ${i}`).toBe(true);
      expect(cell.detail.reports.length, `${row.id} ${i}`).toBeGreaterThan(0);
      if (i) for (const n of cell.detail.reports) expect(reports[n].href).toBe(`https://www.sec.gov/invented/${peers.columns[i].short}`);
    }));
    expect(cells(peers, "net_debt_to_ebitda").map((c) => c.text)).toEqual(["0.37×", "net cash", "1.86×", "not meaningful", "2.74×", "0.92×", "3.15×"]);
    expect(cells(peers, "return_on_operating_assets")[3]).toMatchObject({ text: "no figure", reason: "not reported by the company", detail: { text: "Not reported by the company" } });
    for (const cell of block.querySelectorAll("td")) expect(cell.querySelector("button[data-figure]"), cell.outerHTML).not.toBeNull();
    expect(block.textContent).not.toMatch(/Sources?:|†|restated|not reported/i);
  });
  it("each company's own latest year: named in its column when they differ, once when they are one", async () => {
    const { peers, block } = await opened(six);
    expect(peers.period).toBeNull();
    expect(peers.columns.map((c) => c.end).slice(0, 4)).toEqual(["Jun 2026", "Jun 2026", "Dec 2025", "Sep 2026"]);
    expect(block.querySelectorAll("thead th")[3].textContent).toBe("IBZZBOLTDec 2025");
    const same = await opened(chosen("ZZGEAR", "ZZPUMP"));
    expect(same.peers.period).toBe("Fiscal 2026, ended Jun 30, 2026");
    expect(same.block.querySelectorAll("thead th")[2].textContent).toBe("IGZZGEAR");
  });
  it("three on the site: those three, and that one is missing; none: the sentence, no table", async () => {
    const three = await opened(withPeers(companiesTables(), 3));
    expect([tickers(three.peers).length, three.block.querySelector('[data-testid="peers-which"]')!.textContent]).toEqual([4, "Proposed: the same industry, nearest in revenue. 1 more needed for a set of four."]);
    const none = await opened(withPeers(companiesTables(), 0));
    expect(none.block.textContent).toContain("No peers are on the site yet");
    expect([none.block.querySelector("table"), none.block.querySelector("button")?.textContent]).toEqual([null, "Choose"]);
    // no other company at all: nothing to choose from
    expect((await opened(companiesTables())).block.querySelector("button")).toBeNull();
  });
  it("the owner's choice wins, in his order, another industry's too", async () => {
    const { peers, block } = await opened(chosen("ZZSHOP", "ZZAERO"));
    expect([tickers(peers), peers.chosen, peers.missing]).toEqual([["ZZTOOL", "ZZSHOP", "ZZAERO"], true, 2]);
    expect(block.textContent).toContain("Peers confirmed by you. 2 more needed for a set of four.");
    expect(peers.options.filter((o) => !o.same).map((o) => o.text)).toEqual(["ZZSHOP, Invented Stores"]);
  });
  it("a chosen peer that became a bank, or files under other rules, leaves the set and the window (C2)", async () => {
    const his = chosen("ZZGEAR", "ZZBOLT", "ZZPUMP");
    for (const change of [{ kind: "financial", financial_kind: "bank" }, { accounting_rules: "ifrs" }]) {
      const { peers } = await opened({ ...his, company_list: his.company_list.map((c) => (c.ticker === "ZZGEAR" ? { ...c, ...change } : c)) });
      expect([tickers(peers), peers.chosen, peers.missing]).toEqual([["ZZTOOL", "ZZBOLT", "ZZPUMP"], true, 2]);
      expect(peers.options.map((o) => o.id)).not.toContain(idOf("ZZGEAR"));
    }
  });
  it("a row without any figure is not shown", async () => {
    const without = { ...six, measures_current: six.measures_current.map((m) => (m.measure_id === "free_cash_flow_margin" ? { ...m, value: null, reason: "not reported by the company" } : m)) };
    expect((await opened(without)).peers.rows.map((r) => r.id)).toEqual(PEER_ROWS.slice(0, 5));
  });
  it("peers that cannot be read take nothing from the page", async () => {
    const { peers, doc, block } = await opened(six, ["peers_current"]);
    expect(peers).toBeNull();
    expect(block.textContent).toContain("cannot be shown now");
    expect(doc.querySelectorAll('[data-testid="tile"]')).toHaveLength(5);
  });
  it("the way to Compare: the company and its first three, only when that page exists", async () => {
    expect(compareHref(["A", "B", null, "C", "D", "E"], true)).toBe("/companies/compare?companies=A,B,C,D");
    expect([compareHref(["A", "B"], false), compareHref(["A"], true), compareHref([null, "B", "C"], true)]).toEqual([null, null, null]);
  });
});

describe("the owner's choice, on the server", () => {
  const own = idOf("ZZTOOL");
  const [gear, bolt] = [idOf("ZZGEAR"), idOf("ZZBOLT")];
  beforeEach(() => Object.assign(db, { role: "owner", user: "owner-id", refusal: null, companies: six.company_list, inserts: [], asked: [], refreshed: 0 }));
  it("is one statement of rows in his own name", async () => {
    expect(await choosePeers(own, [bolt, gear])).toEqual({ ok: true });
    expect(db.inserts).toEqual([["peers", [{ company_id: own, created_by: "owner-id", place: 1, peer_id: bolt }, { company_id: own, created_by: "owner-id", place: 2, peer_id: gear }]]]);
    expect(db.refreshed).toBe(1);
  });
  it.each([["a viewer", { role: "viewer" }], ["no role", { role: null }], ["nobody", { user: null }]])("%s writes nothing", async (_, who) => {
    Object.assign(db, who);
    expect(await choosePeers(own, [gear])).toEqual({ ok: false, message: "Not saved: only the site's owner can do this." });
    expect([db.inserts, db.asked, db.refreshed]).toEqual([[], [], 0]);
  });
  it("the company itself, one twice, none, seven, a bank, one that is not on the site and what is no id are refused", async () => {
    const seven = six.company_list.filter((c) => c.id !== own && c.kind === "ordinary").map((c) => c.id as string);
    expect(seven).toHaveLength(7);
    for (const peers of [[own], [gear, gear], [], seven, [idOf("ZZBANK")], [OWNER], ["x"], [gear, null], "x"] as string[][]) {
      expect(await choosePeers(own, peers), JSON.stringify(peers)).toMatchObject({ ok: false, message: expect.stringContaining("not one of the list") });
    }
    expect(await choosePeers(idOf("ZZBANK"), [gear])).toMatchObject({ ok: false });
    expect([db.inserts, db.refreshed]).toEqual([[], 0]);
  });
  it("a company read for a comparison only is no peer: neither offered nor taken, until it is on his list", async () => {
    const compared = six.company_list.map((c) => (c.id === gear ? { ...c, for_comparison: true } : c));
    Object.assign(db, { companies: compared });
    expect(await choosePeers(own, [gear])).toMatchObject({ ok: false, message: expect.stringContaining("not one of the list") });
    const offered = async (company_list: Row[]) => {
      const found = await loadCompany(api({ ...six, company_list }), { ticker: "ZZTOOL" });
      return found.is === "company" ? [...found.peers!.others.map((one) => one.company.id), ...found.peers!.peers] : [];
    };
    expect(await offered(six.company_list)).toContain(gear);
    expect(await offered(compared)).not.toContain(gear);
  });
  it("the database's own refusal is said", async () => {
    db.refusal = { code: "42501" };
    expect(await choosePeers(own, [gear])).toMatchObject({ ok: false, message: expect.stringContaining("only the site's owner") });
    expect(db.refreshed).toBe(0);
  });
});

describe("“Add to my list” (the owner's order of 2026-12-30)", () => {
  beforeEach(() => Object.assign(db, { role: "owner", user: "owner-id", refusal: null, companies: [], inserts: [], asked: [], refreshed: 0 }));
  it("sets one mark in his own name; one that is there already is no error", async () => {
    expect(await addToList(OWNER)).toEqual({ ok: true });
    expect(db.inserts).toEqual([["list_marks", { company_id: OWNER, created_by: "owner-id" }]]);
    db.refusal = { code: "23505" };
    expect(await addToList(OWNER)).toEqual({ ok: true });
    db.refusal = { code: "42501" };
    expect(await addToList(OWNER)).toMatchObject({ ok: false });
    expect(db.refreshed).toBe(2);
  });
  it.each([["a viewer", { role: "viewer" }], ["no role", { role: null }], ["nobody", { user: null }]])("%s writes nothing", async (_, who) => {
    Object.assign(db, who);
    expect(await addToList(OWNER)).toEqual({ ok: false, message: "Not saved: only the site's owner can do this." });
    expect(db.inserts).toEqual([]);
  });
  it("what is no id is refused", async () => {
    for (const id of ["", "x", null, 5, `${OWNER}'`]) expect(await addToList(id as string)).toMatchObject({ ok: false });
    expect(db.inserts).toEqual([]);
  });
});
