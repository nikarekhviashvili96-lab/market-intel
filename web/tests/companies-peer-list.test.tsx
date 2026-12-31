// D-761 point 3 (SPEC-0026 REQ-2613): the peers proposed from all companies of the SEC, under the owner's own words. INVENTED companies.
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;
const db = vi.hoisted(() => ({ role: "owner" as string | null, user: "owner-id" as string | null, refusal: null as { code: string } | null, broken: {} as Record<string, string>, tables: {} as Record<string, Record<string, unknown>[]>, inserts: [] as unknown[], refreshed: 0 }));
vi.mock("next/cache", () => ({ refresh: () => void db.refreshed++ }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined, refresh: () => undefined }) }));

/** A data API over the rows of `db`, as far as the loader and the actions ask it. */
const api = vi.hoisted(() => () => {
  const from = (table: string) => {
    let rows = [...(db.tables[table] ?? [])];
    let ends = [0, Infinity];
    const query = {
      select: () => query, order: () => query,
      eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), query),
      neq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] !== v)), query),
      in: (c: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(r[c]))), query),
      limit: (n: number) => ((ends = [0, n - 1]), query),
      range: (a: number, b: number) => ((ends = [a, b]), query),
      then: (done: (answer: unknown) => unknown) => Promise.resolve(db.broken[table] ? { data: null, error: { code: db.broken[table], message: "x" } } : { data: rows.slice(ends[0], ends[1] + 1), error: null, count: rows.length }).then(done),
      insert: async (added: unknown) => (db.refusal ? { error: db.refusal } : (db.inserts.push([table, added]), { error: null })),
    };
    return query;
  };
  return { auth: { getUser: async () => ({ data: { user: db.user ? { id: db.user } : null } }) }, schema: () => ({ from, rpc: async () => ({ data: db.role, error: null }) }) };
});
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => api() }));

import { addPeer, confirmPeers, removePeer } from "@/app/companies/actions";
import CompanyView from "@/app/companies/CompanyView";
import { companiesTables, withPeers } from "@/e2e/companies-sample";
import { loadCompany } from "@/lib/companies/load";
import { peerSet, type PeerWord, type Proposed } from "@/lib/companies/peer-set";
import { buildPeers } from "@/lib/companies/peers";
import { buildShown } from "@/lib/companies/periods";

const proposal = (place: number, more: Partial<Proposed> = {}): Proposed => ({ place, peer_cik: String(700 + place), ticker: `ZP${place}`, name: `Invented Peer ${place}`, evidence: "same code", weak: false, reason: `Reason ${place}.`, quote: null, link: null, ...more });
const word = (cik: number, choice: PeerWord["choice"], at = 1): PeerWord => ({ peer_cik: String(cik), choice, created_at: `2026-12-31T00:00:${String(at).padStart(2, "0")}Z` });
const eight = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => proposal(n));
const ciks = (...given: Parameters<typeof peerSet>) => peerSet(...given).peers.map(({ cik }) => Number(cik));

