"use server";

// Every change in the Portfolio section (SPEC-0005 REQ-502 – REQ-505). Each runs as the logged-in user, so row-level
// security decides (only the owner's own rows); the inputs are checked first by the pure functions in lib/ticker.ts
// and lib/lot-input.ts. A newly registered ticker starts its price download (lib/dispatch.ts). Nothing is logged.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { backfillMessage, startBackfill } from "@/lib/dispatch";
import { checkLot, checkPortfolioName } from "@/lib/lot-input";
import { createClient } from "@/lib/supabase/server";
import { checkTicker, normaliseTicker } from "@/lib/ticker";

export type ActionState = { ok: boolean; message: string } | null;

const SORRY = "That did not work — reload the page and try again.";
const today = () => new Date().toISOString().slice(0, 10);

/** A known price series, or a ticker Yahoo accepts that is then registered; returns its id or the reason it is not. */
async function resolveTicker(
  supabase: Awaited<ReturnType<typeof createClient>>,
  input: string,
): Promise<{ ok: true; ticker: string; isNew: boolean } | { ok: false; message: string }> {
  // the owner only, before anything leaves the server (Yahoo, the GitHub dispatch); the database refuses others too
  const role = await supabase.schema("core").rpc("app_role");
  if (role.error || role.data !== "owner") return { ok: false, message: "Only the site's owner can add tickers." };
  const n = normaliseTicker(input);
  if (!n.ok) return n;
  const known = await supabase.schema("core").from("series").select("id, source_id").eq("id", n.ticker).maybeSingle();
  if (known.error) return { ok: false, message: SORRY };
  if (known.data) {
    const source = (known.data as { source_id: string }).source_id;
    if (source === "yahoo" || source === "fmp") return { ok: true, ticker: n.ticker, isNew: false };
    return { ok: false, message: `${n.ticker} is the name of an economic series here, not a ticker.` };
  }
  const check = await checkTicker(n.ticker);
  if (!check.ok) return check;
  const tracked = await supabase.schema("portfolio").rpc("track_symbol", { p_symbol: check.ticker, p_name: check.name });
  if (tracked.error) return { ok: false, message: SORRY };
  return { ok: true, ticker: check.ticker, isNew: true };
}

/** After a ticker is saved: start the download when it has no stored prices yet. */
async function afterSaved(supabase: Awaited<ReturnType<typeof createClient>>, ticker: string): Promise<string> {
  const stored = await supabase
    .schema("markets")
    .from("observations_latest")
    .select("observation_date")
    .eq("series_id", ticker)
    .limit(1);
  if (!stored.error && stored.data.length) return `Added ${ticker}.`;
  return backfillMessage(ticker, await startBackfill());
}

export async function addToWatchlist(_prev: ActionState, form: FormData): Promise<ActionState> {
  const supabase = await createClient();
  const resolved = await resolveTicker(supabase, String(form.get("ticker") ?? ""));
  if (!resolved.ok) return { ok: false, message: resolved.message };
  const added = await supabase.schema("portfolio").from("watchlist").insert({ symbol: resolved.ticker });
  if (added.error) {
    if (added.error.code === "23505") return { ok: false, message: `${resolved.ticker} is already on the watchlist.` };
    return { ok: false, message: SORRY };
  }
  const message = await afterSaved(supabase, resolved.ticker);
  refresh();
  return { ok: true, message };
}

export async function removeFromWatchlist(form: FormData): Promise<void> {
  const supabase = await createClient();
  await supabase.schema("portfolio").from("watchlist").delete().eq("symbol", String(form.get("symbol") ?? ""));
  refresh();
}

export async function createPortfolio(_prev: ActionState, form: FormData): Promise<ActionState> {
  const name = checkPortfolioName(String(form.get("name") ?? ""));
  if (!name.ok) return { ok: false, message: name.message };
  const supabase = await createClient();
  const made = await supabase.schema("portfolio").from("portfolios").insert({ name: name.value }).select("id").single();
  if (made.error) {
    if (made.error.code === "23505") return { ok: false, message: `There is already a portfolio called “${name.value}”.` };
    return { ok: false, message: SORRY };
  }
  redirect(`/portfolio/portfolios?p=${(made.data as { id: string }).id}`);
}

export async function renamePortfolio(_prev: ActionState, form: FormData): Promise<ActionState> {
  const name = checkPortfolioName(String(form.get("name") ?? ""));
  if (!name.ok) return { ok: false, message: name.message };
  const supabase = await createClient();
  const done = await supabase.schema("portfolio").from("portfolios").update({ name: name.value }).eq("id", String(form.get("id") ?? ""));
  if (done.error) {
    if (done.error.code === "23505") return { ok: false, message: `There is already a portfolio called “${name.value}”.` };
    return { ok: false, message: SORRY };
  }
  refresh();
  return { ok: true, message: "Renamed." };
}

export async function deletePortfolio(form: FormData): Promise<void> {
  const supabase = await createClient();
  await supabase.schema("portfolio").from("portfolios").delete().eq("id", String(form.get("id") ?? ""));
  redirect("/portfolio/portfolios");
}

export async function addLot(_prev: ActionState, form: FormData): Promise<ActionState> {
  const lot = checkLot(String(form.get("quantity") ?? ""), String(form.get("buyPrice") ?? ""), String(form.get("buyDate") ?? ""), today());
  if (!lot.ok) return { ok: false, message: lot.message };
  const supabase = await createClient();
  const resolved = await resolveTicker(supabase, String(form.get("ticker") ?? ""));
  if (!resolved.ok) return { ok: false, message: resolved.message };
  const added = await supabase.schema("portfolio").from("lots").insert({
    portfolio_id: String(form.get("portfolioId") ?? ""),
    symbol: resolved.ticker,
    quantity: lot.value.quantity,
    buy_price: lot.value.buyPrice,
    buy_date: lot.value.buyDate,
  });
  if (added.error) return { ok: false, message: SORRY };
  const message = await afterSaved(supabase, resolved.ticker);
  refresh();
  return { ok: true, message };
}

export async function updateLot(_prev: ActionState, form: FormData): Promise<ActionState> {
  const lot = checkLot(String(form.get("quantity") ?? ""), String(form.get("buyPrice") ?? ""), String(form.get("buyDate") ?? ""), today());
  if (!lot.ok) return { ok: false, message: lot.message };
  const supabase = await createClient();
  const done = await supabase
    .schema("portfolio")
    .from("lots")
    .update({ quantity: lot.value.quantity, buy_price: lot.value.buyPrice, buy_date: lot.value.buyDate })
    .eq("id", String(form.get("id") ?? ""));
  if (done.error) return { ok: false, message: SORRY };
  refresh();
  return { ok: true, message: "Saved." };
}

export async function deleteLot(form: FormData): Promise<void> {
  const supabase = await createClient();
  await supabase.schema("portfolio").from("lots").delete().eq("id", String(form.get("id") ?? ""));
  refresh();
}
