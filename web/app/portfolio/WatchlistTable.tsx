"use client";

// The Watchlist's ticker box and table (SPEC-0005 REQ-502, REQ-504; SPEC-0006; SPEC-0010 REQ-1014: prices in the
// ticker's own currency with its symbol or code, a USD column at the official rate, market cap local and USD). Adding
// is instant (owner, 2026-12-08, 2026-12-11): the row appears the moment a listing is chosen — with its price and USD
// value at once when it came from the search list — and fills in with a year of daily closes, the 52-week range and
// the USD value when the server answers (one Yahoo call, shown, never stored). The stored 10-year history and a new
// currency's rates follow in the background; meanwhile the row says "loading history". If the server refuses, the row
// goes and the reason shows.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { TickerLogo } from "@/app/components/Logo";
import ScrollHint from "@/app/components/ScrollHint";
import Sparkline from "@/app/components/Sparkline";
import { Badge } from "@/components/ui/badge";
import { readableName } from "@/lib/companies/names";
import { badgeOf, tickerTone } from "@/lib/change-tone";
import { companyHref } from "@/lib/company/format";
import { formatDate } from "@/lib/format";
import { compactLocal, localMoney, signedLocalMoney } from "@/lib/fx";
import type { LogoProfile } from "@/lib/logos";
import { compactMoney, money, orDash, signOf, signedPct } from "@/lib/money-format";
import { dayMove } from "@/lib/portfolio-math";
import { normaliseTicker } from "@/lib/ticker";
import type { Suggestion } from "@/lib/ticker-search";
import PendingButton from "@/app/components/PendingButton";
import { addToWatchlist, removeFromWatchlist, type Preview } from "./actions";
import TickerSearch, { type Choice } from "./TickerSearch";
import { buttonClass } from "./ui";

export type WatchRow = {
  symbol: string;
  name: string;
  /** The ticker's currency (major units: "GBP"); prices, market cap and the 52-week range are in it. */
  currency: string;
  /** USD per one unit of it, the official rate in force today; 1 for USD; null while the rate is downloading. */
  usdRate: number | null;
  /** An index: its level is points, not money. */
  isIndex: boolean;
  marketCap: number | null;
  low52w: number | null;
  high52w: number | null;
  points: { date: string; value: number }[];
  /** The company's website and a fund's issuer, for its logo (lib/logos.ts). */
  logo?: LogoProfile;
};
type Shown = WatchRow & { pending?: boolean; preview?: boolean; rateNote?: string | null };

const todayIso = () => new Date().toISOString().slice(0, 10);

/** A row drawn before the server answers: from the chosen listing (price, currency, USD at a rate the page has). */
function firstLook(symbol: string, s: Suggestion | null, rates: Record<string, number>): Shown {
  const currency = s?.currency ?? "USD";
  return {
    symbol, name: s?.kind === "stock" ? readableName(s.name) : (s?.name ?? ""), currency, usdRate: s?.currency ? (rates[currency] ?? null) : null, isIndex: s?.kind === "index",
    marketCap: null, low52w: null, high52w: null, points: s?.price != null ? [{ date: todayIso(), value: s.price }] : [], pending: true,
  };
}

