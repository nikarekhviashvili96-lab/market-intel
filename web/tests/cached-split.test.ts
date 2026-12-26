// ADR-0104 / D-085 part two — a long answer is kept in parts (lib/cached.ts `throughCache`): Next.js refuses a
// data-cache entry over 2 MB, so before this an answer that long was simply read again on every request. Here the
// stand-in for Next.js's data cache refuses an oversized entry the way Next.js does (it measures the entry's JSON,
// the body being a string inside it) and drops entries by tag, as `revalidateTag` / `updateTag` do.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const LIMIT = 2 * 1024 * 1024;
const store = new Map<string, { body: string; tags: string[] }>();
const refused: string[] = [];

vi.mock("next/cache", () => ({
  unstable_cache: (fn: () => Promise<unknown>, key: string[], options: { tags: string[] }) => async () => {
    const k = JSON.stringify(key);
    const kept = store.get(k);
    if (kept) return JSON.parse(kept.body);
    const body = JSON.stringify(await fn());
    // incremental-cache/index.js: `JSON.stringify(data).length > 2 * 1024 * 1024` → not stored
    if (JSON.stringify({ kind: "FETCH", data: { headers: {}, body, status: 200, url: "" }, revalidate: 900 }).length > LIMIT) refused.push(k);
    else store.set(k, { body, tags: options.tags });
    return JSON.parse(body);
  },
}));
const dropTag = (tag: string) => {
  for (const [k, v] of store) if (v.tags.includes(tag)) store.delete(k);
};

import { ownerOnly, PART_CHARS, sharedByRole, SPLIT_OVER, type Entry } from "@/lib/cached";

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
function client(role: string, sub = "user-1") {
  return {
    schema: () => ({ rpc: async () => ({ data: role, error: null }) }),
    auth: { getSession: async () => ({ data: { session: { access_token: `${b64({ alg: "x" })}.${b64({ sub })}.s` } } }) },
  } as never;
}

/** A series of daily closes whose JSON is well over 2 MB (about 3.6 MB), with quotes and non-ASCII text in it. */
const longSeries = (seed = 1) =>
  Array.from({ length: 60_000 }, (_, i) => ({ date: `20${String(10 + (i % 80)).padStart(2, "0")}-01-${String((i % 28) + 1).padStart(2, "0")}`, value: i * seed + 0.125, note: i % 500 === 0 ? 'a "quoted" ₾ note' : "close" }));

const entry = (tags: Entry<unknown>["tags"] = ["portfolio", "series"]): Entry<unknown> => ({ what: "long", params: { id: "X" }, tags, age: "prices" });

// Every key ends with its time slot (the clock divided by the entry's age, lib/cached.ts `timeSlot`). On the real
// clock a test that happened to run across a slot's end did not find what it had just stored and failed — rarely,
// and only by the time of day. So the clock stands still here, in the middle of a slot; only `Date` is replaced,
// timers and promises run as always.
const MID_SLOT = Date.UTC(2026, 11, 16, 3, 7, 30);

beforeEach(() => {
  store.clear();
  refused.length = 0;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(MID_SLOT);
});
afterEach(() => {
  vi.useRealTimers();
});

