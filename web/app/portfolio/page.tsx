// Watchlist, /portfolio (SPEC-0005 REQ-504; SPEC-0006; SPEC-0010 REQ-1014): the chosen list (?list=<id>, else General)
// — price and 1D change in the ticker's own currency, its USD value at the official rate in force today, market cap
// (local and USD), 52-week range, 1-year sparkline — read per request as the owner through row-level security.
// Prices are the stored closes; market cap and the 52-week range are Yahoo's quote fields (never the adjusted history).
import { Suspense } from "react";
import { PageTitle } from "@/app/components/PageTitle";
import { SourcesLine } from "@/app/components/SectionCard";
import { PillsSkeleton, RowsSkeleton } from "@/app/components/Skeleton";
import { cachedUsdRates as loadUsdRates, cachedWatchlist as loadWatchlist } from "@/lib/cached";
import { latestRate } from "@/lib/multi-currency";
import { createClient } from "@/lib/supabase/server";
import AutoRefresh from "./AutoRefresh";
import { GateMessage } from "./ui";
import WatchlistBar from "./WatchlistBar";
import WatchlistTable, { type WatchRow } from "./WatchlistTable";

type Props = { searchParams: Promise<{ list?: string | string[] }> };

export default function Watchlist({ searchParams }: Props) {
  return (
    <main className="flex flex-col gap-[var(--card-gap)]">
      {/* the frame first (SPEC-0016 REQ-1606) */}
      <PageTitle title="Watchlist" />
      <Suspense
        fallback={
          <>
            <PillsSkeleton count={3} label="lists" />
            <RowsSkeleton rows={8} label="watchlist" />
          </>
        }
      >
        <WatchlistPage searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

// what the description under the title said: now a small sentence in the page's last line, and under the message a
// reader without access is shown (the order of 2026-12-26: nothing a page shows may be lost)
const NOTE = "Tickers you follow, on any market: the latest close and daily move in the ticker's own currency, its value in US dollars at the official rate, size and 52-week range.";

async function WatchlistPage({ searchParams }: Props) {
  const asked = (await searchParams).list;
  const supabase = await createClient();
  const now = new Date();
  const since = new Date(now.getTime() - 400 * 86_400_000).toISOString().slice(0, 10);
  const yearAgo = new Date(now.getTime() - 365 * 86_400_000).toISOString().slice(0, 10);
  const data = await loadWatchlist(supabase, since, typeof asked === "string" ? asked : null);
  if (data.kind !== "ok") return <GateMessage gate={data} framed note={NOTE} />;
  const today = now.toISOString().slice(0, 10);
  const rates = await loadUsdRates(supabase, data.rows, yearAgo);
  const rows: WatchRow[] = data.rows.map((r) => ({
    symbol: r.symbol,
    name: r.name,
    currency: r.currency,
    usdRate: latestRate(r.currency, rates, today),
    isIndex: r.type === "INDEX",
    marketCap: r.quote?.marketCap ?? null,
    low52w: r.quote?.low52w ?? null,
    high52w: r.quote?.high52w ?? null,
    points: r.points.filter((p) => p.date >= yearAgo),
    logo: r.logo,
  }));
  // the latest rate of each currency already loaded: a row chosen from the search shows its USD value at once
  const known = Object.fromEntries([...rates.keys()].flatMap((c) => { const v = latestRate(c, rates, today); return v === null ? [] : [[c, v]]; }));
  return (
    <>
      <AutoRefresh active={rows.some((r) => r.points.length === 0)} />
      {data.selected ? <WatchlistBar lists={data.lists} selected={data.selected} count={rows.length} /> : null}
      {/* keyed by the list, so switching lists starts with a clean table */}
      <WatchlistTable key={data.selected?.id ?? "none"} listId={data.selected?.id ?? ""} rows={rows} rates={{ USD: 1, ...known }} />
      <SourcesLine
        note={NOTE}
        credits={[
          "Source: Yahoo Finance (prices and quote fields, personal use)",
          "USD values: official rates of the National Bank of Georgia (ECB reference rates where NBG publishes none)",
          "Logos: the company's own, by its website or fund issuer, through Hunter (logos.hunter.io); else Financial Modeling Prep for US tickers",
        ]}
        fred={false}
      />
    </>
  );
}