export default function WatchlistTable({ listId, rows, rates }: { listId: string; rows: WatchRow[]; rates: Record<string, number> }) {
  const router = useRouter();
  // rows added in this visit that the server's list does not hold yet (it is re-read after each add)
  const [added, setAdded] = useState<Shown[]>([]);
  const [previews, setPreviews] = useState<Record<string, Preview>>({});
  // the logo profile each Add answered with (Yahoo's, already kept on the registry row): the logo at once
  const [logos, setLogos] = useState<Record<string, LogoProfile>>({});
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [, startTransition] = useTransition();

  const listed = new Set(rows.map((r) => r.symbol));
  const shown: Shown[] = [...rows, ...added.filter((a) => !listed.has(a.symbol))];

  async function add({ symbol, suggestion }: Choice): Promise<Suggestion[] | null> {
    const n = normaliseTicker(symbol);
    if (!n.ok) {
      setMessage({ ok: false, text: n.message });
      return null;
    }
    if (shown.some((r) => r.symbol === n.ticker)) {
      setMessage({ ok: false, text: `${n.ticker} is already in this list.` });
      return null;
    }
    setMessage(null);
    setAdded((a) => [...a.filter((x) => x.symbol !== n.ticker), firstLook(n.ticker, suggestion, rates)]);
    let r: Awaited<ReturnType<typeof addToWatchlist>>;
    try {
      r = await addToWatchlist(listId, n.ticker);
    } catch {
      // the request itself failed (network, a new deploy): the row goes, the reason shows
      r = { ok: false, message: "That did not work — reload the page and try again." };
    }
    if (!r.ok) {
      setAdded((a) => a.filter((x) => x.symbol !== n.ticker));
      setMessage({ ok: false, text: r.message });
      return r.suggestions ?? null;
    }
    const preview = r.preview;
    if (preview) setPreviews((p) => ({ ...p, [r.ticker]: preview }));
    const logo = r.logo;
    if (logo) setLogos((l) => ({ ...l, [r.ticker]: logo }));
    setAdded((a) => a.map((x) => (x.symbol === r.ticker ? { ...x, pending: false } : x)));
    setMessage({ ok: true, text: r.message });
    startTransition(() => router.refresh());
    return null;
  }

  async function remove(form: FormData) {
    const symbol = String(form.get("symbol") ?? "");
    setAdded((a) => a.filter((x) => x.symbol !== symbol));
    await removeFromWatchlist(form);
  }

  // a row without stored prices yet shows the first look Yahoo gave when it was added
  const view: Shown[] = shown.map((row) => {
    const p = previews[row.symbol];
    // the row's own profile wins once the page re-read brings it; until then the one the Add answered with
    const r = row.logo?.website || row.logo?.fundFamily || !logos[row.symbol] ? row : { ...row, logo: logos[row.symbol] };
    if (r.points.length > 1 || !p) return r;
    return {
      ...r,
      name: r.name === r.symbol || !r.name ? p.name : r.name,
      currency: p.currency,
      isIndex: p.isIndex,
      points: p.points,
      low52w: r.low52w ?? p.low52w,
      high52w: r.high52w ?? p.high52w,
      usdRate: r.usdRate ?? p.usdRate,
      rateNote: r.usdRate === null || r.usdRate === undefined ? p.rateNote : null,
      pending: false,
      preview: true,
    };
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <TickerSearch onAdd={add} invalid={message?.ok === false} />
        {message ? (
          <p role="status" className={message.ok ? "text-sm text-muted-foreground" : "text-sm text-[var(--down-text)]"}>
            {message.text}
          </p>
        ) : null}
      </div>

      {view.length ? (
        <div className="overflow-hidden rounded-panel border bg-card">
          <ScrollHint className="relative">
            <table className="w-full min-w-[860px] text-sm" data-testid="watchlist">
              <thead className="border-b text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3 text-left font-medium">Ticker</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Price</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">1D</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">In USD</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Market cap</th>
                  <th scope="col" className="px-3 py-3 text-left font-medium">52W range</th>
                  <th scope="col" className="w-32 px-3 py-3 text-left font-medium">1Y</th>
                  <th scope="col" className="px-2 py-3"><span className="sr-only">Remove</span></th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {view.map((r) => (
                  <WatchRowView key={r.symbol} r={r} listId={listId} remove={remove} />
                ))}
              </tbody>
            </table>
          </ScrollHint>
        </div>
      ) : (
        <p className="rounded-panel bg-soft px-4 py-10 text-center text-sm text-ink-2">
          No tickers in this list yet — add one above.
        </p>
      )}
    </div>
  );
}

/** One row. An index (^FTSE) is a level, not a price one can own: its change is grey with its sign and its line has no
 *  coloured end (the owner's order of 2026-12-26; lib/change-tone.ts). Exported for its test. */
export function WatchRowView({ r, listId, remove }: { r: Shown; listId: string; remove: (form: FormData) => Promise<void> }) {
  const move = dayMove(r.points);
  const latest = r.points[r.points.length - 1];
  const sign = signOf(move.change);
  const tone = tickerTone(r.isIndex);
  // an index's level is shown in points; a price in its own currency
  const level = (v: number | null) => (r.isIndex ? (v === null ? "—" : v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })) : localMoney(v, r.currency));
  const usd = !r.isIndex && move.price !== null && r.usdRate !== null ? move.price * r.usdRate : null;
  return (
    <tr className="align-middle" data-pending={r.pending || undefined}>
      <th scope="row" className="max-w-64 px-4 py-3 text-left font-normal">
        <span className="flex items-center gap-3">
          <TickerLogo ticker={r.symbol} name={r.name} profile={r.logo} />
          <span className="min-w-0">
            <Link href={companyHref(r.symbol)} className="block font-semibold decoration-primary/60 underline-offset-2 hover:underline" data-testid="company-link">{r.symbol}</Link>
            <span className="block truncate text-xs text-muted-foreground" title={r.name}>
              {r.pending && !r.name ? "checking…" : r.name}
            </span>
          </span>
        </span>
      </th>
      {latest ? (
        <>
          <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">
            <span className="block font-medium" data-testid="local-price">{level(move.price)}</span>
            <span className="block text-xs text-muted-foreground" title={r.preview || r.pending ? "Yahoo's latest price, not yet stored" : undefined}>
              {formatDate(latest.date)}
            </span>
          </td>
          <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">
            <span className="block">
              {r.isIndex
                ? move.change === null ? "—" : `${move.change > 0 ? "+" : move.change < 0 ? "−" : ""}${Math.abs(move.change).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                : signedLocalMoney(move.change, r.currency)}
            </span>
            <Badge variant={badgeOf(tone, sign)} data-tone={tone}>{signedPct(move.changePct)}</Badge>
          </td>
          <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums" data-testid="usd-value">
            {r.isIndex ? (
              <span className="text-xs text-muted-foreground">index</span>
            ) : r.currency === "USD" ? (
              <span className="text-muted-foreground">{money(usd)}</span>
            ) : usd === null ? (
              <span className="text-xs text-muted-foreground">rate loading…</span>
            ) : (
              <>
                <span className="block">{money(usd)}</span>
                <span className="block text-xs text-muted-foreground" title={r.rateNote ?? undefined}>
                  at {r.usdRate!.toPrecision(4)} $/{r.currency}
                  {r.rateNote ? " · NBG today" : ""}
                </span>
              </>
            )}
          </td>
        </>
      ) : (
        <td colSpan={3} className="px-3 py-3 text-right text-xs text-muted-foreground" data-testid="loading-prices">
          {r.pending ? "…" : "loading prices…"}
        </td>
      )}
      <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums" data-testid="market-cap">
        <span className="block">{orDash(compactLocal(r.marketCap, r.currency))}</span>
        {r.currency !== "USD" && r.marketCap !== null && r.usdRate !== null ? (
          <span className="block text-xs text-muted-foreground">{compactMoney(r.marketCap * r.usdRate)}</span>
        ) : null}
      </td>
      <td className="px-3 py-3">
        <Range low={r.low52w} high={r.high52w} price={move.price} format={level} />
      </td>
      <td className="px-3 py-3">
        <Sparkline points={r.points} neutral={tone === "neutral"} />
        {r.preview || r.pending ? (
          <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground" data-testid="loading-history">
            <span className="size-1.5 animate-pulse rounded-full bg-muted-foreground/60" aria-hidden="true" />
            loading history
          </span>
        ) : null}
      </td>
      <td className="px-2 py-3 text-right">
        {r.pending ? null : (
          <form action={remove}>
            <input type="hidden" name="list" value={listId} />
            <input type="hidden" name="symbol" value={r.symbol} />
            <PendingButton compact pendingText={`Removing ${r.symbol}…`} className={buttonClass("ghost", "px-2")} aria-label={`Remove ${r.symbol}`} title={`Remove ${r.symbol}`}>
              <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
                <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </PendingButton>
          </form>
        )}
      </td>
    </tr>
  );
}

/** "349.20 — 559.15" with a marker where the latest close sits between them. */
function Range({ low, high, price, format }: { low: number | null; high: number | null; price: number | null; format: (v: number) => string }) {
  if (low === null || high === null || high < low) return <span className="text-xs text-muted-foreground">—</span>;
  const at = price === null || high === low ? null : Math.min(1, Math.max(0, (price - low) / (high - low)));
  return (
    <span className="flex min-w-36 flex-col gap-1 text-xs tabular-nums">
      <span className="flex justify-between gap-2 text-[11px] text-ink-3">
        <span>{format(low)}</span>
        <span>{format(high)}</span>
      </span>
      <span className="relative h-0.5 rounded-full bg-[var(--rule)]" aria-hidden="true" data-testid="range-track">
        {at === null ? null : (
          <span className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent ring-2 ring-[var(--card)]" data-testid="range-dot" style={{ left: `${at * 100}%` }} />
        )}
      </span>
    </span>
  );
}
