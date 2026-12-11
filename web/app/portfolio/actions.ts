"use server";

// Every change in the Portfolio section (SPEC-0005 REQ-502 – REQ-505, SPEC-0006). Each runs as the logged-in user, so
// row-level security decides (only the owner's own rows); the inputs are checked first by the pure functions in
// lib/ticker.ts and lib/lot-input.ts. Nothing is logged.
//
// Adding a ticker is on the fast path (owner, 2026-12-08; 2026-12-11): no separate role check (the database refuses
// anyone but the owner); one Yahoo call — started beside the registry read — both checks the ticker and gives the row
// the page shows at once (a year of daily closes and the 52-week range, never stored), with its USD value at the
// latest stored rate (or, for a currency with none yet, NBG's latest, also never stored); one database call registers
// and inserts it. The page itself is re-read by the browser afterwards (router.refresh), not inside this answer. The
// stored-price check and the GitHub download start run after the answer is sent (next/server after()).
import { after } from "next/server";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { startBackfill } from "@/lib/dispatch";
import { checkLot, checkPortfolioName } from "@/lib/lot-input";
import { createClient } from "@/lib/supabase/server";
import { fxSeriesFor, stepAt, usdPerUnit } from "@/lib/fx";
import { nbgUsdRateToday } from "@/lib/fx-today";
import { readObservations } from "@/lib/load-many";
import { checkTickerWithCloses, normaliseTicker } from "@/lib/ticker";
import { nearMatches, type Suggestion } from "@/lib/ticker-search";
import { CLASS_KEYS, classInfo, isAssetClass } from "@/lib/wm/classes";
import { checkTargets } from "@/lib/wm/targets";

export type ActionState = { ok: boolean; message: string } | null;
/** A new row's first look, from the one Yahoo call that checked it (never stored). `rateNote`: where a USD rate that
 *  is not yet stored came from. */
export type Preview = {
  name: string;
  currency: string;
  isIndex: boolean;
  points: { date: string; value: number }[];
  low52w: number | null;
  high52w: number | null;
  usdRate: number | null;
  rateNote: string | null;
};
export type AddResult =
  | { ok: false; message: string; suggestions?: Suggestion[] }
  | { ok: true; ticker: string; message: string; preview: Preview | null };

type Client = Awaited<ReturnType<typeof createClient>>;

const SORRY = "That did not work — reload the page and try again.";
const NOT_OWNER = "Only the site's owner can add tickers.";
const today = () => new Date().toISOString().slice(0, 10);
const denied = (code: string | undefined) => code === "42501";

/** The registry row for a ticker: a price series (an index among them), an economic series (refused), or none yet. */
async function registered(supabase: Client, ticker: string): Promise<"price" | "index" | "economic" | "none" | "error"> {
  const known = await supabase.schema("core").from("series").select("source_id, instrument_type").eq("id", ticker).maybeSingle();
  if (known.error) return "error";
  if (!known.data) return "none";
  const row = known.data as { source_id: string; instrument_type: string | null };
  if (row.source_id !== "yahoo" && row.source_id !== "fmp") return "economic";
  return row.instrument_type === "INDEX" ? "index" : "price";
}

const INDEX_NOT_HELD = (t: string) => `${t} is an index: it can be watched, not held — add a fund that tracks it instead.`;

/** The arguments track_symbol and watch_symbol take for a checked ticker (SPEC-0010 REQ-1011). */
const trackArgs = (c: { ticker: string; name: string; quoteCurrency: string; exchange: string | null; type: string }) => ({
  p_symbol: c.ticker,
  p_name: c.name,
  p_quote_currency: c.quoteCurrency,
  p_exchange: c.exchange,
  p_type: c.type,
});

/** After the answer is sent: start the 10-year download when the ticker has no stored prices yet. */
function ensurePricesLater(supabase: Client, ticker: string): void {
  after(async () => {
    const stored = await supabase.schema("markets").from("observations_latest").select("observation_date").eq("series_id", ticker).limit(1);
    if (!stored.error && stored.data.length === 0) await startBackfill();
  });
}

