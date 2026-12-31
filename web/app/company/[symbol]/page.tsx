// The company page, /company/<symbol> (SPEC-0011): one listing's price, chart, key statistics, profile, financials,
// analysts, the owner's position and news — a stock, a fund or an index, each with the sections that apply. Yahoo's
// figures are read server-side and kept 15 minutes (lib/company/fetch.ts); every number comes from Yahoo or from the
// site's own arithmetic on it, never from a model, and a missing one is "—". Owner only: its sources are not shareable
// (ADR-0101), the same as the Portfolio section.
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { TickerLogo } from "@/app/components/Logo";
import { CARD, CARD_GRID, CARD_ROWS } from "@/app/components/CardBlock";
import { NoAccessCard } from "@/app/components/SectionCard";
import { Bone, CardSkeleton, TilesSkeleton } from "@/app/components/Skeleton";
import SourcesLine from "@/app/components/SourcesLine";
import { Badge } from "@/components/ui/badge";
import { compactMoneyIn, compactNumber, DASH, asOfText, dateText, moneyIn, pctOf, ratio, signedPctOf, signOfChange, wholeNumber } from "@/lib/company/format";
import { loadCompanyPage, type NewsItem } from "@/lib/company/load";
import type { Position } from "@/lib/company/position";
import { signedLocalMoney } from "@/lib/fx";
import { timeAgo } from "@/lib/format";
import { money, quantity, signedMoney, weightPct } from "@/lib/money-format";
import { createClient } from "@/lib/supabase/server";
import { normaliseTicker } from "@/lib/ticker";
import { keepCase } from "@/lib/keep-case";
import { cn } from "@/lib/utils";
import AnalystTrend from "./AnalystTrend";
import BackLink from "@/app/components/BackLink";
import { FinancialBars, PriceChart } from "./lazy-charts";
import WatchButton from "./WatchButton";
import { readableName } from "@/lib/companies/names";
import { shownTitle } from "@/lib/shown-title";

type Params = Promise<{ symbol: string }>;

export default function CompanyRoute({ params }: { params: Params }) {
  return (
    <Suspense fallback={<CompanyFrame title={null} />}>
      <Framed params={params} />
    </Suspense>
  );
}

const VARIANT = { 1: "up", 0: "flat", [-1]: "down" } as const;
const STATE_TEXT = { open: "market open", "pre-market": "pre-market", "after-hours": "after hours", closed: "market closed" } as const;

function Section({ label, title, note, children, className }: { label: string; title: string; note?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    // a card of the owner's order of 2026-12-26: the title 16/600, what it shows in one small line under it
    <section aria-label={label} data-slot="card" className={cn(CARD, "flex flex-col gap-4", className)}>
      <header className="flex flex-col gap-1">
        <h2 className={cn("type-card-title", keepCase(title))}>{title}</h2>
        {note ? <p className="type-meta text-ink-3">{note}</p> : null}
      </header>
      {children}
    </section>
  );
}

