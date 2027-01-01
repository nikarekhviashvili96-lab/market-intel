// "Save my case" and "My valuations" (SPEC-0027 REQ-2703, REQ-2729, AC-2729): what a row holds and never holds, who may write one, the list,
// and what an opened case says has changed. INVENTED companies; the engine's answer is the real engine's (tests/fixtures/valuation-sample.json).
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ role: { data: "owner", error: null } as { data: string | null; error: unknown }, user: "owner-id" as string | null, tables: {} as Record<string, Record<string, unknown>[]>, broken: {} as Record<string, string>, refusal: null as string | null, asked: [] as string[], inserts: [] as Record<string, unknown>[], kept: 0}));
vi.mock("next/cache", async (original) => ({ ...(await original<object>()),  // as Next's own: what the read throws is not kept
  unstable_cache: (read: () => Promise<unknown>) => async () => { const value = await read(); db.kept += 1; return value; } }));
vi.mock("@/lib/cached", async (original) => ({
  ...(await original<object>()), // `ownerOnly` is the real one
  cachedMany: async () => ({ kind: "readable", series: new Map([["DGS10", { row: { units: "Percent" }, points: [{ date: "2026-02-27", value: 4.31 }] }]]) }),
}));
vi.mock("@/lib/supabase/server", () => {
  const from = (table: string) => {
    db.asked.push(table);
    let rows = [...(db.tables[table] ?? [])];
    let ends = [0, Infinity];
    const answer = () => (db.broken[table] ? { data: null, error: { code: db.broken[table], message: "x" }, count: null } : { data: rows.slice(ends[0], ends[1] + 1), error: null, count: rows.length });
    const query = {
      select: () => query, order: () => query,
      eq: (c: string, v: unknown) => ((rows = rows.filter((row) => row[c] === v)), query),
      range: (a: number, b: number) => ((ends = [a, b]), query),
      then: (done: (got: unknown) => unknown) => Promise.resolve(answer()).then(done),
      insert: (row: Row) => ({ select: () => ({ single: async () => (db.refusal ? { data: null, error: { code: db.refusal } } : (db.inserts.push(row), { data: { id: ID(90) }, error: null })) }) }),
    };
    return query;
  };
  const rpc = async () => db.role;
  return { createClient: async () => ({ rpc, auth: { getUser: async () => ({ data: { user: db.user ? { id: db.user } : null } }), getSession: async () => ({ data: { session: { access_token: `x.${Buffer.from(JSON.stringify({ sub: "owner-id" })).toString("base64url")}.x` } } }) }, schema: () => ({ from, rpc }) }) };
});

import settings from "@/api/_engine/valuation_inputs/settings.json";
import Lab from "@/app/companies/lab/Lab";
import { MyValuations, Opened } from "@/app/companies/lab/Saved";
import { putAway, saveCase, savedNow } from "@/app/companies/saved-actions";
import { SAMPLE } from "@/e2e/valuation-sample";
import { loadSaved, rulesVersion } from "@/lib/companies/saved-load";
import { amount, changesSince, cleanInputs, cleanName, namesOf, notUsed, openedAddress, SAVED_WORDS, type Basis, type SavedRow } from "@/lib/companies/saved-valuations";
import { createClient } from "@/lib/supabase/server";
import { heldOf, printOf } from "@/lib/companies/valuation-inputs";

const COMPANY = "00000000-0000-4000-8000-0000d0000001";
const ID = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
const NOW: Basis = { price: "195.20", price_day: "2026-02-27", risk_free: "4.31", risk_free_day: "2026-02-27", report: "10-K filed Feb 10, 2026", report_end: "2025-12-31", figures: { cash: "640", debt: "900" }, equity_premium: "4.62", equity_premium_day: "2026-12-01",
  beta_unlevered: "0.87", beta_group: "Aerospace/Defense", beta_of: "January 2026", debt_spread: "0.40", debt_rating: "Aaa/AAA", debt_spread_of: "January 2026", figures_print: "a".repeat(64), rules_version: 2, site_version: "aaaaaaaa" };