describe("his words over the proposal", () => {
  it("six of the proposal, the best first; what he removed makes room for the next and never comes back", () => {
    expect(ciks(eight, [])).toEqual([701, 702, 703, 704, 705, 706]);
    expect(ciks(eight, [word(702, "removed")])).toEqual([701, 703, 704, 705, 706, 707]);
    const later = [proposal(1, { peer_cik: "702" }), proposal(2, { peer_cik: "799" })];
    expect(ciks(later, [word(702, "removed")])).toEqual([799]);
  });
  it("weak ones fill up to four, no further, and stay marked", () => {
    const thin = [proposal(1), proposal(2), ...[3, 4, 5, 6].map((n) => proposal(n, { weak: true, evidence: "size" }))];
    expect(ciks(thin, [])).toEqual([701, 702, 703, 704]);
    expect(ciks([1, 2, 3, 4, 5].map((n) => proposal(n, n < 5 ? {} : { weak: true })), [])).toEqual([701, 702, 703, 704]);
    expect(peerSet(thin, []).peers.map((peer) => peer.proposed!.weak)).toEqual([false, false, true, true]);
  });
  it("what he added stands first, the proposal goes on behind it", () => {
    expect(ciks(eight, [word(900, "added", 2), word(706, "added", 1)])).toEqual([706, 900, 701, 702, 703, 704]);
    expect(peerSet(eight, [word(900, "added")])).toMatchObject({ confirmed: false, peers: [{ cik: "900", his: true, proposed: null }, { his: false }, {}, {}, {}, {}] });
  });
  it("a confirmed set is his: a later proposal joins nothing, removing leaves a gap, adding fills it", () => {
    const his = [701, 702, 703, 704].map((cik) => word(cik, "confirmed"));
    const later = [proposal(1, { peer_cik: "750" }), ...eight.map((one) => ({ ...one, place: one.place + 1 }))];
    expect(ciks(later, his)).toEqual([701, 702, 703, 704]);
    expect(ciks([], his)).toHaveLength(4);
    const without = his.map((one) => (one.peer_cik === "702" ? word(702, "removed", 2) : one));
    expect(ciks(later, without)).toEqual([701, 703, 704]);
    expect(ciks(later, [...without, word(900, "added", 3)])).toEqual([701, 703, 704, 900]);
  });
  it("his set of the time before counts as confirmed, in his order, until he says otherwise of one", () => {
    expect(ciks(eight, [], ["703", "950"])).toEqual([703, 950]);
    expect(ciks(eight, [word(950, "removed")], ["703", "950"])).toEqual([703]);
  });
  it("a set he confirmed once stays his after he removed all of it: no proposal comes back by itself", () => {
    const gone = [701, 702, 703, 704].map((cik) => word(cik, "removed", 2));
    expect(peerSet(eight, [...gone, word(900, "added", 3)], [], true)).toMatchObject({ confirmed: true, peers: [{ cik: "900" }] });
    expect(peerSet(eight, gone, [], true)).toEqual({ confirmed: true, peers: [] });
    expect(ciks(eight, [word(703, "removed"), word(950, "removed")], ["703", "950"])).toEqual([]);
  });
  it("six at most, whatever is stored", () => expect(ciks(eight, [1, 2, 3, 4, 5, 6, 7].map((n) => word(900 + n, "added", n)))).toEqual([901, 902, 903, 904, 905, 906]));
});

const six = withPeers(companiesTables(), 6);
const tool = six.company_list.find((c) => c.ticker === "ZZTOOL")!;
const gear = six.company_list.find((c) => c.ticker === "ZZGEAR")!;
const bank = six.company_list.find((c) => c.ticker === "ZZBANK")!;
const own = tool.id as string;
const rowsOf = (proposals: Proposed[]) => proposals.map((one) => ({ company_id: own, ...one }));
const GEAR = proposal(1, { peer_cik: gear.cik as string, ticker: "ZZGEAR", name: "GEAR CO /DE/", reason: "The same industry at the SEC: Invented trade; revenue $11.9bn." });
const QUOTED = proposal(2, { evidence: "named", reason: "The company names it as a competitor in its annual report.", quote: "We compete with Invented Peer 2.", link: "https://www.sec.gov/Archives/edgar/data/1/2/a.htm" });
const mixed = [GEAR, QUOTED, proposal(3), proposal(4, { weak: true, evidence: "size", reason: "Only the size is similar." })];
const start = (more: Tables = {}) => Object.assign(db, { role: "owner", user: "owner-id", refusal: null, broken: {}, inserts: [], refreshed: 0, tables: { ...six, peer_proposals_current: rowsOf(mixed), listings_current: [{ cik: "900", ticker: "ZNEW", name: "Invented New" }, { cik: tool.cik, ticker: "ZZTOOL", name: "x" }, { cik: bank.cik, ticker: "ZZBANK", name: "x" }, { cik: "703", ticker: "ZP3", name: "x" }], ...more } });
async function opened() {
  const found = await loadCompany(api() as never, { ticker: "ZZTOOL" });
  if (found.is !== "company") throw new Error(found.is);
  const { page } = buildShown(found.stored, "year");
  const peers = found.peers && buildPeers(found.stored, page, found.peers);
  const doc = new DOMParser().parseFromString(renderToStaticMarkup(<CompanyView page={page} peers={peers} />), "text/html");
  return { peers, block: doc.querySelector('[data-testid="peers"]')! };
}

