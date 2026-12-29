// PLAN-0016 T6 (SPEC-0025 REQ-2502, AC-2502): "Save request" stores one checked row under the owner's own session and
// answers with its id; nobody else reaches the table, and a refused insert is a plain sentence, never the database's words.
import { beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({ role: { data: "owner" as string | null, error: null as object | null }, user: { id: "u-1" } as { id: string } | null, answer: { data: { id: "r-1" }, error: null } as unknown, inserted: [] as unknown[] }));
vi.mock("@/lib/role", () => ({ roleAnswer: async () => fake.role }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: fake.user } }) },
    schema: (schema: string) => ({
      from: (table: string) => ({
        insert: (row: unknown) => {
          fake.inserted.push([schema, table, row]);
          return { select: () => ({ single: async () => { if (fake.answer instanceof Error) throw fake.answer; return fake.answer; } }) };
        },
      }),
    }),
  }),
}));

import * as route from "@/app/api/research/request/route";

const { POST } = route;

const ASKED = { mode: "overview", language: "en", country: "Sampleland", topic: "aml" };
const send = async (body: unknown) => {
  const res = await POST(new Request("http://site.example/api/research/request", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
  return [res.status, await res.json()];
};

beforeEach(() => Object.assign(fake, { role: { data: "owner", error: null }, user: { id: "u-1" }, answer: { data: { id: "r-1" }, error: null }, inserted: [] }));

describe("POST /api/research/request", () => {
  it("stores the checked row as the owner's, whatever else was sent, and answers its id", async () => {
    expect(await send({ ...ASKED, created_by: "somebody", id: "mine", standards: ["brrd"] })).toEqual([201, { id: "r-1" }]);
    expect(fake.inserted).toEqual([["markets", "research_requests", { mode: "overview", language: "en", country: "Sampleland", topic: "aml", own_topic: null, focus: null, standards: [], created_by: "u-1" }]]);
  });

  it("What interests me most goes into its column, for a listed topic and for own words; one too long is refused here", async () => {
    const focus = "Who pays into the fund, and what happens when it is empty?";
    expect(await send({ ...ASKED, focus })).toEqual([201, { id: "r-1" }]);
    expect(await send({ ...ASKED, topic: "own", own_topic: "Shadow banks", focus })).toEqual([201, { id: "r-1" }]);
    expect(fake.inserted.map((row) => (row as [string, string, object])[2])).toEqual([expect.objectContaining({ topic: "aml", own_topic: null, focus }), expect.objectContaining({ topic: null, own_topic: "Shadow banks", focus })]);
    expect(await send({ ...ASKED, focus: "x".repeat(401) })).toEqual([400, { error: '"What interests me most" may have at most 400 characters.' }]);
    expect(fake.inserted).toHaveLength(2);
  });

  it("a viewer, a stranger and a role that could not be read get not found, and nothing is written", async () => {
    for (const role of [{ data: "viewer", error: null }, { data: null, error: null }, { data: "owner", error: { message: "x" } }]) {
      fake.role = role;
      expect(await send(ASKED)).toEqual([404, { error: "Not found." }]);
    }
    expect(fake.inserted).toEqual([]);
  });

  it("every other method answers what a viewer's POST gets, the owner too, so nothing tells that the route is there", async () => {
    const others = route as unknown as Record<string, (() => Promise<Response> | Response) | undefined>;
    for (const method of ["GET", "HEAD", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
      const res = await others[method]?.();
      expect([method, res?.status, await res?.json()]).toEqual([method, 404, { error: "Not found." }]);
    }
    expect(fake.inserted).toEqual([]);
  });

  it("a request that cannot be read or is not on offer is refused before the database", async () => {
    expect(await send("not json")).toEqual([400, { error: "The request could not be read." }]);
    expect(await send({ ...ASKED, mode: "comparison" })).toEqual([400, { error: "Only an Overview can be asked for now." }]);
    expect(fake.inserted).toEqual([]);
  });

  it("an insert that is refused, throws or gives no id was not saved, and says only that", async () => {
    for (const answer of [{ data: null, error: { message: "relation research_requests does not exist" } }, { data: {}, error: null }, new Error("network")]) {
      fake.answer = answer;
      expect(await send(ASKED)).toEqual([502, { error: "The request could not be saved. Nothing was stored and nothing was started." }]);
    }
  });
});