function Facts({ rows, testId }: { rows: [string, React.ReactNode][]; testId?: string }) {
  return (
    <dl className="type-body grid grid-cols-1 divide-y divide-[var(--rule)] sm:grid-cols-2 sm:gap-x-8 sm:divide-y-0 lg:grid-cols-1 lg:divide-y" data-testid={testId}>
      {rows.map(([k, v]) => (
        <div key={k} className="flex items-baseline justify-between gap-4 py-2 sm:border-b sm:border-[var(--rule)] lg:border-b-0">
          <dt className="text-ink-2">{k}</dt>
          <dd className="text-right font-medium tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The frame first (SPEC-0016 REQ-1606): the ticker as the title until the company's name and figures arrive. */
function CompanyFrame({ title }: { title: string | null }) {
  return (
    <main className="flex flex-col gap-[var(--card-gap)]">
      <BackLink fallback="/portfolio" label="the Watchlist" />
      {title ? <h1 className="type-page-title">{title}</h1> : <Bone className="h-9 w-48" />}
      <CardSkeleton label="price chart" className="h-96" />
      <TilesSkeleton count={8} label="key statistics" />
    </main>
  );
}

/** The ticker is in the address, known as soon as the request starts — before any read. */
async function Framed({ params }: { params: Params }) {
  const n = normaliseTicker(decodeURIComponent((await params).symbol));
  return (
    <Suspense fallback={<CompanyFrame title={n.ok ? n.ticker : null} />}>
      <CompanyPage params={params} />
    </Suspense>
  );
}

async function CompanyPage({ params }: { params: Params }) {
  const raw = decodeURIComponent((await params).symbol);
  const n = normaliseTicker(raw);
  if (!n.ok) notFound();
  if (n.ticker !== raw) redirect(`/company/${encodeURIComponent(n.ticker)}`);
  const supabase = await createClient();
  const now = new Date();
  const data = await loadCompanyPage(supabase, n.ticker, now);
  if (data.kind === "no-role") return <main className="flex flex-col gap-[var(--card-gap)]"><NoAccessCard /></main>;
  if (data.kind === "not-owner") {
    return <p className="type-body text-ink-2">Company pages use the owner&apos;s personal-use data sources (Yahoo Finance, Finnhub) and are shown only to the owner.</p>;
  }
  if (data.kind === "not-found") {
    return (
      <main className="flex flex-col gap-3">
        <h1 className="type-page-title">{data.symbol}</h1>
        <p className="type-body text-ink-2">Yahoo Finance has nothing for {data.symbol} right now — it may not be a listing, or Yahoo did not answer. Try again in a minute.</p>
        <Link href="/portfolio" className="type-body inline-flex min-h-11 items-center text-primary underline underline-offset-2 sm:min-h-0">Back to the Watchlist</Link>
      </main>
    );
  }
  const { view: v, chart, usdRate } = data;
  const isIndex = v.kind === "index";
  // the everyday name in the head; the source's own stands in its description and when the name is pointed at (D-764)
  const name = v.kind === "stock" ? readableName(v.name) : v.name;
  const level = (x: number | null) => (isIndex ? (x === null ? DASH : x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })) : moneyIn(x, v.currency));
  const range = (lo: number | null, hi: number | null) => (lo === null || hi === null ? DASH : `${level(lo)} – ${level(hi)}`);
  const sign = signOfChange(v.changePct);
  const usdValue = !isIndex && v.currency !== "USD" && v.price !== null && usdRate !== null ? v.price * usdRate : null;
  const s = v.stats;
  const capUsd = s.marketCap !== null && usdRate !== null ? s.marketCap * usdRate : null;

  const statRows: [string, React.ReactNode][] = [
    ["Previous close", level(s.previousClose)],
    ["Open", level(s.open)],
    ["Day range", range(s.dayLow, s.dayHigh)],
    ["52-week range", range(s.low52w, s.high52w)],
    ["Volume / avg.", isIndex && !s.volume ? DASH : `${compactNumber(s.volume)} / ${compactNumber(s.avgVolume)}`],
  ];
  if (v.kind === "stock") {
    statRows.push([
      "Market cap",
      s.marketCap === null ? DASH : (
        <span>
          {compactMoneyIn(s.marketCap, v.currency)}
          {v.currency !== "USD" ? <span className="block text-xs font-normal text-muted-foreground">{capUsd === null ? "USD —" : compactMoneyIn(capUsd, "USD")}</span> : null}
        </span>
      ),
    ]);
    statRows.push(["Beta", ratio(s.beta)]);
  }
  if (v.kind === "fund") statRows.push(["Beta (3-year)", ratio(s.beta)]);
  if (v.kind === "stock") {
    statRows.push(
      ["P/E (TTM)", ratio(s.pe)],
      ["EPS (TTM)", moneyIn(s.eps, v.currency)],
      ["Forward dividend (yield)", s.dividendRate === null ? DASH : `${moneyIn(s.dividendRate, v.currency)} (${pctOf(s.dividendYield)})`],
      ["Ex-dividend date", dateText(s.exDividendDate)],
      ["Next earnings", s.nextEarnings ? `${dateText(s.nextEarnings)}${s.earningsEstimated ? " (est.)" : ""}` : DASH],
      [
        "1-year target",
        s.target ? (
          <span>
            {moneyIn(s.target.mean, v.currency)}
            <span className="block text-xs font-normal text-muted-foreground">
              {range(s.target.low, s.target.high)} · {s.target.analysts === null ? DASH : wholeNumber(s.target.analysts)} analysts
            </span>
          </span>
        ) : DASH,
      ],
    );
  }

  return (
    <main className="flex flex-col gap-[var(--card-gap)]" data-testid="company">
      <BackLink fallback="/portfolio" label="the Watchlist" />
      {/* the page's first card: who it is at the left, the price at the right */}
      <header className={cn(CARD, "flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between")} data-testid="company-header">
        <div className="flex min-w-0 items-start gap-4">
          <TickerLogo ticker={v.symbol} name={name} profile={data.logo} size={52} />
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className={cn("type-page-title min-w-0 break-words", keepCase(name))} title={v.name}>{name}</h1>
            <p className="type-body text-ink-2">
              <span className="font-semibold text-foreground">{v.symbol}</span>
              {v.exchange ? ` · ${v.exchange}` : ""}
              {isIndex ? " · index" : ` · ${v.currency}`}
              {v.quoteCurrency !== v.currency ? ` (Yahoo quotes it in ${v.quoteCurrency === "GBp" || v.quoteCurrency === "GBX" ? "pence" : v.quoteCurrency}; shown in ${v.currency})` : ""}
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {data.watchlists === null ? null : data.watchlists.length ? (
                <Badge variant="secondary" data-testid="in-watchlist" className="max-w-full whitespace-normal">In Watchlist: {data.watchlists.map((l) => l.name).join(", ")}</Badge>
              ) : (
                <WatchButton symbol={v.symbol} />
              )}
              {data.positions?.length ? (
                <Badge variant="secondary" data-testid="in-portfolio" className="max-w-full whitespace-normal">In portfolio: {data.positions.map((p) => p.portfolioName).join(", ")}</Badge>
              ) : null}
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-1 sm:items-end" data-testid="quote">
          <span className="type-figure tabular-nums">{level(v.price)}</span>
          <span className="type-body flex items-center gap-2 tabular-nums">
            <span>{v.change === null ? DASH : isIndex ? `${v.change > 0 ? "+" : v.change < 0 ? "−" : ""}${Math.abs(v.change).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : signedLocalMoney(v.change, v.currency)}</span>
            {/* green and red only for the price of a thing one can own (the owner's order of 2026-12-26): a stock or a
                fund. An index is neutral grey; its sign is in the figure either way. */}
            <Badge variant={sign === null || isIndex ? "flat" : VARIANT[sign]} data-tone={isIndex ? "neutral" : "owned"}>{signedPctOf(v.changePct)}</Badge>
          </span>
          <span className="type-meta text-ink-3" data-testid="as-of">
            {v.marketTime ? `As of ${asOfText(v.marketTime, v.timeZone)}` : "Time not given"}
            {v.marketState ? `, ${STATE_TEXT[v.marketState]}` : ""}
            {v.delayMinutes ? ` · delayed ${v.delayMinutes} min` : ""}
          </span>
          {!isIndex && v.currency !== "USD" ? (
            <span className="type-meta text-ink-3" data-testid="usd-value">
              {usdValue === null ? "USD value — (no official rate stored yet)" : `≈ ${money(usdValue)} at the official rate`}
            </span>
          ) : null}
        </div>
      </header>

      <div className={`${CARD_GRID} grid-cols-1 lg:grid-cols-3`}>
        <Section label="Chart" title="Price" className="lg:col-span-2" note={isIndex ? "Index points." : `In ${v.currency}${chart.series.daily.usd ? "; switch to US dollars at the official rate in force on each date" : ""}. Each tab shows that range's return.`}>
          <PriceChart chart={chart} timeZone={v.timeZone} isIndex={isIndex} />
        </Section>
        <Section label="Key statistics" title="Key statistics">
          <Facts rows={statRows} testId="key-stats" />
        </Section>
      </div>

      {v.fund ? (
        <Section label="Fund" title="Fund facts" note="As Yahoo gives them. Yahoo does not state the currency of the fund's assets.">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Facts
              testId="fund-facts"
              rows={[
                ["Issuer", v.fund.family ?? DASH],
                ["Type", v.fund.legalType ?? DASH],
                ["Expense ratio", pctOf(v.fund.expenseRatio)],
                ["Assets (AUM)", compactNumber(v.fund.totalAssets)],
                ["Yield", pctOf(v.fund.yield)],
                ["Inception", dateText(v.fund.inception)],
              ]}
            />
            <div className="flex flex-col gap-2">
              <h3 className="type-body font-semibold">Top holdings</h3>
              {v.fund.holdings.length ? (
                <ol className="type-body flex flex-col divide-y divide-[var(--rule)]" data-testid="holdings">
                  {v.fund.holdings.map((h) => (
                    <li key={`${h.symbol}-${h.name}`} className="flex items-baseline justify-between gap-3 py-1.5">
                      <span className="min-w-0 truncate">
                        {readableName(h.name)}
                        {h.symbol ? <span className="text-muted-foreground"> · {h.symbol}</span> : null}
                      </span>
                      <span className="tabular-nums">{pctOf(h.weight)}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="type-body text-ink-2">{DASH} Yahoo gives no holdings for this fund.</p>
              )}
            </div>
          </div>
        </Section>
      ) : null}

      {v.kind === "stock" ? (
        <Section
          label="Financials"
          title="Financials"
          note={
            v.financials
              ? `In ${v.financials.currency ?? "the reporting currency"} as reported (EPS in the currency Yahoo gives per quarter). Periods are named by their end date. Revenue and net income: Yahoo's income statements; operating income and free cash flow: Yahoo's fundamentals series; margin = operating income ÷ revenue of the same period. Yahoo gives no annual EPS.`
              : undefined
          }
        >
          {v.financials ? <FinancialBars financials={v.financials} /> : <p className="type-body text-ink-2">{DASH} Yahoo gives no financial statements for {v.symbol}.</p>}
        </Section>
      ) : null}

      {v.kind === "stock" || v.profile ? (
        <div className={`${CARD_GRID} grid-cols-1 lg:grid-cols-2`}>
          {v.kind === "stock" ? (
            <Section label="Analysts" title="Analysts" note="Number of analysts by rating, by month (Yahoo's recommendation trend).">
              {v.analysts.length ? <AnalystTrend months={v.analysts} asOf={now} /> : <p className="type-body text-ink-2">{DASH} No analyst ratings from Yahoo.</p>}
            </Section>
          ) : null}
          {v.profile ? (
            <Section label="Profile" title="Profile">
              <Facts
                testId="profile"
                rows={[
                  ["Sector", v.profile.sector ?? DASH],
                  ["Industry", v.profile.industry ?? DASH],
                  ["Country", v.profile.country ?? DASH],
                  ["Employees", wholeNumber(v.profile.employees)],
                  [
                    "Website",
                    v.profile.website ? (
                      <a href={v.profile.website} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2">
                        {v.profile.website.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "")}
                      </a>
                    ) : DASH,
                  ],
                ]}
              />
              {v.profile.description ? <p className="type-body text-ink-2">{v.profile.description}</p> : null}
            </Section>
          ) : null}
        </div>
      ) : null}

      {data.positions?.length ? <MyPosition positions={data.positions} /> : null}

      {!isIndex ? <News items={data.news} now={now} symbol={v.symbol} /> : null}

      <SourcesLine
        credits={[
          "Source: Yahoo Finance (quote, statistics, profile, statements, analysts, headlines; personal use), read at most every 15 minutes",
          ...(data.news.some((n) => n.source === "finnhub") ? ["Headlines: Finnhub (finnhub.io); each headline belongs to its publisher"] : []),
          "USD values: official rates of the National Bank of Georgia (ECB reference rates where NBG publishes none)",
        ]}
        fred={false}
      />
    </main>
  );
}

function MyPosition({ positions }: { positions: Position[] }) {
  return (
    <Section label="My position" title="My position" note="Your lots of this ticker, valued at the latest stored close — cost in USD at the rate in force on each buy date, value at today's. Only you see this.">
      <div className="flex flex-col gap-6" data-testid="position">
        {positions.map((p) => (
          <div key={p.portfolioId} className="flex flex-col gap-2">
            {positions.length > 1 ? <h3 className={cn("type-body font-semibold", keepCase(p.portfolioName))}>{p.portfolioName}</h3> : null}
            <dl className="type-body grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
              {(
                [
                  ["Quantity", quantity(p.quantity)],
                  ["Cost", `${moneyIn(p.costLocal, p.currency)}${p.currency !== "USD" ? ` · ${money(p.costUsd)}` : ""}`],
                  ["Value", `${moneyIn(p.valueLocal, p.currency)}${p.currency !== "USD" ? ` · ${money(p.valueUsd)}` : ""}`],
                  ["Weight in portfolio", weightPct(p.weight)],
                  ["Local return", signedPctOf(p.localReturn)],
                  ["FX return", p.currency === "USD" ? "—" : signedPctOf(p.fxReturn)],
                  ["USD return", signedPctOf(p.usdReturn)],
                  ["P&L (USD)", p.valueUsd !== null && p.costUsd !== null ? signedMoney(p.valueUsd - p.costUsd) : DASH],
                ] as [string, string][]
              ).map(([k, val]) => (
                <div key={k} className="flex flex-col">
                  <dt className="type-meta text-ink-2">{k}</dt>
                  <dd className="font-medium tabular-nums">{val}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
    </Section>
  );
}

/** The tone chip of a headline, the same as on the News lists and in the Digest (SentimentChip): the word is written
 *  out, so colour is never the only signal. Whether a news tone should be neutral is a point for the owner — the order
 *  of 2026-12-26 names prices, economy figures and exchange rates, not a tone. */
const TONE = { Bullish: "bg-up/10 text-up", Neutral: "bg-muted text-muted-foreground", Bearish: "bg-down/10 text-down-text" } as const;

function News({ items, now, symbol }: { items: NewsItem[]; now: Date; symbol: string }) {
  return (
    <Section label="News" title="News" note="Latest headlines whose title names this company or ticker; each belongs to its publisher. A tone label appears only where our daily news scorer judged the same headline.">
      {items.length ? (
        <ul className={CARD_ROWS} data-testid="news">
          {items.map((it) => (
            <li key={it.link} className="flex flex-col gap-1">
              <a href={it.link} target="_blank" rel="noopener noreferrer" className="type-body font-medium decoration-primary/60 underline-offset-2 hover:underline">
                {shownTitle(it.title, it.publisher ?? "")}
              </a>
              <span className="type-meta flex flex-wrap items-center gap-2 text-ink-3">
                {it.publisher ? <span>{it.publisher}</span> : null}
                <span>{timeAgo(it.publishedAt, now)}</span>
                {it.sentiment ? <span className={cn("rounded-ctl px-1.5 font-medium", TONE[it.sentiment])} data-testid="sentiment">{it.sentiment}</span> : null}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="type-body text-ink-2">{DASH} No headlines naming {symbol} were found.</p>
      )}
    </Section>
  );
}
