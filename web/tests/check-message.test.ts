// PLAN-0003 T1, link (c): the site's boundary. The site's own database client, given the answer the data API was
// recorded to send for a refused check (tests/fixtures/deferred-check-error.json — tests/db/test_deferred_check_text.py
// holds the real data API to the same file), yields the database's sentence; every other error yields the generic line.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { CHECK_CODE, SORRY, checkMessage } from "@/lib/check-message";

const RECORDED = readFileSync(join(import.meta.dirname, "fixtures", "deferred-check-error.json"), "utf8");
const SENTENCE = "You hold 20 on that date";

/** The Supabase client the site uses, with the network replaced by one fixed answer. */
function clientAnswering(status: number, body: string) {
  const asked: { method: string; url: string }[] = [];
  const client = createClient("http://data-api.test", "not-a-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        asked.push({ method: init?.method ?? "GET", url: String(input) });
        return new Response(body, { status, headers: { "Content-Type": "application/json; charset=utf-8" } });
      },
    },
  });
  return { client, asked };
}

/** The lot edit of app/portfolio/actions.ts updateLot, as the site sends it. */
const editLot = (client: ReturnType<typeof clientAnswering>["client"]) =>
  client.schema("portfolio").from("lots").update({ quantity: 25, buy_price: 100, buy_date: "2026-01-05" }).eq("id", "lot-1");

describe("checkMessage", () => {
  it("the site's database client, given the recorded answer, yields the database's sentence", async () => {
    const { client, asked } = clientAnswering(400, RECORDED);
    const done = await editLot(client);
    expect(asked).toHaveLength(1);
    expect(asked[0].method).toBe("PATCH");
    expect(done.error?.code).toBe(CHECK_CODE);
    expect(done.error?.message).toBe(SENTENCE);
    expect(checkMessage(done.error)).toBe(SENTENCE);
  });

  it("the recorded answer carries our code and the sentence, and nothing else to show", () => {
    expect(JSON.parse(RECORDED)).toEqual({ code: CHECK_CODE, details: null, hint: null, message: SENTENCE });
  });

  it("another code yields the generic line, never the database's text", async () => {
    const internal = 'new row for relation "lots" violates check constraint "lots_quantity_check"';
    const { client } = clientAnswering(400, JSON.stringify({ code: "23514", details: "Failing row contains (…).", hint: null, message: internal }));
    const done = await editLot(client);
    expect(done.error?.message).toBe(internal); // the client did hand the internal text over
    expect(checkMessage(done.error)).toBe(SORRY);
  });

  it.each([
    ["a plain raise (P0001)", { code: "P0001", message: SENTENCE }],
    ["not allowed (42501)", { code: "42501", message: "permission denied for table lots" }],
    ["the data API's own error", { code: "PGRST116", message: "not one row" }],
    ["no code", { message: SENTENCE }],
    ["our code in another case", { code: "pf001", message: SENTENCE }],
    ["our code without a sentence", { code: CHECK_CODE, message: "" }],
    ["our code with a sentence that is not text", { code: CHECK_CODE, message: { text: SENTENCE } }],
    ["our code with more than one line", { code: CHECK_CODE, message: `${SENTENCE}\nCONTEXT: PL/pgSQL function` }],
    ["our code with a text too long for a form", { code: CHECK_CODE, message: "x".repeat(201) }],
    ["a thrown error", new Error("fetch failed")],
    ["nothing", null],
    ["text", SENTENCE],
  ])("%s yields the generic line", (_what, error) => {
    expect(checkMessage(error)).toBe(SORRY);
  });

  it("the generic line is the one the forms already show", () => {
    expect(SORRY).toBe("That did not work — reload the page and try again.");
  });
});
