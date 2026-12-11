"use client";

// The Watchlist's ticker box and table (SPEC-0005 REQ-502, REQ-504; SPEC-0006; SPEC-0010 REQ-1014: prices in the
// ticker's own currency with its symbol or code, a USD column at the official rate, market cap local and USD). Adding is optimistic (owner,
// 2026-12-08): the row appears the moment Add is pressed; if the server refuses, the row goes and the reason shows. A
// new ticker's first price, 1D change and 5-day line come from the one Yahoo call that checked it — shown, never
// stored — until the daily job's stored history arrives.
import { useOptimistic, useRef, useState, useTransition } from "react";
import { TickerLogo } from "@/app/components/Logo";
import Sparkline from "@/app/components/Sparkline";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";
import { compactLocal, localMoney, signedLocalMoney } from "@/lib/fx";
import { compactMoney, money, signOf, signedPct } from "@/lib/money-format";
import { dayMove } from "@/lib/portfolio-math";
import { normaliseTicker } from "@/lib/ticker";
import { addToWatchlist, removeFromWatchlist, type Preview } from "./actions";
import { buttonClass, inputClass } from "./ui";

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
};
type Shown = WatchRow & { pending?: boolean; preview?: boolean };

const VARIANT = { 1: "up", 0: "flat", [-1]: "down" } as const;

export default function WatchlistTable({ listId, rows }: { listId: string; rows: WatchRow[] }) {
  const [shown, addShown] = useOptimistic<Shown[], Shown>(rows, (cur, row) => [...cur, row]);
  const [previews, setPreviews] = useState<Record<string, Preview>>({});
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [, startTransition] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const n = normaliseTicker(input.current?.value ?? "");
    if (!n.ok) return setMessage({ ok: false, text: n.message });
    if (shown.some((r) => r.symbol === n.ticker)) return setMessage({ ok: false, text: `${n.ticker} is already in this list.` });
    if (input.current) input.current.value = "";
    setMessage(null);
    startTransition(async () => {
      addShown({ symbol: n.ticker, name: "", currency: "USD", usdRate: null, isIndex: false, marketCap: null, low52w: null, high52w: null, points: [], pending: true });
      const r = await addToWatchlist(listId, n.ticker);
      if (!r.ok) {
        setMessage({ ok: false, text: r.message });
        return;
      }
      const preview = r.preview;
      if (preview) setPreviews((p) => ({ ...p, [r.ticker]: preview }));
      setMessage({ ok: true, text: r.message });
    });
  }

  // a stored row without prices yet shows the preview Yahoo gave when it was added
  const view: Shown[] = shown.map((r) => {
    const p = previews[r.symbol];
    return r.points.length === 0 && p
      ? { ...r, name: r.name === r.symbol || !r.name ? p.name : r.name, currency: p.currency, isIndex: p.isIndex, points: p.points, preview: true }
      : r;
  });

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={submit} className="flex flex-col gap-2">
        <div className="flex gap-2">
          <label htmlFor="watch-ticker" className="sr-only">
            Ticker
          </label>
          <input
            ref={input}
            id="watch-ticker"
            name="ticker"
            placeholder="Add a ticker, e.g. MSFT, BGEO.L, ^FTSE"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={20}
            required
            aria-invalid={message?.ok === false || undefined}
            className={`${inputClass} uppercase placeholder:normal-case sm:max-w-xs`}
          />
          <button type="submit" className={buttonClass("primary")}>
            Add
          </button>
        </div>
        {message ? (
          <p role="status" className={message.ok ? "text-sm text-muted-foreground" : "text-sm text-[var(--down)]"}>
            {message.text}
          </p>
        ) : null}
      </form>

      {view.length ? (
        <div className="overflow-hidden rounded-xl border bg-card shadow-xs">
          <div className="relative overflow-x-auto">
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
                  <Row key={r.symbol} r={r} listId={listId} />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <p className="rounded-xl border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">
          No tickers in this list yet — add one above.
        </p>
      )}
    </div>
  );
}

function Row({ r, listId }: { r: Shown; listId: string }) {
  const move = dayMove(r.points);
  const latest = r.points[r.points.length - 1];
  const sign = signOf(move.change);
  // an index's level is shown in points; a price in its own currency
  const level = (v: number | null) => (r.isIndex ? (v === null ? "—" : v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })) : localMoney(v, r.currency));
  const usd = !r.isIndex && move.price !== null && r.usdRate !== null ? move.price * r.usdRate : null;
  return (
    <tr className="align-middle" data-pending={r.pending || undefined}>
      <th scope="row" className="max-w-64 px-4 py-3 text-left font-normal">
        <span className="flex items-center gap-3">
          <TickerLogo ticker={r.symbol} />
          <span className="min-w-0">
            <span className="block font-semibold">{r.symbol}</span>
            <span className="block truncate text-xs text-muted-foreground" title={r.name}>
              {r.pending ? "checking…" : r.name}
            </span>
          </span>
        </span>
      </th>
      {latest ? (
        <>
          <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">
            <span className="block font-medium" data-testid="local-price">{level(move.price)}</span>
            <span className="block text-xs text-muted-foreground" title={r.preview ? "Yahoo's latest close, not yet stored" : undefined}>
              {formatDate(latest.date)}
            </span>
          </td>
          <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">
            <span className="block">
              {r.isIndex
                ? move.change === null ? "—" : `${move.change > 0 ? "+" : move.change < 0 ? "−" : ""}${Math.abs(move.change).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                : signedLocalMoney(move.change, r.currency)}
            </span>
            <Badge variant={sign === null ? "flat" : VARIANT[sign]}>{signedPct(move.changePct)}</Badge>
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
                <span className="block text-xs text-muted-foreground">at {r.usdRate!.toPrecision(4)} $/{r.currency}</span>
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
        <span className="block">{compactLocal(r.marketCap, r.currency)}</span>
        {r.currency !== "USD" && r.marketCap !== null && r.usdRate !== null ? (
          <span className="block text-xs text-muted-foreground">{compactMoney(r.marketCap * r.usdRate)}</span>
        ) : null}
      </td>
      <td className="px-3 py-3">
        <Range low={r.low52w} high={r.high52w} price={move.price} format={level} />
      </td>
      <td className="px-3 py-3">
        <Sparkline points={r.points} />
      </td>
      <td className="px-2 py-3 text-right">
        {r.pending ? null : (
          <form action={removeFromWatchlist}>
            <input type="hidden" name="list" value={listId} />
            <input type="hidden" name="symbol" value={r.symbol} />
            <button type="submit" className={buttonClass("ghost", "px-2")} aria-label={`Remove ${r.symbol}`} title={`Remove ${r.symbol}`}>
              <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
                <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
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
      <span className="flex justify-between gap-2 text-muted-foreground">
        <span>{format(low)}</span>
        <span>{format(high)}</span>
      </span>
      <span className="relative h-1 rounded-full bg-muted" aria-hidden="true">
        {at === null ? null : (
          <span className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary" style={{ left: `${at * 100}%` }} />
        )}
      </span>
    </span>
  );
}
