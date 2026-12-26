// @vitest-environment node
// D-171: the headlines Today reads for the watchlist's movers (lib/load-feed.ts `loadNewsSince`) leave out the Emerging
// Markets country news (region "em", PLAN-0013) and keep every other region — the real loader and the real data-API
// client, over HTTP, against the browser checks' fake.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FAKE_PORT, startFakeSupabase, TABLES, TEST_EMAIL, TEST_PASSWORD } from "../e2e/fake-supabase";
import { loadNewsSince } from "@/lib/load-feed";
import { headlineFor } from "@/lib/movers";

// this test's own fake, beside the browser checks' one and that of load-sell.test.ts
const PORT = FAKE_PORT - 2;
const NOW = new Date();
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();
const item = (region: string, hours: number) => ({
  link: `https://example.test/d171/${region}`, title: `Examplecorp in the news: ${region}`, publisher: "Sample Wire", category: "News",
  source_id: "finnhub", kind: "news", region, image_url: null, published_at: hoursAgo(hours),
});
const COMPANY = { symbol: "EXMP", name: "Examplecorp Inc", fundFamily: null };

let server: Server;
let supabase: SupabaseClient;
const stored = TABLES["markets.feed_items"];

beforeAll(async () => {
  // the country news is the newest, so it is the one the mover would show
  TABLES["markets.feed_items"] = [item("em", 1), item("global", 2), item("investing", 3), item("georgia", 4), item("ai", 5)];
  server = await startFakeSupabase(PORT);
  supabase = createClient(`http://127.0.0.1:${PORT}`, "fake-anon", { auth: { persistSession: false, autoRefreshToken: false } });
  const signedIn = await supabase.auth.signInWithPassword({ email: TEST_EMAIL, password: TEST_PASSWORD });
  expect(signedIn.error).toBeNull();
}, 60_000);

afterAll(async () => {
  TABLES["markets.feed_items"] = stored;
  await new Promise((done) => server.close(done));
});

describe("the headlines read for the movers", () => {
  it("hold no country news, and every other region's", async () => {
    const news = await loadNewsSince(supabase, hoursAgo(72).slice(0, 10));
    expect(news.map((n) => n.link.split("/").pop())).toEqual(["global", "investing", "georgia", "ai"]);
  });
  it("so a mover never shows a country headline that names its company", async () => {
    const news = await loadNewsSince(supabase, hoursAgo(72).slice(0, 10));
    expect(headlineFor(COMPANY, news, NOW)?.link).toBe("https://example.test/d171/global");
  });
});
