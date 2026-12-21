// SPEC-0009 REQ-903/904: "What the market thinks" — per asset, the news tone from the labels the scorer gave that asset
// ("—" under 3 headlines), speculators' positioning from the CFTC Commitments of Traders with its direction from the
// 3-year percentile (not the sign), and an overall arrow only when the two agree ("Mixed" otherwise). Every number is the engine's (ingest/digest_panel.py
// and ingest/digest_facts.py, stored with the digest); no model asserts a crowd mood here. Colour is never the only
// signal: arrows and written labels carry the same meaning.
import type { AssetView, Positioning, Sentiment } from "@/lib/load-digest";
import { formatDate, trueMinus } from "@/lib/format";
import { cn } from "@/lib/utils";

const TONE_CLASS: Record<Sentiment, string> = { Bullish: "text-up", Neutral: "text-muted-foreground", Bearish: "text-down-text" };

function Overall({ v, compact = false }: { v: AssetView; compact?: boolean }) {
  if (v.overall === "up" || v.overall === "down") {
    const up = v.overall === "up";
    return (
      <span className={cn("inline-flex items-center gap-1 font-medium", up ? "text-up" : "text-down-text")} data-testid="asset-overall">
        <span aria-hidden="true">{up ? "▲" : "▼"}</span>
        {compact ? <span className="sr-only">{up ? "Bullish" : "Bearish"}</span> : up ? "Bullish" : "Bearish"}
      </span>
    );
  }
  return (
    <span className="text-muted-foreground" data-testid="asset-overall">
      {v.overall === "mixed" ? "Mixed" : v.overall === "neutral" ? "Neutral" : "—"}
    </span>
  );
}

/** The Overview's one-line strip: each asset with its overall arrow, "Mixed" or "—". */
export function AssetStrip({ assets }: { assets: AssetView[] }) {
  if (!assets.length) return null;
  return (
    <section aria-label="What the market thinks" data-testid="asset-strip" className="flex flex-col gap-2 rounded-lg border bg-background/60 p-3 sm:p-4">
      <h3 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">What the market thinks</h3>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {assets.map((v) => (
          <li key={v.id} className="inline-flex items-baseline gap-1.5">
            <span>{v.name}</span>
            <Overall v={v} compact />
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        ▲ / ▼ only when the news tone and speculators&apos; futures positioning (where it sits in 3 years) agree.
      </p>
    </section>
  );
}

function PositionLine({ p }: { p: Positioning }) {
  const side = p.side === "flat" ? "flat" : `net ${p.side}`;
  // the engine stores its texts with a hyphen; the page shows the minus sign U+2212 (DESIGN.md section 3, Figures)
  const crowding = p.crowding_text ? trueMinus(p.crowding_text) : "";
  return (
    <>
      {crowding ? (
        <dd className="text-sm font-medium">
          <span className="sr-only">Positioning: </span>
          {crowding[0].toUpperCase() + crowding.slice(1)}
        </dd>
      ) : null}
      <dd className="text-sm">
        Speculators {side}
        {p.side === "flat" ? null : <span className="tabular-nums"> {trueMinus(p.net_text)}</span>}
      </dd>
      <dd className="text-xs text-muted-foreground tabular-nums">
        {trueMinus(p.percentile_text)} of 3 years · {p.change_text === "0" ? "unchanged" : trueMinus(p.change_text)} vs last week
      </dd>
      <dd className="text-xs text-muted-foreground">
        {p.group === "leveraged funds" ? "Leveraged funds" : "Non-commercial traders"}, {p.market} · as of {formatDate(p.report_date)}
      </dd>
    </>
  );
}

/** The digest page's cards: news tone, positioning, overall. */
export function AssetCards({ assets }: { assets: AssetView[] }) {
  if (!assets.length) return null;
  return (
    <section aria-label="What the market thinks" data-testid="asset-cards" className="flex flex-col gap-3">
      <h3 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">What the market thinks</h3>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {assets.map((v) => (
          <li key={v.id} data-testid="asset-card" className="flex min-w-0 flex-col gap-2 rounded-lg border bg-background/60 p-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-medium">{v.name}</span>
              <Overall v={v} />
            </div>
            <dl className="flex flex-col gap-0.5">
              <dt className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">News tone</dt>
              <dd className="text-sm">
                {v.news.label ? (
                  <span className={TONE_CLASS[v.news.label]}>{v.news.label}</span>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}{" "}
                <span className="text-xs text-muted-foreground tabular-nums">
                  {v.news.count} headline{v.news.count === 1 ? "" : "s"}
                  {v.news.label ? null : v.news.count ? " (under 3)" : null}
                </span>
              </dd>
              <dt className="mt-1 text-xs font-semibold tracking-wider text-muted-foreground uppercase">Positioning</dt>
              {v.positioning ? <PositionLine p={v.positioning} /> : <dd className="text-sm text-muted-foreground">—</dd>}
            </dl>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        News tone: today&apos;s AI-scored headlines, each labelled for this asset by the same scoring run. Positioning:
        CFTC Commitments of Traders (public data, weekly, positions as of Tuesday); crowded long above the 70th
        percentile of 3 years, crowded short below the 30th, otherwise neutral — the sign alone means little (leveraged
        funds are short Treasury futures by structure). An arrow shows only when the two agree; otherwise “Mixed”.
      </p>
    </section>
  );
}
