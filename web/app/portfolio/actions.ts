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
//
// Logos at Add (owner, 2026-12-12): beside the chart call, Yahoo's profile (the company's website, a fund's issuer) is
// read and kept on the ticker's registry row before the answer, so the new row shows its logo at once and the page
// re-read keeps it — no waiting for the daily job (lib/yahoo-summary.ts, lib/logos.ts).
import { after } from "next/server";
import { refresh, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import type { Tag } from "@/lib/cached";
import { SORRY, checkMessage } from "@/lib/check-message";
import { startBackfill } from "@/lib/dispatch";
import { loadUsdRates } from "@/lib/load-portfolio";
import { checkLot, checkPortfolioName } from "@/lib/lot-input";
import { saleProceedsUsd } from "@/lib/multi-currency";
import { everydayName } from "@/lib/companies/names";
import { checkSale, type SaleInput } from "@/lib/sale-input";
import { createClient } from "@/lib/supabase/server";
import { fxSeriesFor, stepAt, usdPerUnit } from "@/lib/fx";
import { nbgUsdRateToday } from "@/lib/fx-today";
import { readObservations } from "@/lib/load-many";
import { logoProfileOf, type LogoProfile } from "@/lib/logos";
import { checkTickerWithCloses, normaliseTicker } from "@/lib/ticker";
import { nearMatches, type Suggestion } from "@/lib/ticker-search";
import { CLASS_KEYS, classInfo, isAssetClass } from "@/lib/wm/classes";
import { checkIpsForm } from "@/lib/wm/ips";
import { checkTargets } from "@/lib/wm/targets";
import { fetchLogoProfile } from "@/lib/yahoo-summary";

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
/** `logo`: what ties the new row's logo to the company, already kept on its registry row (null: Yahoo gave none). */
export type AddResult =
  | { ok: false; message: string; suggestions?: Suggestion[] }
  | { ok: true; ticker: string; message: string; preview: Preview | null; logo: LogoProfile | null };

type Client = Awaited<ReturnType<typeof createClient>>;

const NOT_OWNER = "Only the site's owner can add tickers.";
const today = () => new Date().toISOString().slice(0, 10);
const denied = (code: string | undefined) => code === "42501";

/** ADR-0104 Decision 4: the owner's own change marks every kept copy of the Portfolio records stale at once (the tag
 *  `portfolio` of lib/cached.ts — the Watchlist, Portfolios, Analytics, the Today block, the company page's holdings),
 *  so the next render reads the database again. Called by every action here after its write. */
const PORTFOLIO_TAG: Tag = "portfolio";
function changed(): void {
  updateTag(PORTFOLIO_TAG);
}

type Kind = "price" | "index" | "economic" | "none" | "error";

/** The registry row for a ticker: a price series (an index among them), an economic series (refused), or none yet;
 *  with its logo profile when it has one. "*": the profile columns may not exist yet while a deploy runs. */
async function registered(supabase: Client, ticker: string): Promise<{ kind: Kind; logo: LogoProfile | null }> {
  const known = await supabase.schema("core").from("series").select("*").eq("id", ticker).maybeSingle();
  if (known.error) return { kind: "error", logo: null };
  if (!known.data) return { kind: "none", logo: null };
  const row = known.data as { source_id: string; instrument_type: string | null; website?: string | null; fund_family?: string | null };
  if (row.source_id !== "yahoo" && row.source_id !== "fmp") return { kind: "economic", logo: null };
  const logo = logoProfileOf(row);
  return { kind: row.instrument_type === "INDEX" ? "index" : "price", logo: logo.website || logo.fundFamily ? logo : null };
}

/** Yahoo's logo profile for a ticker, kept on its registry row (portfolio.set_logo_profile) before it is returned, so
 *  the page re-read shows the same logo. Never fails the Add: no profile, or a refused write, leaves the initials or
 *  FMP's logo until the daily job fills it. A profile slower than LOGO_WAIT_MS (a cold Yahoo session: three round
 *  trips) does not hold the answer back: it is kept after the answer is sent, and the page's next re-read shows it. */
async function keepLogo(supabase: Client, ticker: string, profile: Promise<LogoProfile | null>): Promise<LogoProfile | null> {
  const store = async (p: LogoProfile) => {
    // a refused write is not an error of the Add: the row still shows the logo Yahoo's own answer ties to the company
    await supabase.schema("portfolio").rpc("set_logo_profile", {
      p_symbol: ticker,
      p_website: p.website ?? null,
      p_fund_family: p.fundFamily ?? null,
    });
  };
  const late = Symbol("late");
  let timer: ReturnType<typeof setTimeout> | undefined;
  const p = await Promise.race([profile, new Promise<typeof late>((r) => { timer = setTimeout(() => r(late), LOGO_WAIT_MS); })]);
  clearTimeout(timer);
  if (p === late) {
    after(async () => {
      const q = await profile;
      if (q) await store(q);
    });
    return null;
  }
  if (!p) return null;
  await store(p);
  return p;
}

/** The longest the Add answer waits for the logo profile once the ticker is registered (a warm session answers in
 *  0.15–0.35 s, beside the chart call; 2026-12-12). The pages with an Add box start the session when they load. */
const LOGO_WAIT_MS = 500;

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
  const { kind, logo } = await registered(supabase, n.ticker);
  if (kind === "error") return { ok: false, message: SORRY };
  if (kind === "economic") return { ok: false, message: `${n.ticker} is the name of an economic series here, not a ticker.` };
  if (kind === "index") return { ok: false, message: INDEX_NOT_HELD(n.ticker) };
  if (kind === "price") {
    if (!logo) await keepLogo(supabase, n.ticker, fetchLogoProfile(n.ticker));
    return { ok: true, ticker: n.ticker };
  }
  const profile = fetchLogoProfile(n.ticker); // beside the check
  const { check } = await checkTickerWithCloses(n.ticker);
  if (!check.ok) return check;
  if (check.type === "INDEX") return { ok: false, message: INDEX_NOT_HELD(check.ticker) };
  const tracked = await supabase.schema("portfolio").rpc("track_symbol", trackArgs(check));
  if (tracked.error) return { ok: false, message: denied(tracked.error.code) ? NOT_OWNER : SORRY };
  await keepLogo(supabase, check.ticker, profile);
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
  const { kind, logo: storedLogo } = await registered(supabase, n.ticker);
  if (kind === "error") return { ok: false, message: SORRY };
  if (kind === "economic") return { ok: false, message: `${n.ticker} is the name of an economic series here, not a ticker.` };
  const already = { ok: false as const, message: `${n.ticker} is already in this list.` };
  // the profile is read beside the chart call (an index has none); a row that already has one keeps it
  const profile = storedLogo ? Promise.resolve(null) : fetchLogoProfile(n.ticker);
  if (kind === "price" || kind === "index") {
    const [added, logo] = await Promise.all([
      supabase.schema("portfolio").from("watchlist").insert({ symbol: n.ticker, ...(list ? { watchlist_id: list } : {}) }),
      storedLogo ? Promise.resolve(storedLogo) : keepLogo(supabase, n.ticker, profile),
    ]);
    if (added.error) {
      if (added.error.code === "23505") return already;
      return { ok: false, message: denied(added.error.code) ? NOT_OWNER : SORRY };
    }
    changed();
    ensurePricesLater(supabase, n.ticker);
    const { check, closes, range52w } = await yahoo;
    const preview = check.ok ? await previewOf(supabase, check, closes, range52w) : null;
    return { ok: true, ticker: n.ticker, message: `Added ${n.ticker}.`, preview, logo };
  }
  const { check, closes, range52w } = await yahoo;
  if (!check.ok) {
    if (!check.message.startsWith("Unknown ticker")) return check;
    const suggestions = await nearMatches(n.ticker);
    return suggestions.length
      ? { ok: false, message: `No listing is called ${n.ticker} exactly — pick one of these.`, suggestions }
      : check;
  }
  // registered first (the row the profile is kept on), then the profile; the preview's rate beside both
  const [[watched, logo], preview] = await Promise.all([
    supabase.schema("portfolio").rpc("watch_symbol", { p_list: list, ...trackArgs(check) }).then(async (w) =>
      [w, w.error ? null : await keepLogo(supabase, check.ticker, profile)] as const),
    previewOf(supabase, check, closes, range52w),
  ]);
  if (watched.error) return { ok: false, message: denied(watched.error.code) ? NOT_OWNER : SORRY };
  if (watched.data === false) return already;
  changed();
  ensurePricesLater(supabase, check.ticker);
  return {
    ok: true,
    ticker: check.ticker,
    message: `Added ${check.ticker} — the price is Yahoo's latest; the 10-year history is downloading.`,
    preview,
    logo,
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
    name: everydayName(check.name, check.type), currency: check.currency, isIndex, points, low52w: range52w.low, high52w: range52w.high,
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
  changed();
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
  changed();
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
  changed();
  refresh();
  return { ok: true, message: "Renamed." };
}

/** Deletes a list and only its rows (General is refused by the database). */
export async function deleteWatchlist(form: FormData): Promise<void> {
  const supabase = await createClient();
  await supabase.schema("portfolio").from("watchlists").delete().eq("id", String(form.get("id") ?? ""));
  changed();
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
  changed();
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
  changed();
  refresh();
  return { ok: true, message: "Renamed." };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * No page calls this since 2026-12-25 (SPEC-0023 §10 A9: the tick is gone, the column stays); kept with its tests.
 * "Show on Today" (owner, 2026-12-20 — PLAN-0003 T24): flags the portfolio `id` as the one whose day change the
 * Today page shows (`on` = "1"), or clears the flag. The database's own function moves the flag in one step, so the
 * account never has two flagged, and refuses a portfolio that is not the caller's (migration
 * 20261222000200_today_portfolio_flag.sql).
 */
export async function setTodayPortfolio(_prev: ActionState, form: FormData): Promise<ActionState> {
  const id = String(form.get("id") ?? "");
  const on = form.get("on") === "1";
  if (on && !UUID.test(id)) return { ok: false, message: SORRY };
  const supabase = await createClient();
  const done = await supabase.schema("portfolio").rpc("set_today_portfolio", { p_portfolio: on ? id : null });
  if (done.error) return { ok: false, message: SORRY };
  changed();
  refresh();
  return { ok: true, message: on ? "Today now shows this portfolio." : "Today shows no portfolio now." };
}

export async function deletePortfolio(form: FormData): Promise<void> {
  const supabase = await createClient();
  await supabase.schema("portfolio").from("portfolios").delete().eq("id", String(form.get("id") ?? ""));
  changed();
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
  changed();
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
  // a check of ours in the database answers in its own words (PLAN-0003 T1); anything else is the generic line
  if (done.error) return { ok: false, message: checkMessage(done.error) };
  changed();
  refresh();
  return { ok: true, message: "Saved." };
}

/** A delete the database's holding check refuses (a recorded sale would exceed what is left) answers with the check's
 *  own sentence, as an edit does (SPEC-0015 AC-1505). */
export async function deleteLot(_prev: ActionState, form: FormData): Promise<ActionState> {
  const supabase = await createClient();
  const done = await supabase.schema("portfolio").from("lots").delete().eq("id", String(form.get("id") ?? ""));
  if (done.error) return { ok: false, message: checkMessage(done.error) };
  changed();
  refresh();
  return { ok: true, message: "Deleted." };
}

// ---------------------------------------------------------------- Sales (SPEC-0015 REQ-1509, REQ-1510; PLAN-0003 T22)
// The database decides whether a sale fits the holding on its date (REQ-1501, a check at the end of the transaction);
// its refusal — "You hold 6 on that date" — reaches the form in its own words through checkMessage (PLAN-0003 T1).

/** REQ-1509: a sale in another currency needs the official rate in force on its own date; without one it has no
 *  US-dollar value and is refused with a plain line. null: fine. */
async function noUsdValue(supabase: Client, sale: SaleInput): Promise<string | null> {
  const known = await supabase.schema("core").from("series").select("currency").eq("id", sale.symbol).maybeSingle();
  if (known.error) return SORRY;
  if (!known.data) return "Choose the holding to sell.";
  const currency = String((known.data as { currency: string | null }).currency ?? "USD");
  if (currency === "USD") return null;
  try {
    const rates = await loadUsdRates(supabase, [{ currency }], sale.saleDate);
    if (saleProceedsUsd(sale, () => currency, rates) !== null) return null;
  } catch {
    return SORRY;
  }
  return `No official ${currency} exchange rate is stored for ${sale.saleDate}, so this sale has no US-dollar value — choose a later date.`;
}

const saleOf = (form: FormData) =>
  checkSale(String(form.get("symbol") ?? ""), String(form.get("quantity") ?? ""), String(form.get("salePrice") ?? ""), String(form.get("saleDate") ?? ""), today());

export async function addSale(_prev: ActionState, form: FormData): Promise<ActionState> {
  const sale = saleOf(form);
  if (!sale.ok) return { ok: false, message: sale.message };
  const supabase = await createClient();
  const refused = await noUsdValue(supabase, sale.value);
  if (refused) return { ok: false, message: refused };
  const added = await supabase.schema("portfolio").from("sales").insert({
    portfolio_id: String(form.get("portfolioId") ?? ""),
    symbol: sale.value.symbol,
    quantity: sale.value.quantity,
    sale_price: sale.value.salePrice,
    sale_date: sale.value.saleDate,
  });
  if (added.error) return { ok: false, message: checkMessage(added.error) };
  changed();
  refresh();
  return { ok: true, message: `Sale of ${sale.value.symbol} saved.` };
}

/** Quantity, price and date of a recorded sale; its ticker stays (a sale of another ticker is a new sale). */
export async function updateSale(_prev: ActionState, form: FormData): Promise<ActionState> {
  const sale = saleOf(form);
  if (!sale.ok) return { ok: false, message: sale.message };
  const supabase = await createClient();
  const refused = await noUsdValue(supabase, sale.value);
  if (refused) return { ok: false, message: refused };
  const done = await supabase
    .schema("portfolio")
    .from("sales")
    .update({ quantity: sale.value.quantity, sale_price: sale.value.salePrice, sale_date: sale.value.saleDate })
    .eq("id", String(form.get("id") ?? ""))
    .eq("symbol", sale.value.symbol);
  if (done.error) return { ok: false, message: checkMessage(done.error) };
  changed();
  refresh();
  return { ok: true, message: "Saved." };
}

export async function deleteSale(_prev: ActionState, form: FormData): Promise<ActionState> {
  const supabase = await createClient();
  const done = await supabase.schema("portfolio").from("sales").delete().eq("id", String(form.get("id") ?? ""));
  if (done.error) return { ok: false, message: checkMessage(done.error) };
  changed();
  refresh();
  return { ok: true, message: "Deleted." };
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
  changed();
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
  changed();
  refresh();
  const total = [...checked.value.values()].reduce((a, v) => a + v, 0);
  return { ok: true, message: Math.abs(total - 100) > 0.005 ? `Saved — the targets add up to ${total.toFixed(2)}%, not 100%.` : "Saved." };
}

/** A portfolio's IPS limits (D-065, SPEC-0014 REQ-1408): max volatility, max drawdown and a range per asset class. A
 *  class without a range is removed; the whole set is written at once. */
export async function saveIps(_prev: ActionState, form: FormData): Promise<ActionState> {
  const portfolioId = String(form.get("portfolioId") ?? "");
  const checked = checkIpsForm((n) => String(form.get(n) ?? ""), (k) => classInfo(k).label);
  if (!checked.ok) return { ok: false, message: checked.message };
  const { maxVolatility, maxDrawdown, ranges } = checked.value;
  const supabase = await createClient();
  const pct = (v: number | null) => (v === null ? null : Math.round(v * 1e6) / 1e4);
  const head = await supabase
    .schema("portfolio")
    .from("ips")
    .upsert({ portfolio_id: portfolioId, max_volatility_pct: pct(maxVolatility), max_drawdown_pct: pct(maxDrawdown), updated_at: new Date().toISOString() }, { onConflict: "portfolio_id" });
  if (head.error) return { ok: false, message: denied(head.error.code) ? "Only the site's owner can save limits." : SORRY };
  changed(); // the limits are written: whatever follows, the kept copy is stale
  const cleared = await supabase.schema("portfolio").from("ips_ranges").delete().eq("portfolio_id", portfolioId);
  if (cleared.error) return { ok: false, message: SORRY };
  if (ranges.size) {
    const rows = [...ranges.entries()].map(([asset_class, r]) => ({ portfolio_id: portfolioId, asset_class, min_pct: r.min, max_pct: r.max }));
    const saved = await supabase.schema("portfolio").from("ips_ranges").insert(rows);
    if (saved.error) return { ok: false, message: SORRY };
  }
  changed();
  refresh();
  return { ok: true, message: "Saved." };
}
