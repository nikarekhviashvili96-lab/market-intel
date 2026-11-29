// Watchlist, /portfolio (SPEC-0005 REQ-504): every ticker the owner follows — price, 1D change ($ and %), market cap,
// 52-week range, 1-year sparkline — read per request as the owner through row-level security. Prices are the stored
// closes; market cap and the 52-week range are Yahoo's quote fields (never the adjusted history).
import { Suspense } from "react";
import Sparkline from "@/app/components/Sparkline";
import { PageHeader, SourcesFooter } from "@/app/components/Page";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";
import { loadWatchlist, type Instrument } from "@/lib/load-portfolio";
import { compactMoney, money, signOf, signedMoney, signedPct } from "@/lib/money-format";
import { dayMove } from "@/lib/portfolio-math";
import { createClient } from "@/lib/supabase/server";
import { removeFromWatchlist } from "./actions";
import AddTickerForm from "./AddTickerForm";
import AutoRefresh from "./AutoRefresh";
import { GateMessage, buttonClass } from "./ui";

const VARIANT = { 1: "up", 0: "flat", [-1]: "down" } as const;

export default function Watchlist() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <WatchlistPage />
    </Suspense>
  );
}

async function WatchlistPage() {
  const supabase = await createClient();
  const now = new Date();
  const since = new Date(now.getTime() - 400 * 86_400_000).toISOString().slice(0, 10);
  const yearAgo = new Date(now.getTime() - 365 * 86_400_000).toISOString().slice(0, 10);
  const data = await loadWatchlist(supabase, since);
  if (data.kind !== "ok") return <GateMessage gate={data} />;
  const loading = data.rows.some((r) => r.points.length === 0);
  return (
    <main className="flex flex-col gap-6">
      <AutoRefresh active={loading} />
      <PageHeader title="Watchlist" description="Tickers you follow: the latest close, its daily move, size and 52-week range." />
      <AddTickerForm />
      {data.rows.length ? (
        <div className="overflow-hidden rounded-xl border bg-card shadow-xs">
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm" data-testid="watchlist">
              <thead className="border-b text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3 text-left font-medium">Ticker</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Price</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">1D</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Market cap</th>
                  <th scope="col" className="px-3 py-3 text-left font-medium">52W range</th>
                  <th scope="col" className="w-32 px-3 py-3 text-left font-medium">1Y</th>
                  <th scope="col" className="px-2 py-3"><span className="sr-only">Remove</span></th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.rows.map((r) => (
                  <Row key={r.symbol} r={r} yearAgo={yearAgo} />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <p className="rounded-xl border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">
          No tickers yet — add one above.
        </p>
      )}
      <SourcesFooter credits={["Source: Yahoo Finance (prices and quote fields, personal use)"]} fred={false} />
    </main>
  );
}

function Row({ r, yearAgo }: { r: Instrument; yearAgo: string }) {
  const move = dayMove(r.points);
  const latest = r.points[r.points.length - 1];
  const sign = signOf(move.change);
  return (
    <tr className="align-middle">
      <th scope="row" className="max-w-56 px-4 py-3 text-left font-normal">
        <span className="block font-semibold">{r.symbol}</span>
        <span className="block truncate text-xs text-muted-foreground" title={r.name}>{r.name}</span>
      </th>
      {latest ? (
        <>
          <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">
            <span className="block font-medium">{money(move.price)}</span>
            <span className="block text-xs text-muted-foreground">{formatDate(latest.date)}</span>
          </td>
          <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">
            <span className="block">{signedMoney(move.change)}</span>
            <Badge variant={sign === null ? "flat" : VARIANT[sign]}>{signedPct(move.changePct)}</Badge>
          </td>
        </>
      ) : (
        <td colSpan={2} className="px-3 py-3 text-right text-xs text-muted-foreground" data-testid="loading-prices">
          loading prices…
        </td>
      )}
      <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">{compactMoney(r.quote?.marketCap ?? null)}</td>
      <td className="px-3 py-3">
        <Range low={r.quote?.low52w ?? null} high={r.quote?.high52w ?? null} price={move.price} />
      </td>
      <td className="px-3 py-3">
        <Sparkline points={r.points.filter((p) => p.date >= yearAgo)} />
      </td>
      <td className="px-2 py-3 text-right">
        <form action={removeFromWatchlist}>
          <input type="hidden" name="symbol" value={r.symbol} />
          <button type="submit" className={buttonClass("ghost", "px-2")} aria-label={`Remove ${r.symbol}`} title={`Remove ${r.symbol}`}>
            <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </form>
      </td>
    </tr>
  );
}

/** "349.20 — 559.15" with a marker where the latest close sits between them. */
function Range({ low, high, price }: { low: number | null; high: number | null; price: number | null }) {
  if (low === null || high === null || high < low) return <span className="text-xs text-muted-foreground">—</span>;
  const at = price === null || high === low ? null : Math.min(1, Math.max(0, (price - low) / (high - low)));
  return (
    <span className="flex min-w-36 flex-col gap-1 text-xs tabular-nums">
      <span className="flex justify-between gap-2 text-muted-foreground">
        <span>{money(low)}</span>
        <span>{money(high)}</span>
      </span>
      <span className="relative h-1 rounded-full bg-muted" aria-hidden="true">
        {at === null ? null : (
          <span className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary" style={{ left: `${at * 100}%` }} />
        )}
      </span>
    </span>
  );
}
