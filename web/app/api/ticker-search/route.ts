// The Watchlist's ticker search (owner, 2026-12-11): GET ?q=<what was typed> → up to 8 listings with exchange, type,
// currency and latest price (lib/ticker-search.ts). Behind the login like every page (proxy.ts sends a visitor without a
// session to /login); the server alone talks to Yahoo. Nothing is stored or logged.
import { NextResponse, type NextRequest } from "next/server";
import { searchTickers } from "@/lib/ticker-search";
import { warmYahooSession } from "@/lib/yahoo-summary";

export async function GET(request: NextRequest) {
  // the Add that follows the typing reads the ticker's profile (its logo) through a Yahoo session: start it now
  warmYahooSession();
  const result = await searchTickers(request.nextUrl.searchParams.get("q") ?? "");
  return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
}