describe("the list on the page", () => {
  beforeEach(() => start());
  it("each has a logo, a name, one reason and a way to remove it; a weak one is marked; a quote stands with its report", async () => {
    const { block } = await opened();
    const rows = [...block.querySelectorAll("[data-peer]")];
    expect(rows.map((row) => row.getAttribute("data-peer"))).toEqual(["ZZGEAR", "ZP2", "ZP3", "ZP4"]);
    for (const row of rows) expect([row.querySelectorAll("[data-logo]").length, row.querySelectorAll('button[aria-label^="Remove "]').length], row.textContent!).toEqual([1, 1]);
    expect(rows.map((row) => row.querySelector("[data-weak]") !== null)).toEqual([false, false, false, true]);
    expect(rows[0].textContent).toContain("The same industry at the SEC: Invented trade; revenue $11.9bn.");
    expect([rows[1].querySelector("q")!.textContent, rows[1].querySelector("a")!.getAttribute("href")]).toEqual([QUOTED.quote, QUOTED.link]);
    expect(block.querySelector('[data-testid="peers-which"]')!.textContent).toBe("Proposed from all companies that report to the SEC, the best evidence first.");
  });
  it("one on the site has the site's name and leads to its page, and the table holds its figures; the others have neither", async () => {
    const { peers, block } = await opened();
    expect(peers!.list!.peers.map(({ name, href }) => [name, href])).toEqual([["Invented Gear", "/companies/ZZGEAR"], ["Invented Peer 2", null], ["Invented Peer 3", null], ["Invented Peer 4", null]]);
    expect(peers!.columns.map((column) => column.short)).toEqual(["ZZTOOL", "ZZGEAR"]);
    expect(block.querySelector('table[aria-label="Peers"]')).not.toBeNull();
  });
  it("Compare gets the company and the first three, and is told which are not read yet", async () => {
    const { peers, block } = await opened();
    expect(peers!.list!.compare).toEqual({ href: "/companies/compare?companies=ZZTOOL,ZZGEAR,ZP2,ZP3", with: ["ZZGEAR", "ZP2", "ZP3"], unread: ["ZP2", "ZP3"] });
    expect(block.querySelector('[data-testid="peers-compare"]')!.textContent).toContain("this one and the first 3 peers, ZZGEAR, ZP2, ZP3. Not read yet: ZP2, ZP3");
    expect([...block.querySelectorAll("a, button")].filter((el) => el.textContent === "Compare with peers")).toHaveLength(1);
  });
  it("one he added that nothing speaks for is named from the SEC's list and says it is his", async () => {
    start({ peer_choices_current: [{ company_id: own, ...word(900, "added") }] });
    expect((await opened()).peers!.list!.peers[0]).toMatchObject({ ticker: "ZNEW", name: "Invented New", reason: "You chose it.", his: true });
  });
  it("one that became a bank is not shown; fewer than four says so", async () => {
    start({ company_list: six.company_list.map((c) => (c.id === gear.id ? { ...c, kind: "financial", financial_kind: "bank" } : c)) });
    const { peers } = await opened();
    expect(peers!.list!.peers.map(({ ticker }) => ticker)).toEqual(["ZP2", "ZP3", "ZP4"]);
    expect(peers!.list!.text).toContain("Only 3 so far");
  });
  it("before the migration, and before the first run, the block is the one of before; another refusal hides the peers and not the page", async () => {
    for (const code of ["PGRST205", "42P01"]) {
      Object.assign(db, { broken: { peer_proposals_current: code, peer_choices_current: code } });
      const { peers } = await opened();
      expect([peers!.list, peers!.columns.length]).toEqual([null, 7]);
    }
    Object.assign(db, { broken: { peer_choices_current: "42501" } });
    expect((await opened()).peers).toBeNull();
  });
});

