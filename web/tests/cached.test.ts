// ADR-0104 / SPEC-0016 AC-1603, AC-1605 — the cross-request cache's own rules (lib/cached.ts): every key holds the role
// the database reported; an owner-only key also holds the user id; `ownerOnly()` refuses a viewer and an account
// without a role before anything is read; an account without a role is never served from the cache and never fills
// it; no token or cookie value is part of a key; the maximum age follows whether the revalidate secret exists.
// Next.js's data cache is replaced by a Map that records every key it was asked for.
import { beforeEach, describe, expect, it, vi } from "vitest";

// The stand-in expires the way Next.js does (unstable-cache.js, the `isStale` branch): an entry older than its
// `revalidate` is handed out ONCE MORE while it is read again in the background.
const store = new Map<string, { value: unknown; at: number }>();
const asked: { key: string[]; tags: string[]; revalidate: number }[] = [];

vi.mock("next/cache", () => ({
  unstable_cache: (fn: () => Promise<unknown>, key: string[], options: { tags: string[]; revalidate: number }) => async () => {
    asked.push({ key, tags: options.tags, revalidate: options.revalidate });
    const k = JSON.stringify(key);
    const fresh = async () => store.set(k, { value: JSON.parse(JSON.stringify(await fn())), at: Date.now() });
    const kept = store.get(k);
    if (!kept) await fresh();
    else if (Date.now() - kept.at > options.revalidate * 1000) void fresh(); // stale: returned below, refreshed behind
    return (kept ?? store.get(k))!.value;
  },
}));

import { cachedMany, isTag, KEY_VERSION, maxAgeSeconds, ownerKey, ownerOnly, sharedByRole, sharedKey, stable, TAGS, timeSlot, type Entry } from "@/lib/cached";

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const TOKEN = `${b64({ alg: "HS256" })}.${b64({ sub: "user-1", role: "authenticated" })}.signature-part`;
const COOKIE = "sb-cookie-value-123";

/** A client that answers as the database would for this role, and counts what it is asked. */
function client(role: string | null, userToken: string = TOKEN) {
  const calls = { role: 0, session: 0 };
  const supabase = {
    cookie: COOKIE,
    schema: () => ({ rpc: async () => (calls.role++, { data: role, error: null }) }),
    auth: { getSession: async () => (calls.session++, { data: { session: { access_token: userToken } } }) },
  };
  return { supabase: supabase as never, calls };
}

const entry = (what = "thing", params: unknown = { a: 1 }): Entry<unknown> => ({ what, params, tags: ["series"], age: "prices" });

beforeEach(() => {
  store.clear();
  asked.length = 0;
  vi.unstubAllEnvs();
});

describe("the key builder", () => {
  it("a shared key holds the version, the role, what and the parameters", () => {
    expect(sharedKey("viewer", "feed", { limit: 8, kind: "news" })).toEqual([KEY_VERSION, "viewer", "feed", '{"kind":"news","limit":8}']);
    expect(sharedKey("owner", "feed", { kind: "news", limit: 8 })[1]).toBe("owner");
  });

  it("the same parameters in another order make the same key; other parameters another key", () => {
    expect(stable({ b: [1, { d: 2, c: 3 }], a: "x" })).toBe(stable({ a: "x", b: [1, { c: 3, d: 2 }] }));
    expect(stable({ a: 1 })).not.toBe(stable({ a: 2 }));
  });

  it("a shared key is refused without a role the database reports", () => {
    for (const role of [null, undefined, "", "admin", "none"]) expect(() => sharedKey(role, "feed", {})).toThrow(/role/);
  });

  it("an owner-only key holds the role and the user id, and is refused for a viewer, no role, or no id", () => {
    expect(ownerKey("owner", "user-1", "lots", { p: "x" })).toEqual([KEY_VERSION, "owner", "user-1", "lots", '{"p":"x"}']);
    for (const role of ["viewer", null, undefined, "none"]) expect(() => ownerKey(role, "user-1", "lots", {})).toThrow(/not the owner/);
    for (const id of [null, undefined, ""]) expect(() => ownerKey("owner", id, "lots", {})).toThrow(/user id/);
  });
});

