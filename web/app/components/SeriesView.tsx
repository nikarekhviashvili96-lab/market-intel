"use client";

// One series: latest value and date, 1Y / 5Y / 10Y buttons (1Y first), the chart, and the registry's units,
// description and credit line with FRED's notice and terms (REQ-004). Every word comes from the registry entry.
import { useState } from "react";
import SeriesChart from "./SeriesChart";
import StaleBadge from "./StaleBadge";
import { changesInBp, formatBp, minStepFor } from "@/lib/chart-math";
import { digitsFor, formatDate, formatValue } from "@/lib/format";
import { pointsInRange, RANGES, type Point, type RangeKey } from "@/lib/observations";
import { changes } from "@/lib/transforms";
import { FRED_API_NOTICE, FRED_TERMS_URL, TERMS_ACCEPTANCE, type SeriesEntry } from "@/lib/registry";

type Props = { entry: SeriesEntry; points: Point[]; retrievedOn: string; stale?: string | null };

export default function SeriesView({ entry, points, retrievedOn, stale = null }: Props) {
  const [range, setRange] = useState<RangeKey>("1Y");
  const latest = points[points.length - 1];
  const shown = pointsInRange(points, range);
  const change = changesInBp(points); // from the whole history, whatever range the chart shows
  // a rate (%) changes in basis points; an index or a level in its own unit. The first change is against the previous
  // observation, named by the series' frequency (a monthly CPI has no "1D").
  const inBp = entry.unitSymbol === "%";
  const digits = digitsFor(entry.units); // an exchange rate: 4 places
  const exact = changes(points); // in the value's own unit, unrounded (an exchange rate moves by 0.0006)
  const level = (v: number | null) => (v === null ? "n/a" : `${v > 0 ? "+" : ""}${formatValue(v, entry.unitSymbol, digits)}`);
  const freq = entry.frequency.split(",")[0].trim().toLowerCase();
  const prior = freq === "daily" ? "1D" : freq === "monthly" ? "1M" : freq === "quarterly" ? "1Q" : "Prior";

  return (
    <article className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h1 className="text-lg font-semibold">{entry.shortTitle}</h1>
        <p className="text-sm text-muted">{entry.title}</p>
        <p className="mt-2 flex items-baseline gap-3">
          <span data-testid="latest-value" className="text-4xl font-semibold tabular-nums">
            {formatValue(latest.value, entry.unitSymbol, digits)}
          </span>
          <span data-testid="latest-date" className="text-sm text-muted">
            {formatDate(latest.date)}
          </span>
        </p>
        <p className="flex gap-4 text-sm tabular-nums">
          <span data-testid="change-1d">{prior} {inBp ? formatBp(change.oneDay) : level(exact.previous)}</span>
          <span data-testid="change-1y">1Y {inBp ? formatBp(change.oneYear) : level(exact.oneYear)}</span>
        </p>
        <StaleBadge text={stale} />
      </header>

      <div role="group" aria-label="Chart range" className="flex gap-2">
        {RANGES.map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={range === key}
            onClick={() => setRange(key)}
            className="min-h-11 min-w-11 rounded-md border border-line px-3 text-sm font-medium aria-pressed:bg-accent aria-pressed:text-on-accent aria-pressed:border-accent"
          >
            {key}
          </button>
        ))}
      </div>

      <SeriesChart points={shown} unitSymbol={entry.unitSymbol} label={entry.shortTitle} minStep={minStepFor(entry.units)} />

      <section className="flex flex-col gap-2 text-sm">
        <p>
          Units: {entry.units} · {entry.frequency}
        </p>
        <p className="text-muted">{entry.description}</p>
      </section>

      <footer className="flex flex-col gap-2 border-t border-line pt-4 text-xs text-muted">
        <p>
          {entry.creditLine}. Retrieved {formatDate(retrievedOn)}.
        </p>
        {/* FRED's notice and terms only for data retrieved from FRED (an NBG or Geostat series names its own source) */}
        {entry.creditLine.includes("FRED") ? (
          <>
            <p>{FRED_API_NOTICE}</p>
            <p>
              {TERMS_ACCEPTANCE}{" "}
              <a href={FRED_TERMS_URL} className="inline-flex min-h-11 items-center underline" rel="noopener noreferrer">
                FRED Terms of Use
              </a>
              .
            </p>
          </>
        ) : null}
      </footer>
    </article>
  );
}
