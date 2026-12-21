// Night N2 (2026-12-15): the Analytics tabs' one request (app/portfolio/analytics/block-action.ts → block.tsx) gives a
// viewer, an account with no role and a signed-out request nothing, and reads none of the owner's lots for them; an
// argument that is not a tab, a portfolio id or a window is refused before anything is read.
import { beforeEach, describe, expect, it, vi } from "vitest";

const P = "00000000-0000-4000-8000-0000000000d1";
let role: string | null = "owner";
let clients = 0;
let reads: string[] = [];

// lib/cached.ts (ADR-0104): nothing is kept between requests here, so every read below is the block's own
vi.mock("next/cache", () => ({ unstable_cache: (fn: () => Promise<unknown>) => fn }));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => {
    clients++;
    return {
      auth: { getSession: async () => ({ data: { session: { access_token: `x.${Buffer.from(JSON.stringify({ sub: "user-1" })).toString("base64url")}.x` } } }) },
      schema: (schema: string) => ({
        rpc: async () => ({ data: role, error: null }),
        from: (table: string) => {
          reads.push(`${schema}.${table}`);
          const answer = { data: table === "portfolios" ? [{ id: P, name: "Demo" }] : [], error: null };
          const q: Record<string, unknown> = { then: (ok: (v: typeof answer) => unknown) => Promise.resolve(answer).then(ok) };
          for (const m of ["select", "order", "eq", "in", "gte", "lte", "limit", "range"]) q[m] = () => q;
          return q;
        },
      }),
    };
  },
}));

import { loadTabBlock } from "@/app/portfolio/analytics/block-action";

beforeEach(() => {
  clients = 0;
  reads = [];
});

describe("the Analytics tab block", () => {
  for (const who of ["viewer", "none", null] as const) {
    it(`gives ${who ?? "a signed-out request"} nothing and reads no lots`, async () => {
      role = who;
      for (const tab of ["performance", "exposures"]) expect(await loadTabBlock(tab, P, "1Y")).toBeNull();
      expect(reads.filter((r) => r !== "portfolio.portfolios")).toEqual([]);
    });
  }

  it("refuses an argument that is not a tab, a portfolio id or a window, before reading anything", async () => {
    role = "owner";
    expect(await loadTabBlock("planning", P, "1Y")).toBeNull();
    expect(await loadTabBlock("performance", P, "9Y")).toBeNull();
    expect(await loadTabBlock("performance", { id: P } as unknown as string, "1Y")).toBeNull();
    expect(clients).toBe(0);
  });

  it("the owner's request goes on to read the lots (the check above is not passing by reading nothing at all)", async () => {
    role = "owner";
    expect(await loadTabBlock("exposures", P, "1Y")).toBeNull(); // the fake holds no lots: nothing to show
    expect(reads).toContain("portfolio.lots");
  });
});