/** A known price series, or a ticker Yahoo accepts that is then registered (for a holding: lots need the registry row). */
async function resolveTicker(supabase: Client, input: string): Promise<{ ok: true; ticker: string } | { ok: false; message: string }> {
  const n = normaliseTicker(input);
  if (!n.ok) return n;
  const kind = await registered(supabase, n.ticker);
  if (kind === "error") return { ok: false, message: SORRY };
  if (kind === "economic") return { ok: false, message: `${n.ticker} is the name of an economic series here, not a ticker.` };
  if (kind === "index") return { ok: false, message: INDEX_NOT_HELD(n.ticker) };
  if (kind === "price") return { ok: true, ticker: n.ticker };
  const { check } = await checkTickerWithCloses(n.ticker);
  if (!check.ok) return check;
  if (check.type === "INDEX") return { ok: false, message: INDEX_NOT_HELD(check.ticker) };
  const tracked = await supabase.schema("portfolio").rpc("track_symbol", trackArgs(check));
  if (tracked.error) return { ok: false, message: denied(tracked.error.code) ? NOT_OWNER : SORRY };
  return { ok: true, ticker: check.ticker };
}

/** USD per one unit of `currency` today: the latest stored official rate, else NBG's latest (a new currency's rates
 *  are still downloading; shown, never stored), else none. */
async function usdRateNow(supabase: Client, currency: string): Promise<{ rate: number | null; note: string | null }> {
  if (currency === "USD") return { rate: 1, note: null };
  const ids = fxSeriesFor(currency);
  if (!ids) return { rate: null, note: null };
  const day = today();
  const from = new Date(Date.parse(`${day}T00:00:00Z`) - 31 * 86_400_000).toISOString().slice(0, 10);
  try {
    const rows = await readObservations(supabase, ids, from);
    const fx = new Map<string, { date: string; value: number }[]>(ids.map((id) => [id, []]));
    for (const o of rows) fx.get(o.series_id)?.push({ date: o.observation_date, value: Number(o.value) });
    const stored = stepAt(usdPerUnit(currency, fx), day);
    if (stored !== null) return { rate: stored, note: null };
  } catch {
    // no stored rate readable: try today's
  }
  const live = await nbgUsdRateToday(currency);
  return { rate: live, note: live === null ? null : "NBG's latest rate; its history is downloading" };
}

/** Add a ticker to a list (`listId` empty: General). Called straight from the page's form; the browser re-reads the
 *  page afterwards. A ticker Yahoo does not know exactly (VWRA) answers with the listings that match (VWRA.L …). */
export async function addToWatchlist(listId: string, input: string): Promise<AddResult> {
  const n = normaliseTicker(input);
  if (!n.ok) return n;
  const supabase = await createClient();
  const list = listId || null;
  // the check and its first look start beside the registry read (it never throws)
  const yahoo = checkTickerWithCloses(n.ticker, fetch, "1y");
  const kind = await registered(supabase, n.ticker);
  if (kind === "error") return { ok: false, message: SORRY };
  if (kind === "economic") return { ok: false, message: `${n.ticker} is the name of an economic series here, not a ticker.` };
  const already = { ok: false as const, message: `${n.ticker} is already in this list.` };
  if (kind === "price" || kind === "index") {
    const added = await supabase.schema("portfolio").from("watchlist").insert({ symbol: n.ticker, ...(list ? { watchlist_id: list } : {}) });
    if (added.error) {
      if (added.error.code === "23505") return already;
      return { ok: false, message: denied(added.error.code) ? NOT_OWNER : SORRY };
    }
    ensurePricesLater(supabase, n.ticker);
    const { check, closes, range52w } = await yahoo;
    const preview = check.ok ? await previewOf(supabase, check, closes, range52w) : null;
    return { ok: true, ticker: n.ticker, message: `Added ${n.ticker}.`, preview };
  }
  const { check, closes, range52w } = await yahoo;
  if (!check.ok) {
    if (!check.message.startsWith("Unknown ticker")) return check;
    const suggestions = await nearMatches(n.ticker);
    return suggestions.length
      ? { ok: false, message: `No listing is called ${n.ticker} exactly — pick one of these.`, suggestions }
      : check;
  }
  const [watched, preview] = await Promise.all([
    supabase.schema("portfolio").rpc("watch_symbol", { p_list: list, ...trackArgs(check) }),
    previewOf(supabase, check, closes, range52w),
  ]);
  if (watched.error) return { ok: false, message: denied(watched.error.code) ? NOT_OWNER : SORRY };
  if (watched.data === false) return already;
  ensurePricesLater(supabase, check.ticker);
  return {
    ok: true,
    ticker: check.ticker,
    message: `Added ${check.ticker} — the price is Yahoo's latest; the 10-year history is downloading.`,
    preview,
  };
}