const row = (n: number, more: Partial<SavedRow> = {}): SavedRow => ({ ...NOW, id: ID(n), created_at: `2026-12-31T10:00:${String(n).padStart(2, "0")}+00:00`, name: "Mine", state: "saved", inputs: "growth_base=12", methods: ["dcf"], depth: "calculation", ...more });
const mark = (n: number, name: string, state: "put away" | "brought back"): SavedRow => ({ ...(Object.fromEntries(Object.keys(row(1)).map((key) => [key, null])) as unknown as SavedRow), id: ID(n), created_at: row(n).created_at, name, state });
const stored = (...rows: SavedRow[]) => (db.tables.saved_valuations = rows.map((one) => ({ ...one, company_id: COMPANY })));

beforeEach(() => {
  Object.assign(db, {
    role: { data: "owner", error: null }, user: "owner-id", broken: {}, refusal: null, asked: [], inserts: [], kept: 0,
    tables: {
      company_list: [{ id: COMPANY, ticker: "ZZFORG" }],
      saved_valuations: [],
      valuation_inputs_current: [{ company_id: COMPANY, document: SAMPLE.ZZFORG.request.document }],
      measures_current: [{ company_id: COMPANY, close_day: "2026-02-27", close_price: "195.20" }],
    },
  });
  vi.stubEnv("VALUATION_BASE_KEY", "x".repeat(43));
  vi.stubEnv("VALUATION_COMPANIES", "ZZFORG");
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("saving", () => {
  it("adds one row of his inputs and the stored figures they stand on, in his own name", async () => {
    expect(await saveCase(COMPANY, "  My case ", "wacc_direct=8.5&growth_base=12&case=bull", ["implied", "dcf"])).toMatchObject({ ok: true, id: ID(90), saved: { is: "ready", listed: [], away: [] } });
    expect(db.inserts).toEqual([
      {
        company_id: COMPANY, created_by: "owner-id", name: "My case", state: "saved", inputs: "case=bull&wacc_direct=8.5&growth_base=12", methods: ["dcf", "implied"], depth: "calculation",
        price: "195.20", price_day: "2026-02-27", risk_free: "4.31", risk_free_day: "2026-02-27", report: "10-K filed Feb 10, 2026", report_end: "2025-12-31",
        figures: { cash: "640", long_term_investments: "0", equity_method_investments: "0", unlisted_equity_investments: "0", equity_method_income_inside: "0", debt: "900", borrowings_opening: "950", interest_expense: "42", pension_deficit: "60", minority_interests: "0", cover_shares: "100", diluted_average: "102", basic_average: "101" },
        // the held source values, each with its day or its table's (section 4m, c); no group is named for this invented company, so no beta
        equity_premium: "4.62", equity_premium_day: "2026-12-01", beta_unlevered: null, beta_group: null, beta_of: null, debt_spread: "0.40", debt_rating: "Aaa/AAA", debt_spread_of: "January 2026", figures_print: expect.stringMatching(/^[0-9a-f]{64}$/),
        rules_version: rulesVersion, site_version: null,
      },
    ]);
    const [newest] = db.tables.valuation_inputs_current;
    db.tables.valuation_inputs_current = [{ ...newest, document: { ...(newest.document as Row), pension_deficit_current: "5" } }];
    await saveCase(COMPANY, "My case", "", ["dcf"]);
    expect(db.inserts[1].figures).toMatchObject({ pension_deficit: "60", pension_deficit_current: "5" });
    expect(db.kept).toBe(0); // and nothing of it stays between requests
  });
  it("holds no number but his own, the stored ones and the rules' version: every other one would be the engine's (REQ-2703)", async () => {
    await saveCase(COMPANY, "My case", "growth_base=12", ["dcf"]);
    const leaves = (raw: unknown): unknown[] => (typeof raw === "object" && raw !== null ? Object.values(raw).flatMap(leaves) : [raw]);
    const document = new Set(leaves(SAMPLE.ZZFORG.request.document).map(String));
    const [{ inputs, ...saved }] = db.inserts;
    const numbers = leaves(saved).map(String).filter((one) => /^-?\d+(\.\d+)?$/.test(one));
    expect(saved.figures_print).toMatch(/^[0-9a-f]{64}$/); // it tells that a figure is another one, and no figure
    expect(numbers.length).toBeGreaterThan(6);
    expect(numbers.filter((one) => !document.has(one) && !["195.20", "4.31", "4.62", "0.40", String(rulesVersion)].includes(one))).toEqual([]);
    expect(inputs).toBe("growth_base=12");
    // and no name of the engine's answer: neither a case, nor a value, nor a suggestion
    const names = JSON.stringify(Object.keys(saved)) + JSON.stringify(Object.keys(saved.figures as Row));
    expect(names).not.toMatch(/value|suggest|bear|base|bull|wacc|weight|growth|margin|per_share|answer/);
  });
  it.each<[string, () => unknown, RegExp]>([
    ["a viewer", () => (db.role = { data: "viewer", error: null }), /only the site's owner/],
    ["nobody signed in", () => (db.role = { data: null, error: null }), /only the site's owner/],
    ["an owner without an account", () => (db.user = null), /only the site's owner/],
    ["a role that could not be read", () => (db.role = { data: null, error: {} }), /did not answer/],
    ["the database's own refusal", () => (db.refusal = "42501"), /only the site's owner/],
    ["a failing database", () => (db.broken.valuation_inputs_current = "500"), /did not answer/],
    ["no table yet", () => (db.broken.saved_valuations = "PGRST205"), /come with the next change of the database/],
    ["a company without the lab", () => vi.stubEnv("VALUATION_COMPANIES", "ZZMILL"), /not of the list/],
  ])("%s: refused in words, no row", async (_, make, words) => {
    make();
    const got = await saveCase(COMPANY, "My case", "", ["dcf"]);
    expect(got).toMatchObject({ ok: false, message: expect.stringMatching(words) });
    expect(db.inserts).toEqual([]);
  });
  it("asks nothing of a table for anyone but the owner", async () => {
    db.role = { data: "viewer", error: null };
    await saveCase(COMPANY, "My case", "", ["dcf"]);
    await putAway(COMPANY, ID(1), true);
    expect(await savedNow(COMPANY)).toEqual({ is: "failed" });
    expect(db.asked).toEqual([]);
  });
  it("takes nothing from outside that is not of the list", async () => {
    const bad: [unknown, unknown, unknown, unknown][] = [
      ["x", "a", "", ["dcf"]], [COMPANY, " ", "", ["dcf"]], [COMPANY, "x".repeat(61), "", ["dcf"]], [COMPANY, "a\nb", "", ["dcf"]], [COMPANY, "a\u202eb", "", ["dcf"]], [COMPANY, 5, "", ["dcf"]],
      [COMPANY, "a", "growth_base=much", ["dcf"]], [COMPANY, "a", "value=340.86", ["dcf"]], [COMPANY, "a", "growth_base=1&growth_base=2", ["dcf"]], [COMPANY, "a", null, ["dcf"]],
      [COMPANY, "a", "", []], [COMPANY, "a", "", ["guess"]], [COMPANY, "a", "", ["dcf", "dcf"]], [COMPANY, "a", "", "dcf"],
    ];
    for (const one of bad) expect(await saveCase(...(one as Parameters<typeof saveCase>)), JSON.stringify(one)).toMatchObject({ ok: false });
    expect(db.inserts).toEqual([]);
  });
  it("20 names and 50 versions; at the limit a name of the list is still saved, and putting away works", async () => {
    stored(...Array.from({ length: 20 }, (_, i) => row(i, { name: `Case ${i}` })));
    expect(await saveCase(COMPANY, "One more", "", ["dcf"])).toMatchObject({ ok: false, message: expect.stringContaining("Put a case away first") });
    expect(await saveCase(COMPANY, "Case 4", "", ["dcf"])).toMatchObject({ ok: true });
    expect(await putAway(COMPANY, ID(4), true)).toMatchObject({ ok: true });
    expect(db.inserts.at(-1)).toEqual({ company_id: COMPANY, created_by: "owner-id", name: "Case 4", state: "put away" });
    stored(...Array.from({ length: 50 }, (_, i) => row(i)));
    expect(await saveCase(COMPANY, "Mine", "", ["dcf"])).toMatchObject({ ok: false, message: expect.stringContaining("Save under a new name") });
  });
  it("puts away and brings back once, and only a case of his", async () => {
    stored(row(1), mark(2, "Mine", "put away"));
    expect(await putAway(COMPANY, ID(1), true)).toMatchObject({ ok: true });
    expect(db.inserts).toEqual([]); // it is away already
    expect(await putAway(COMPANY, ID(1), false)).toMatchObject({ ok: true });
    expect(db.inserts).toEqual([{ company_id: COMPANY, created_by: "owner-id", name: "Mine", state: "brought back" }]);
    for (const id of [ID(2), ID(50), "x"]) expect(await putAway(COMPANY, id, true)).toMatchObject({ ok: false });
  });
});

describe("the list", () => {
  it("shows the newest version of each name, the earlier ones under it, and those put away apart", () => {
    const { listed, away } = namesOf([row(1), row(3), row(2, { name: "Other" }), row(4, { name: "Gone" }), mark(5, "Gone", "put away"), row(6, { name: "Back" }), mark(7, "Back", "put away"), mark(8, "Back", "brought back")]);
    expect(listed.map(({ name, newest, earlier }) => [name, newest.id, earlier.map(({ id }) => id)])).toEqual([["Back", ID(6), []], ["Mine", ID(3), [ID(1)]], ["Other", ID(2), []]]);
    expect(away.map(({ name }) => name)).toEqual(["Gone"]);
  });
  it("saved again after it was put away, a name is in the list", () => {
    expect(namesOf([row(1), mark(2, "Mine", "put away"), row(3)]).listed[0]).toMatchObject({ newest: { id: ID(3) }, earlier: [{ id: ID(1) }] });
  });
  it("the day is the owner's own, not the one of UTC", () => {
    expect(namesOf([row(1, { created_at: "2026-12-31T21:30:00+00:00" })]).listed[0].newest.day).toBe("Jan 1, 2027");
  });
  it("without the table, and without an answer, says so and never throws", async () => {
    for (const code of ["PGRST205", "42P01"]) {
      db.broken.saved_valuations = code;
      expect(await loadSaved(await createClient(), COMPANY)).toEqual({ is: "not yet" });
    }
    db.broken.saved_valuations = "57014";
    expect(await loadSaved(await createClient(), COMPANY)).toEqual({ is: "failed" });
    render(<MyValuations company={COMPANY} saved={{ is: "not yet" }} onOpen={() => {}} onMoved={() => {}} />);
    expect(screen.getByText(SAVED_WORDS.notYet)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
  it("names the day, the price then and the price now, and shows a name as text alone", () => {
    const name = "<img src=x onerror=alert(1)>";
    const opened: string[] = [];
    render(<MyValuations company={COMPANY} saved={{ is: "ready", ...namesOf([row(1, { name, price: "180" }), row(2, { name: "Away" }), mark(3, "Away", "put away")]), now: NOW }} onOpen={({ id }) => opened.push(id)} onMoved={() => {}} />);
    const [first] = within(screen.getByTestId("lab-mine")).getAllByRole("listitem");
    expect(first.textContent).toContain(`${name}Valued on Dec 31, 2026 at a price of $180.00. Price now $195.20, the close of Feb 27, 2026.`);
    expect(document.querySelector("img")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: `Open ${name}` }));
    expect(opened).toEqual([ID(1)]);
    expect(within(screen.getByTestId("lab-away")).getByText("Put away (1)")).toBeTruthy();
  });
});

describe("opening", () => {
  it("puts the inputs and the id into the address, and leaves no value of before and no name", () => {
    expect(openedAddress("?margin_base=20&case=bear&tab=x", { id: ID(1), inputs: "growth_base=12&former_input=3" })).toBe(`?tab=x&saved=${ID(1)}&growth_base=12`);
  });
  it("names an input that is no longer one, and one that no longer reads", () => {
    expect(notUsed("growth_base=12&former_input=3")).toEqual(["Not used: former_input is no longer an input."]);
    expect(notUsed("growth_base=12345678")).toEqual(["Not used: growth_base=12345678 is not a number."]);
    expect(notUsed("growth_base=12")).toEqual([]);
  });
  it("says exactly what has changed: the rate, the cash of a newer report, the rules", () => {
    const now = { ...NOW, price_day: "2027-02-26", risk_free: "4.06", report: "10-K filed Feb 9, 2027", report_end: "2026-12-31", figures: { cash: "1500.5", debt: "900.00" }, rules_version: 3 };
    expect(changesSince(NOW, now)).toEqual(["the risk-free rate 4.31% \u2192 4.06%", "a newer report: 10-K filed Feb 10, 2026 \u2192 10-K filed Feb 9, 2027", "cash and short-term investments $640 million \u2192 $1,500.5 million", "the rules: version 2 \u2192 3"]);
    expect(changesSince(NOW, { ...NOW, price: null })).toEqual(["the price $195.20 \u2192 not stored"]);
    expect(changesSince(NOW, NOW)).toEqual([]);
  });
  it("names each held source value by its own words when it changes, and the part of the pension deficit due within a year (section 4m, c)", () => {
    const said = (more: Partial<Basis>) => changesSince(NOW, { ...NOW, ...more });
    expect(said({ equity_premium: "4.23", equity_premium_day: "2027-01-01" })).toEqual(["the equity risk premium 4.62% \u2192 4.23%"]);
    expect(said({ beta_unlevered: "0.95" })).toEqual(["the industry\u2019s beta without debt 0.87 (Aerospace/Defense) \u2192 0.95 (Aerospace/Defense)"]);
    expect(said({ beta_unlevered: null, beta_group: null, beta_of: null })).toEqual(["the industry\u2019s beta without debt 0.87 (Aerospace/Defense) \u2192 none"]);
    expect(said({ debt_spread: "0.55", debt_rating: "Aa2/AA" })).toEqual(["the default spread of its rating 0.40% (Aaa/AAA) \u2192 0.55% (Aa2/AA)"]);
    expect(said({ figures: { ...NOW.figures, pension_deficit_current: "5" } })).toEqual(["pension and other retirement deficits due within a year not stored \u2192 $5 million"]);
    expect(said({ debt_spread: null, debt_rating: null, debt_spread_of: null })).toEqual(["the default spread of its rating 0.40% (Aaa/AAA) \u2192 not from its table"]);
    for (const [id, words] of [["equity_method_investments", "equity-method investments"], ["unlisted_equity_investments", "shares without a market price"], ["equity_method_income_inside", "equity-method income inside operating income"],
      ["borrowings_opening", "borrowings a year before"], ["interest_expense", "the interest expense"]])
      expect(said({ figures: { ...NOW.figures, [id]: "5" } })).toEqual([`${words} not stored \u2192 $5 million`]);
    expect(said({ figures: { ...NOW.figures, diluted_average: "102.5" } })).toEqual(["the year\u2019s average shares with options and awards not stored \u2192 102.5 million"]);
    // every other stored figure: the document of the same report is another one
    expect(said({ figures_print: "b".repeat(64) })).toEqual(["a stored figure of its filings is different"]);
    expect(said({ figures_print: "b".repeat(64), report: "10-K filed Feb 9, 2027" })).toEqual(["a newer report: 10-K filed Feb 10, 2026 \u2192 10-K filed Feb 9, 2027"]);
    // the same values out of a newer table are no change
    expect(said({ equity_premium_day: "2027-01-01", beta_of: "January 2027", debt_spread_of: "January 2027" })).toEqual([]);
  });
  it("the held values are those the real engine suggested, for every company of the sample", () => {
    const seen = new Set<string>();
    for (const [name, { request, suggestions }] of Object.entries(SAMPLE)) {
      const suggested = (id: string) => (suggestions as { id: string; value: string }[]).find((one) => one.id === id)?.value ?? null;
      if (!suggested("equity_premium")) continue; // no method, so no cost of capital
      const held = heldOf(request.document as Row, (request as { market: { risk_free: string | null } }).market.risk_free);
      expect(held.equity_premium, name).toBe(suggested("equity_premium"));
      // ZZLOSS has no operating income and pays more than the floor's rate: the engine made the spread from stored amounts, so no row is held
      expect(held.debt_spread, name).toBe(name === "ZZLOSS" ? null : suggested("debt_spread"));
      seen.add(String(held.debt_rating));
    }
    expect([...seen].sort()).toEqual(["A1/A+", "Aa2/AA", "Aaa/AAA", "Caa/CCC", "null"]);
    expect(heldOf({ ...(SAMPLE.ZZFORG.request.document as Row), ticker: "BA" }, "4.31")).toMatchObject({ beta_unlevered: "0.87", beta_group: "Aerospace/Defense", beta_of: "January 2026" });
  });
  it("a company without operating income, saved and opened again with nothing changed, says so; its interest expense alone is named", async () => {
    const put = (more: Row = {}) => (db.tables.valuation_inputs_current = [{ company_id: COMPANY, document: { ...(SAMPLE.ZZLOSS.request.document as Row), ...more } }]);
    put();
    await saveCase(COMPANY, "Mine", "", ["dcf"]);
    expect(db.inserts[0]).toMatchObject({ debt_spread: null, debt_rating: null, debt_spread_of: null, figures: { interest_expense: "170", borrowings_opening: "2900", debt: "3100" } });
    stored({ ...row(1), ...(db.inserts[0] as Partial<SavedRow>) });
    const opened = async () => {
      const saved = await loadSaved(await createClient(), COMPANY);
      if (saved.is !== "ready") throw new Error(saved.is);
      return SAVED_WORDS.since("Dec 31, 2026", changesSince(saved.listed[0].newest.basis, saved.now!));
    };
    expect(await opened()).toBe("Nothing has changed since Dec 31, 2026.");
    put({ interest_expense: "180" });
    expect(await opened()).toBe("Since you saved this on Dec 31, 2026: the interest expense $170 million \u2192 $180 million; a stored figure of its filings is different.");
  });
  it("another stored figure is told by its value and its period alone: no note, no check, no playbook, no way of writing it", async () => {
    const document = SAMPLE.ZZFORG.request.document as Row & { years: Row[]; counts: Row[] };
    const put = (made: Row) => (db.tables.valuation_inputs_current = [{ company_id: COMPANY, document: made }]);
    put(document);
    await saveCase(COMPANY, "Mine", "", ["dcf"]);
    stored({ ...row(1), ...(db.inserts[0] as Partial<SavedRow>) });
    const opened = async (made: Row) => {
      put(made);
      const saved = await loadSaved(await createClient(), COMPANY);
      if (saved.is !== "ready") throw new Error(saved.is);
      return changesSince(saved.listed[0].newest.basis, saved.now!);
    };
    const turned = (one: Row): Row => Object.fromEntries(Object.entries(one).reverse());
    const same: Record<string, Row> = {
      "the same document": document,
      "another order of its keys": turned({ ...document, years: document.years.map(turned) }),
      "640 written as 640.00, and 900 as 9E+2": { ...document, cash_and_investments: "640.00", borrowings: "9E+2", years: document.years.map((year) => ({ ...year, revenue: `${year.revenue}${String(year.revenue).includes(".") ? "" : "."}00` })) },
      "a new empty field": { ...document, a_later_field: null, another: "", a_list: [], years: document.years.map((year) => ({ ...year, a_later_field: null })) },
      "another playbook": { ...document, playbooks: ["software", "retail"] },
      "a failed check and a note": { ...document, failed_checks: [{ check: "the balance sheet balances", end: "2024-12-31" }], pension_deficit_note: "a stand-in", tax_reason: "another reason" },
    };
    for (const [what, made] of Object.entries(same)) expect(SAVED_WORDS.since("Dec 31, 2026", await opened(made)), what).toBe("Nothing has changed since Dec 31, 2026.");
    const different = ["a stored figure of its filings is different"];
    const year = (at: number, more: Row) => ({ ...document, years: document.years.map((one, i) => (i === at ? { ...one, ...more } : one)) });
    expect(await opened(year(1, { revenue: "5531" }))).toEqual(different);
    // the same amounts in another year, a count of another day, a figure that is gone, a new one that is not empty
    expect(await opened(year(1, { end: "2019-06-30" }))).toEqual(different);
    expect(await opened({ ...document, counts: [{ ...document.counts[0], day: "2026-02-20" }] })).toEqual(different);
    expect(await opened(year(0, { tax_rate_used: null }))).toEqual(different);
    expect(await opened({ ...document, a_later_field: "5" })).toEqual(different);
  });
  it("every amount a document can hold is in the print, in each of its years too", () => {
    const document = SAMPLE.ZZFORG.request.document as Row & { years: Row[] };
    const amounts = (of: Row) => Object.entries(of).filter(([, value]) => value === null || (typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value))).map(([name]) => name);
    const print = printOf(document);
    expect(amounts(document)).toHaveLength(15);
    for (const name of amounts(document)) expect(printOf({ ...document, [name]: "7.77" }), name).not.toBe(print);
    for (const at of document.years.keys())
      for (const name of amounts(document.years[at])) expect(printOf({ ...document, years: document.years.map((one, i) => (i === at ? { ...one, [name]: "7.77" } : one)) }), name).not.toBe(print);
    expect([printOf({}), printOf({ years: null, filing: "10-K" })]).toEqual([null, null]);
  });
  it("the row of the spread table begins at its bound, exactly; no interest expense takes the floor's; no debt, or none known, takes none", () => {
    const rating = (income: string | null, interest: string | null, more: Row = {}, rate: string | null = "4") => heldOf({ ticker: "X", borrowings: "900", interest_expense: interest, years: [{ operating_income: income }], ...more }, rate).debt_rating;
    for (const { above, rating: its } of settings.spreads.rows) if (above) expect(rating(above, "1"), above).toBe(its);
    expect([rating("2.7499999999999999999999", "0.5"), rating("2.75", "0.5"), rating("1E+3", "1E+2"), rating("0.1", "1")]).toEqual(["A2/A", "A1/A+", "Aaa/AAA", "D2/D"]);
    expect([rating("100", null), rating("100", "-3"), rating("-5", null)]).toEqual(Array(3).fill("Baa2/BBB"));
    expect([rating("100", "10", { borrowings: "0" }), rating("100", "10", { borrowings: null }), rating(null, "10")]).toEqual([null, null, null]);
    // no operating income: the floor's row, 4% + 1.11%, unless the rate the company pays is above it: 51.1 on an average of 1,000 is not, a cent more is
    const loss = (interest: string, more: Row = {}, rate: string | null = "4") => rating("-5", interest, { borrowings_opening: "1100", ...more }, rate);
    expect([loss("51.1"), loss("51.11"), loss("51.11", { borrowings_opening: null }), loss("51.1", {}, null)]).toEqual(["Baa2/BBB", null, "Baa2/BBB", null]);
    // a gain on disposals inside operating income is taken out first, as the engine does
    expect(rating("100", "10", { years: [{ operating_income: "100", disposal_gains_inside: "40" }] })).toBe("A1/A+");
  });
  it.each<[string, string[], boolean, RegExp | null, string]>([
    ["peers beside another method", ["dcf", "peers"], false, /Not used: Peer multiples\. No peers of this company are confirmed\.(?! Shown)/, "Methods: DCF on free cash flow to the firm"],
    ["peers alone", ["peers"], false, /Not used: Peer multiples\. No peers of this company are confirmed\. Shown in its place: DCF on free cash flow to the firm\./, "Methods: DCF on free cash flow to the firm"],
    ["peers that are confirmed", ["peers"], true, null, "Methods: Peer multiples"],
  ])("%s: a method that cannot be used is named above the opened case", async (_, methods, confirmed, words, shown) => {
    vi.stubGlobal("fetch", async () => { throw new Error("no answer"); });
    vi.stubGlobal("scrollTo", () => {});
    stored(row(1, { methods }));
    render(<Lab company={COMPANY} name="Invented Forge Works" ticker={null} bank={false} confirmed={confirmed} version={null} saved={await loadSaved(await createClient(), COMPANY)} />);
    fireEvent.click(screen.getByRole("button", { name: "Open Mine" }));
    const text = (await screen.findByTestId("lab-opened")).textContent;
    if (words) expect(text).toMatch(words);
    else expect(text).not.toContain("Not used");
    expect(screen.getByTestId("lab-chosen").textContent).toMatch(new RegExp(`^${shown}Depth`));
  });
  it("shows it above the values, with what is not used and a newer version of the site", () => {
    const [{ newest }] = namesOf([row(1, { inputs: "growth_base=12&former_input=3" })]).listed;
    const { rerender } = render(<Opened one={newest} now={{ ...NOW, price: "200", site_version: "bbbbbbbb" }} moved confirmed methods={["dcf"]} />);
    const text = () => screen.getByTestId("lab-opened").textContent;
    for (const said of ["Since you saved this on Dec 31, 2026: the price $195.20 \u2192 $200.00.", "former_input is no longer an input", SAVED_WORDS.moved, "version aaaaaaaa"]) expect(text()).toContain(said);
    rerender(<Opened one={newest} now={NOW} moved={false} confirmed methods={["dcf"]} />);
    expect(text()).toContain("Nothing has changed since Dec 31, 2026.");
    rerender(<Opened one={newest} now={null} moved={false} confirmed methods={["dcf"]} />);
    expect(text()).toContain(SAVED_WORDS.unknown);
    rerender(<Opened one={null} now={NOW} moved={false} confirmed methods={["dcf"]} />);
    expect(text()).toBe(SAVED_WORDS.gone);
  });
});

it("cleans a name and the inputs, and writes a stored number out", () => {
  expect([cleanName("  Low   growth "), cleanName("\u10e9\u10d4\u10db\u10d8"), cleanName(""), cleanName("a\tb"), cleanName("\ud800")]).toEqual(["Low growth", "\u10e9\u10d4\u10db\u10d8", null, null, null]);
  expect([cleanInputs(""), cleanInputs("growth_base=12"), cleanInputs("saved=1"), cleanInputs("growth_base_year_3=4")]).toEqual(["", "growth_base=12", null, null]);
  expect(["640", "80021", "1500.5", "2438.0952380952", "1E+3"].map(amount)).toEqual(["640", "80,021", "1,500.5", "2,438.10", "1,000"]);
});