describe("sharedByRole", () => {
  it("an owner's entry is not found by a viewer, and a viewer's is not found by an owner — both orders", async () => {
    for (const order of [["owner", "viewer"], ["viewer", "owner"]] as const) {
      store.clear();
      const seen: string[] = [];
      for (const role of order) {
        const { supabase } = client(role);
        seen.push((await sharedByRole(supabase, entry(), async () => `rows a ${role} may read`)) as string);
      }
      expect(seen).toEqual(order.map((role) => `rows a ${role} may read`));
    }
  });

  it("the second request of the same role reads nothing but the role", async () => {
    let reads = 0;
    const read = async () => (reads++, "rows");
    await sharedByRole(client("viewer").supabase, entry(), read);
    const second = client("viewer");
    expect(await sharedByRole(second.supabase, entry(), read)).toBe("rows");
    expect(reads).toBe(1);
    expect(second.calls.role).toBe(1);
  });

  it("an account without a role is never served from the cache and never fills it", async () => {
    await sharedByRole(client("owner").supabase, entry(), async () => "the owner's rows");
    const before = store.size;
    asked.length = 0;
    for (const role of [null, "none", "admin"]) {
      expect(await sharedByRole(client(role).supabase, entry(), async () => "nothing")).toBe("nothing");
    }
    expect(asked).toEqual([]); // the cache was not even asked
    expect(store.size).toBe(before);
  });

  it("an answer the entry says not to keep is returned and not stored", async () => {
    const e: Entry<string | null> = { ...entry(), keep: (v) => v !== null } as Entry<string | null>;
    expect(await sharedByRole(client("owner").supabase, e, async () => null)).toBeNull();
    expect(store.size).toBe(0);
    expect(await sharedByRole(client("owner").supabase, e, async () => "now it answers")).toBe("now it answers");
  });

  it("every key the cache is asked for holds the role, and none holds a token or a cookie value", async () => {
    await sharedByRole(client("owner").supabase, entry("a"), async () => 1);
    await sharedByRole(client("viewer").supabase, entry("b"), async () => 2);
    await ownerOnly(client("owner").supabase, entry("c"), async () => 3);
    expect(asked).toHaveLength(3);
    for (const { key } of asked) {
      expect(["owner", "viewer"]).toContain(key[1]);
      const text = JSON.stringify(key);
      for (const secret of [TOKEN, ...TOKEN.split("."), COOKIE]) expect(text).not.toContain(secret);
    }
    expect(JSON.stringify([...store.values()])).not.toContain("signature-part");
  });
});

describe("ownerOnly", () => {
  it("refuses a viewer and an account without a role before anything is read or looked up", async () => {
    for (const role of ["viewer", null, "none"]) {
      let reads = 0;
      const { supabase, calls } = client(role);
      await expect(ownerOnly(supabase, entry(), async () => (reads++, "lots"))).rejects.toThrow(/not the owner/);
      expect(reads).toBe(0);
      expect(calls.session).toBe(0);
    }
    expect(asked).toEqual([]);
    expect(store.size).toBe(0);
  });

  it("the owner's key holds the user id of the access token; another owner account does not find the entry", async () => {
    expect(await ownerOnly(client("owner").supabase, entry("lots"), async () => "first owner's lots")).toBe("first owner's lots");
    expect(asked[0].key.slice(0, 3)).toEqual([KEY_VERSION, "owner", "user-1"]);
    const other = `${b64({ alg: "HS256" })}.${b64({ sub: "user-2" })}.x`;
    expect(await ownerOnly(client("owner", other).supabase, entry("lots"), async () => "second owner's lots")).toBe("second owner's lots");
  });

  it("an owner whose user id cannot be read is refused", async () => {
    await expect(ownerOnly(client("owner", "not-a-token").supabase, entry(), async () => "lots")).rejects.toThrow(/user id/);
  });
});

describe("the maximum age", () => {
  it("without the revalidate secret everything is capped at 15 minutes", () => {
    for (const kind of ["feeds", "prices", "digest", "portfolio", "company"] as const) expect(maxAgeSeconds(kind, false)).toBe(900);
    vi.stubEnv("REVALIDATE_TOKEN", "");
    expect(maxAgeSeconds("prices")).toBe(900);
  });

  it("with the secret set, ADR-0104's ages apply; the company page stays at 15 minutes", () => {
    expect(maxAgeSeconds("feeds", true)).toBe(7200);
    for (const kind of ["prices", "digest", "portfolio"] as const) expect(maxAgeSeconds(kind, true)).toBe(86_400);
    expect(maxAgeSeconds("company", true)).toBe(900);
    vi.stubEnv("REVALIDATE_TOKEN", "set-in-this-test");
    expect(maxAgeSeconds("feeds")).toBe(7200);
  });

  it("an entry is stored with the age and the tags of its kind", async () => {
    await sharedByRole(client("owner").supabase, { what: "x", params: null, tags: ["kind:news", "runs"], age: "feeds" }, async () => 1);
    expect(asked[0]).toMatchObject({ tags: ["kind:news", "runs"], revalidate: 900 });
  });
});

