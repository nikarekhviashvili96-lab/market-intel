// SPEC-0026 REQ-2602 (the owner's order of 2026-12-30): the route of the suggestions — the owner's alone, and what reaches the database.
// How the database finds them: tests/db/test_companies_listings.py.
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

let role: { data: unknown; error: unknown };
let answer: { data: unknown; error: { code: string; message: string } | null };
let asked: [string, unknown][];
let older: unknown[] | null; // what search_listings gives where search_companies is not there yet
let known: { data: unknown; error: unknown }; // of the companies on the site, which were read for a comparison only
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    schema: (name: string) => ({ from: () => ({ select: () => ({ in: async () => known }) }), rpc: async (fn: string, given?: unknown) => (fn === "app_role" ? role : (asked.push([`${name}.${fn}`, given]), older === null ? answer : fn === "search_listings" ? { data: older, error: null } : { data: null, error: { code: "PGRST202", message: "secret" } })) }),
  }),
}));
import * as route from "@/app/api/companies/search/route";
import { queriesOf } from "@/lib/companies/search";

const get = async (q: string) => {
  const res = await route.GET(new NextRequest(`https://site.test/api/companies/search?q=${encodeURIComponent(q)}`));
  return [res.status, await res.json(), res.headers.get("cache-control")];
};
beforeEach(() => {
  older = null;
  [role, answer, asked, known] = [{ data: "owner", error: null }, { data: [], error: null }, [], { data: [], error: null }];
});

describe("the suggestions", () => {
  it("name the list, the ticker, the exchange and the page of a company that is on the site", async () => {
    answer.data = [
      { source: "sec", ticker: "ZZA", name: "INVENTED INC", exchange: "Nasdaq", site_id: "c-1", site_ticker: "ZZB" },
      { source: "sec", ticker: "ZZN", name: "INVENTED NEW", exchange: null, site_id: null, site_ticker: null },
    ];
    expect(await get("inv")).toEqual([200, { ok: true, suggestions: [
      { source: "sec", symbol: "ZZA", name: "Invented", legal: "INVENTED INC", exchange: "Nasdaq", site: { href: "/companies/ZZB", ticker: "ZZB", comparison: false } },
      { source: "sec", symbol: "ZZN", name: "Invented New", legal: "INVENTED NEW", exchange: null, site: null },
    ] }, "private, no-store"]);
    expect(asked).toEqual([["companies.search_companies", { p_query: "INV" }]]);
    known = { data: [{ id: "c-1", for_comparison: true }], error: null };
    expect((await get("inv"))[1].suggestions[0].site.comparison, "it is not on his list").toBe(true);
    known = { data: null, error: { message: "secret" } };
    expect((await get("inv"))[1].suggestions[0].site.comparison).toBe(false);
  });

  it("anyone but the owner: not found, and nothing is read", async () => {
    for (const who of [{ data: "viewer", error: null }, { data: null, error: null }, { data: "owner", error: {} }]) {
      role = who;
      expect((await get("inv")).slice(0, 2)).toEqual([404, { error: "Not found." }]);
    }
    for (const other of [route.POST, route.PUT, route.PATCH, route.DELETE, route.HEAD, route.OPTIONS]) expect(other().status).toBe(404);
    expect(asked).toEqual([]);
  });

  it.each([["%", ""], ["_a_", "A"], ["brk.b", "BRK B"], ["  at&t  ", "AT T"], ["x'; drop--", "X DROP"], ["é", "E"], ["a".repeat(99), "A".repeat(40)]])("%s reaches the database as “%s”", async (typed, clean) => {
    expect(queriesOf(typed)).toEqual(clean ? [clean] : []);
    await get(typed);
    expect(asked).toEqual(clean ? [["companies.search_companies", { p_query: clean }]] : []);
  });

  it("a name with an apostrophe is asked for in both spellings, and a company found twice is suggested once", async () => {
    const once = (await get("inv"))[1].suggestions.length;
    asked.length = 0;
    expect((await get("O’Inv"))[1].suggestions).toHaveLength(once);
    expect(asked).toEqual([["companies.search_companies", { p_query: "OINV" }], ["companies.search_companies", { p_query: "O INV" }]]);
  });

  it("before the migration of SPEC-0028 the older function answers, without country and kind", async () => {
    const row = { source: "sec", ticker: "ZZN", name: "INVENTED NEW", exchange: null, site_id: null, site_ticker: null };
    answer.data = [{ ...row, registered_country: "JP", business_country: "JP", kind: "ordinary", annual_form: "20-F", structured: true }];
    expect((await get("inv"))[1].suggestions[0].about).toBe("Japan, main country to be confirmed · Ordinary company (proposed) · structured figures exist");
    asked.length = 0;
    older = [row];
    const before = await get("inv");
    expect(before[1].suggestions).toHaveLength(1);
    expect(before[1].suggestions[0]).not.toHaveProperty("about");
    expect(asked.map(([name]) => name)).toEqual(["companies.search_companies", "companies.search_listings"]);
  });

  it("before the migration nothing is suggested; a database that fails is said without its text", async () => {
    answer = { data: null, error: { code: "PGRST202", message: "secret" } };
    expect((await get("inv"))[1]).toEqual({ ok: true, suggestions: [] });
    answer = { data: null, error: { code: "57014", message: "secret" } };
    const [status, body] = await get("inv");
    expect([status, body.ok, JSON.stringify(body).includes("secret")]).toEqual([200, false, false]);
  });
});