// The cases build and compare megabytes of JSON: seconds on a loaded machine, past Vitest's 5 s (lesson L-019).
describe("a long series is stored in parts and read back identical", { timeout: 60_000 }, () => {
  it("an answer over the limit is stored (nothing refused) and the second request reads nothing", async () => {
    const series = longSeries();
    expect(JSON.stringify(series).length).toBeGreaterThan(LIMIT);
    let reads = 0;
    const read = async () => (reads++, series);
    const first = await sharedByRole(client("owner"), entry(), read);
    expect(first).toEqual(series);
    expect(refused).toEqual([]);
    const parts = Math.ceil(JSON.stringify(series).length / PART_CHARS);
    expect(store.size).toBe(1 + parts); // the head and every part
    const second = await sharedByRole(client("owner"), entry(), read);
    expect(reads).toBe(1);
    expect(second).toEqual(series);
    expect(JSON.stringify(second)).toBe(JSON.stringify(series));
  });

  it("every part carries the entry's tags and stays under the limit; the parts' keys extend the entry's own key", async () => {
    await ownerOnly(client("owner"), entry(), async () => longSeries());
    const keys = [...store.keys()].map((k) => JSON.parse(k) as string[]);
    const head = keys.find((k) => !k.includes("part"))!;
    for (const [k, v] of store) {
      expect(v.tags).toEqual(["portfolio", "series"]);
      expect(JSON.stringify(v.body).length).toBeLessThan(LIMIT);
      const key = JSON.parse(k) as string[];
      expect(key.slice(0, head.length)).toEqual(head); // role, user id and time slot included
    }
    expect(head.slice(1, 3)).toEqual(["owner", "user-1"]);
  });

  it("one invalidation by any of its tags drops the head and every part: the next request reads the new rows", async () => {
    for (const tag of ["portfolio", "series"]) {
      store.clear();
      let version = 1;
      const read = async () => longSeries(version);
      await sharedByRole(client("owner"), entry(), read);
      expect(store.size).toBeGreaterThan(2);
      dropTag(tag);
      expect(store.size).toBe(0);
      version = 2;
      expect(await sharedByRole(client("owner"), entry(), read)).toEqual(longSeries(2));
    }
  });

  it("a small answer is stored whole, as before — one entry, no parts", async () => {
    const small = { rows: [1, 2, 3] };
    expect(await sharedByRole(client("viewer"), entry(), async () => small)).toEqual(small);
    expect(store.size).toBe(1);
    expect(JSON.parse([...store.values()][0].body)).toEqual(small);
    expect(SPLIT_OVER).toBeLessThan(LIMIT);
  });

  it("a viewer does not find an owner's parts, and another owner account does not either", async () => {
    await sharedByRole(client("owner"), entry(), async () => longSeries(1));
    expect(await sharedByRole(client("viewer"), entry(), async () => [{ date: "2026-01-01", value: 1 }])).toEqual([{ date: "2026-01-01", value: 1 }]);
    store.clear();
    await ownerOnly(client("owner", "user-1"), entry(), async () => longSeries(1));
    expect(await ownerOnly(client("owner", "user-2"), entry(), async () => longSeries(3))).toEqual(longSeries(3));
    await expect(ownerOnly(client("viewer"), entry(), async () => "never")).rejects.toThrow(/not the owner/);
  });

  it("parts of an earlier version stored late — behind an invalidation — never land among the new version's parts", async () => {
    // two versions of exactly the same length (two flags swapped): a length check alone could not tell them apart
    const version = (flagged: "a" | "b") => ({ portfolios: [{ id: "a", on: flagged === "a" }, { id: "b", on: flagged !== "a" }], closes: longSeries() });
    expect(JSON.stringify(version("a")).length).toBe(JSON.stringify(version("b")).length);
    await sharedByRole(client("owner"), entry(), async () => version("a"));
    const late = [...store].filter(([k]) => k.includes('"part"')); // what a slow request of version a is still writing
    dropTag("portfolio"); // the owner's change
    await sharedByRole(client("owner"), entry(), async () => version("b"));
    for (const [k, v] of late) store.set(k, v); // … and its parts arrive now
    let reads = 0;
    const again = await sharedByRole(client("owner"), entry(), async () => (reads++, version("b")));
    expect(JSON.stringify(again)).toBe(JSON.stringify(version("b")));
    expect(reads).toBe(0); // from the cache, whole and of one version
  });

  it("a part that is gone is filled from one fresh read when the data is the same, and a changed answer is never mixed", async () => {
    let reads = 0;
    let version = 1;
    const read = async () => (reads++, longSeries(version));
    await sharedByRole(client("owner"), entry(), read);
    const aPart = [...store.keys()].find((k) => k.includes('"part"'))!;
    store.delete(aPart);
    expect(await sharedByRole(client("owner"), entry(), read)).toEqual(longSeries(1));
    expect(reads).toBe(2);
    expect(store.has(aPart)).toBe(true); // stored again
    // the same part gone and the database now answers something of another length: the fresh answer, whole
    store.delete(aPart);
    version = 123_456;
    expect(await sharedByRole(client("owner"), entry(), read)).toEqual(longSeries(123_456));
  });
});