async function previewOf(
  supabase: Client,
  check: { name: string; currency: string; type: string },
  points: { date: string; value: number }[],
  range52w: { low: number | null; high: number | null },
): Promise<Preview> {
  const isIndex = check.type === "INDEX";
  const usd = isIndex ? { rate: null, note: null } : await usdRateNow(supabase, check.currency);
  return {
    name: check.name, currency: check.currency, isIndex, points, low52w: range52w.low, high52w: range52w.high,
    usdRate: usd.rate, rateNote: usd.note,
  };
}

/** Removes a ticker from a list (called with the list and the symbol from the row). */
export async function removeFromWatchlist(form: FormData): Promise<void> {
  const supabase = await createClient();
  await supabase
    .schema("portfolio")
    .from("watchlist")
    .delete()
    .eq("watchlist_id", String(form.get("list") ?? ""))
    .eq("symbol", String(form.get("symbol") ?? ""));
  refresh();
}

export async function createWatchlist(_prev: ActionState, form: FormData): Promise<ActionState> {
  const name = checkPortfolioName(String(form.get("name") ?? ""));
  if (!name.ok) return { ok: false, message: name.message };
  const supabase = await createClient();
  const made = await supabase.schema("portfolio").from("watchlists").insert({ name: name.value }).select("id").single();
  if (made.error) {
    if (made.error.code === "23505") return { ok: false, message: `There is already a list called “${name.value}”.` };
    return { ok: false, message: SORRY };
  }
  redirect(`/portfolio?list=${(made.data as { id: string }).id}`);
}

export async function renameWatchlist(_prev: ActionState, form: FormData): Promise<ActionState> {
  const name = checkPortfolioName(String(form.get("name") ?? ""));
  if (!name.ok) return { ok: false, message: name.message };
  const supabase = await createClient();
  const done = await supabase.schema("portfolio").from("watchlists").update({ name: name.value }).eq("id", String(form.get("id") ?? ""));
  if (done.error) {
    if (done.error.code === "23505") return { ok: false, message: `There is already a list called “${name.value}”.` };
    return { ok: false, message: SORRY };
  }
  refresh();
  return { ok: true, message: "Renamed." };
}

/** Deletes a list and only its rows (General is refused by the database). */
export async function deleteWatchlist(form: FormData): Promise<void> {
  const supabase = await createClient();
  await supabase.schema("portfolio").from("watchlists").delete().eq("id", String(form.get("id") ?? ""));
  redirect("/portfolio");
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
  ensurePricesLater(supabase, resolved.ticker);
  refresh();
  return { ok: true, message: `Added ${resolved.ticker}.` };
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

// ---------------------------------------------------------------- Analytics (SPEC-0007)

/** The owner's asset class for a ticker (REQ-701); an empty choice goes back to the default from the quote. */
export async function setAssetClass(form: FormData): Promise<void> {
  const symbol = String(form.get("symbol") ?? "");
  const choice = String(form.get("assetClass") ?? "");
  const supabase = await createClient();
  if (isAssetClass(choice)) {
    await supabase
      .schema("portfolio")
      .from("asset_classes")
      .upsert({ symbol, asset_class: choice, updated_at: new Date().toISOString() }, { onConflict: "user_id,symbol" });
  } else {
    await supabase.schema("portfolio").from("asset_classes").delete().eq("symbol", symbol);
  }
  refresh();
}

/** A portfolio's target per asset class (REQ-706 panel 4): every class saved, blank = 0. */
export async function saveTargets(_prev: ActionState, form: FormData): Promise<ActionState> {
  const portfolioId = String(form.get("portfolioId") ?? "");
  const checked = checkTargets((k) => String(form.get(k) ?? ""), (k) => classInfo(k).label);
  if (!checked.ok) return { ok: false, message: checked.message };
  const supabase = await createClient();
  const rows = CLASS_KEYS.map((k) => ({ portfolio_id: portfolioId, asset_class: k, target_pct: checked.value.get(k) ?? 0 }));
  const saved = await supabase.schema("portfolio").from("targets").upsert(rows, { onConflict: "portfolio_id,asset_class" });
  if (saved.error) return { ok: false, message: denied(saved.error.code) ? "Only the site's owner can save targets." : SORRY };
  refresh();
  const total = [...checked.value.values()].reduce((a, v) => a + v, 0);
  return { ok: true, message: Math.abs(total - 100) > 0.005 ? `Saved — the targets add up to ${total.toFixed(2)}%, not 100%.` : "Saved." };
}