describe("the age is a real maximum (the time slot in every key)", () => {
  const T0 = Date.UTC(2026, 11, 16, 3, 0, 0); // on a slot boundary for 900 s
  const reader = () => {
    let n = 0;
    return { read: async () => ({ n: ++n }), count: () => n };
  };

  it("a shared entry older than its age is never returned, not even once; inside its age it is", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(T0);
      const { supabase } = client("owner");
      const r = reader();
      expect(await sharedByRole(supabase, entry(), r.read)).toEqual({ n: 1 });
      vi.setSystemTime(T0 + 899_000);
      expect(await sharedByRole(supabase, entry(), r.read)).toEqual({ n: 1 }); // still inside the 15 minutes: kept
      vi.setSystemTime(T0 + 901_000);
      expect(await sharedByRole(supabase, entry(), r.read)).toEqual({ n: 2 }); // older than its age: read again, at once
      vi.setSystemTime(T0 + 86_400_000);
      expect(await sharedByRole(supabase, entry(), r.read)).toEqual({ n: 3 }); // the next morning: never yesterday's
    } finally {
      vi.useRealTimers();
    }
  });

  it("an owner-only entry older than its age is never returned either", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(T0);
      const { supabase } = client("owner");
      const r = reader();
      expect(await ownerOnly(supabase, entry("lots"), r.read)).toEqual({ n: 1 });
      vi.setSystemTime(T0 + 901_000);
      expect(await ownerOnly(supabase, entry("lots"), r.read)).toEqual({ n: 2 });
    } finally {
      vi.useRealTimers();
    }
  });

  it("an entry written late in a slot is gone when the slot ends — its life is at most its age, never more", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(T0 + 800_000);
      const { supabase } = client("viewer");
      const r = reader();
      expect(await sharedByRole(supabase, entry(), r.read)).toEqual({ n: 1 });
      vi.setSystemTime(T0 + 900_000);
      expect(await sharedByRole(supabase, entry(), r.read)).toEqual({ n: 2 });
    } finally {
      vi.useRealTimers();
    }
  });

  it("the slot is the clock divided by the age, the last part of every key, and the tags stay", async () => {
    expect(timeSlot(900, T0)).toBe(`t${T0 / 1000 / 900}`);
    expect(timeSlot(900, T0 + 899_999)).toBe(timeSlot(900, T0));
    expect(timeSlot(900, T0 + 900_000)).not.toBe(timeSlot(900, T0));
    const { supabase } = client("owner");
    await sharedByRole(supabase, entry(), async () => 1);
    await ownerOnly(supabase, entry("lots"), async () => 1);
    for (const a of asked) {
      expect(a.key.at(-1)).toMatch(/^t\d+$/);
      expect(a.tags).toEqual(["series"]);
    }
    expect(asked).toHaveLength(2);
  });
});

describe("tags", () => {
  it("only the fixed names are tags", () => {
    for (const tag of TAGS) expect(isTag(tag)).toBe(true);
    for (const other of ["", "series ", "src:anything", "*", null, 3, undefined]) expect(isTag(other)).toBe(false);
  });
});

describe("cachedMany", () => {
  it("gives back the loader's own shape (a Map) from the stored copy, and reads once per role", async () => {
    const row = { id: "DGS10", source_id: "fred" };
    let reads = 0;
    const db = (role: string) => {
      const q: Record<string, unknown> = {};
      const answer = (data: unknown) => ({ data, error: null, count: 1 });
      const table = (name: string) => {
        const data = name === "series" ? [row] : name === "sources" ? [{ id: "fred", name: "FRED", shareable: true }] : [{ series_id: "DGS10", observation_date: "2026-12-01", value: "4.1", as_of: "2026-12-02T00:00:00Z" }];
        const chain: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => (reads++, Promise.resolve(answer(data)).then(ok)) };
        for (const m of ["select", "in", "gte", "order", "range", "eq", "limit"]) chain[m] = () => chain;
        return chain;
      };
      q.schema = () => ({ rpc: async () => ({ data: role, error: null }), from: table });
      return q as never;
    };
    const windows = [{ ids: ["DGS10"], since: "2026-01-01" }];
    const first = await cachedMany(db("viewer"), windows);
    const after = reads;
    const second = await cachedMany(db("viewer"), windows);
    expect(reads).toBe(after);
    for (const loaded of [first, second]) {
      if (loaded.kind !== "readable") throw new Error("expected a readable answer");
      expect(loaded.role).toBe("viewer");
      expect(loaded.series.get("DGS10")?.points).toEqual([{ date: "2026-12-01", value: 4.1 }]);
    }
  });
});
