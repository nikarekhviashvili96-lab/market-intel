// PLAN-0012 T5 — the last accepted read of a policy rate's page (lib/economy/policy-read.ts), kept between requests.
// "Never read" — the runs were read and hold no row of the source — is an answer like any other and is kept: without
// that, every request of the owner's page asked `core.last_success` again for a bank whose page has not been read yet
// (CI, closes-calls.spec.ts: three reads on a warm request where two are allowed). A read that FAILED is not kept.
// Next.js's data cache is replaced by a Map, as in tests/cached.test.ts.
import { beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, unknown>();
vi.mock("next/cache", () => ({
  unstable_cache: (fn: () => Promise<unknown>, key: string[]) => async () => {
    const k = JSON.stringify(key);
    if (!store.has(k)) store.set(k, JSON.parse(JSON.stringify(await fn())));
    return store.get(k);
  },
}));

import { policyReadOf } from "@/lib/economy/policy-read";

type Runs = { data: { source_id: string; ended_at: string }[] | null; error: { message: string } | null };

/** A new request's client: it answers the role, and `runs` for `core.last_success`, and counts those reads. */
function request(runs: Runs, role: string | null = "owner") {
  const calls = { runs: 0 };
  const supabase = {
    schema: () => ({
      rpc: async () => ({ data: role, error: null }),
      from: () => ({ select: async () => (calls.runs++, runs) }),
    }),
  };
  return { supabase: supabase as never, calls };
}

const OTHER = { source_id: "fred", ended_at: "2026-12-26T22:33:00Z" };

beforeEach(() => store.clear());

describe("the last accepted read of a policy rate's page", () => {
  it("never read: two requests for a source with no row make one database read, and both say so", async () => {
    const first = request({ data: [OTHER], error: null });
    expect(await policyReadOf(first.supabase, "nbkpolicy")).toEqual({ lastRead: null, failed: false });
    const second = request({ data: [OTHER], error: null });
    expect(await policyReadOf(second.supabase, "nbkpolicy")).toEqual({ lastRead: null, failed: false });
    expect(first.calls.runs + second.calls.runs, "the second request finds the answer kept").toBe(1);
  });

  it("a read is kept too: the newest successful run of that source alone", async () => {
    const runs = { data: [OTHER, { source_id: "nbkpolicy", ended_at: "2026-12-26T03:10:00Z" }], error: null };
    const first = request(runs);
    expect(await policyReadOf(first.supabase, "nbkpolicy")).toEqual({ lastRead: "2026-12-26T03:10:00Z", failed: false });
    const second = request(runs);
    expect(await policyReadOf(second.supabase, "nbkpolicy")).toEqual({ lastRead: "2026-12-26T03:10:00Z", failed: false });
    expect(first.calls.runs + second.calls.runs).toBe(1);
    // another source is another entry
    expect((await policyReadOf(request(runs).supabase, "cbapolicy")).lastRead).toBeNull();
  });

  it("a failed read is not kept: it says it failed, and the next request asks again and gets the answer", async () => {
    for (const broken of [{ data: null, error: { message: "timeout" } }, { data: null, error: null }]) {
      store.clear();
      const failed = request(broken);
      expect(await policyReadOf(failed.supabase, "nbkpolicy")).toEqual({ lastRead: null, failed: true });
      const next = request({ data: [{ source_id: "nbkpolicy", ended_at: "2026-12-26T03:10:00Z" }], error: null });
      expect(await policyReadOf(next.supabase, "nbkpolicy")).toEqual({ lastRead: "2026-12-26T03:10:00Z", failed: false });
      expect(next.calls.runs, "asked again after the failure").toBe(1);
    }
  });

  it("an account without a role keeps nothing", async () => {
    const nobody = request({ data: [], error: null }, null);
    await policyReadOf(nobody.supabase, "nbkpolicy");
    expect(store.size).toBe(0);
  });
});