describe("his presses, on the server", () => {
  beforeEach(() => start());
  const row = (peer_cik: string, choice: string) => ({ company_id: own, created_by: "owner-id", peer_cik, choice });
  it("confirms the set he sees in one statement, removes one, adds one, each in his own name", async () => {
    expect(await confirmPeers(own, [gear.cik as string, "702"])).toEqual({ ok: true });
    expect(await removePeer(own, "702")).toEqual({ ok: true });
    expect(await addPeer(own, "znew")).toEqual({ ok: true });
    expect(db.inserts).toEqual([["peer_choices", [row(gear.cik as string, "confirmed"), row("702", "confirmed")]], ["peer_choices", [row("702", "removed")]], ["peer_choices", [row("900", "added")]]]);
    expect(db.refreshed).toBe(3);
  });
  it.each([["a viewer", { role: "viewer" }], ["no role", { role: null }], ["nobody", { user: null }]])("%s writes nothing", async (_, who) => {
    Object.assign(db, who);
    for (const press of [() => confirmPeers(own, ["702"]), () => removePeer(own, "702"), () => addPeer(own, "ZNEW")]) expect(await press()).toEqual({ ok: false, message: "Not saved: only the site's owner can do this." });
    expect([db.inserts, db.refreshed]).toEqual([[], 0]);
  });
  it("a set that changed since, what is no number, a bank's page and an unknown company are refused", async () => {
    expect(await confirmPeers(own, ["702", "999"])).toMatchObject({ ok: false, message: expect.stringContaining("have changed") });
    for (const peers of [[], ["702", "702"], ["0702"], ["x"], [702], "702", null, ["1", "2", "3", "4", "5", "6", "7"]] as string[][]) expect(await confirmPeers(own, peers), JSON.stringify(peers)).toMatchObject({ ok: false });
    for (const cik of ["", "x", "0", null, 7] as string[]) expect(await removePeer(own, cik)).toMatchObject({ ok: false });
    for (const company of [bank.id, "x", "00000000-0000-4000-8000-00000000ffff"] as string[]) expect(await removePeer(company, "702")).toMatchObject({ ok: false });
    expect(db.inserts).toEqual([]);
  });
  it("the company itself, a bank, one that is his already, an unknown ticker and a seventh are not added, each with its reason", async () => {
    const said = async (ticker: string) => { const answer = await addPeer(own, ticker); return answer.ok ? "added" : answer.message; };
    expect(await said("ZZTOOL")).toContain("not its own peer");
    expect(await said("ZZBANK")).toContain("only beside its own kind");
    expect(await said("ZNOT")).toContain("no company with the ticker ZNOT");
    expect(await said("no ticker")).toContain("not one of the list");
    db.tables.peer_choices_current = [{ company_id: own, ...word(900, "added") }];
    expect(await said("ZNEW")).toContain("among the peers already");
    db.tables.peer_choices_current = [1, 2, 3, 4, 5, 6].map((n) => ({ company_id: own, ...word(910 + n, "confirmed") }));
    expect(await said("ZNEW")).toContain("six peers are the most");
    expect(db.inserts).toEqual([]);
  });
  it("one of the proposal can be made his, and the database's own refusal is said", async () => {
    expect(await addPeer(own, "ZP3")).toEqual({ ok: true });
    db.refusal = { code: "42501" };
    expect(await addPeer(own, "ZNEW")).toMatchObject({ ok: false, message: expect.stringContaining("only the site's owner") });
    expect(db.refreshed).toBe(1);
  });
});
