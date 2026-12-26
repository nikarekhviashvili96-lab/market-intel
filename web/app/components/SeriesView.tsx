"use client";

// One series: latest value and its period, the two changes, 1Y / 5Y / 10Y buttons (1Y first), the chart, and the
// registry's units, description and credit line with FRED's notice and terms (REQ-004). Every word comes from the
// registry entry.
import { SeriesChart } from "./lazy-charts";
import PillRow from "./PillRow";
import StaleBadge from "./StaleBadge";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { changesInBp, formatBp, minStepFor } from "@/lib/chart-math";
import { formatDate, formatPeriod, formatPp, formatValue } from "@/lib/format";
import { headlineOf } from "@/lib/headline";
import { pointsInRange, RANGES, type Point, type RangeKey } from "@/lib/observations";
import { priorLabel, signed, signOf } from "@/lib/change-text";
import { changes } from "@/lib/transforms";
import { useUrlChoice } from "@/lib/use-url-state";
import { FRED_API_NOTICE, FRED_TERMS_URL, TERMS_ACCEPTANCE, type SeriesEntry } from "@/lib/registry";

type Props = {
  entry: SeriesEntry;
  points: Point[];
  retrievedOn: string;
  stale?: string | null;
  /** An exchange rate's decimals, decided on the server (lib/economy/digits.ts). */
  digits?: number;
  /** Only for a series of forecasts: this calendar year. Its value is the headline — not the farthest year's — and
   *  nothing on the page compares one forecast with another as if they had been measured. */
  forecastYear?: number;
};

const VARIANT = { 1: "up", 0: "flat", [-1]: "down" } as const;

function ChangeItem({ testId, label, text }: { testId: string; label: string; text: string }) {
  const sign = signOf(text);
  return (
    <span data-testid={testId} className="flex items-center gap-1.5">
      <span className="text-muted-foreground">{label}</span>{" "}
      <Badge variant={sign === null ? "flat" : VARIANT[sign]} className="text-sm">
        {text}
      </Badge>
    </span>
  );
}

const yearOf = (p: Point) => p.date.slice(0, 4);

export default function SeriesView({ entry, points, retrievedOn, stale = null, digits, forecastYear }: Props) {
  // the range is in the address (?range=5Y; SPEC-0016 REQ-1621): Back and a copied link return to it
  const [range, setRange] = useUrlChoice<RangeKey>("range", RANGES, "1Y");
  const forecast = forecastYear !== undefined;
  const last = points[points.length - 1];
  const latest = forecast ? (points.find((p) => Number(yearOf(p)) >= forecastYear) ?? last) : last;
  const shown = forecast ? points : pointsInRange(points, range);
  const change = changesInBp(points); // from the whole history, whatever range the chart shows
  // lib/headline.ts: a rate changes in basis points, a one-decimal headline (Geostat CPI, unemployment) in
  // percentage points, an index or an exchange rate in its own unit. The first change is against the previous
  // observation, named by the series' frequency (a monthly CPI has no "1D", a policy rate "vs prior decision").
  const head = headlineOf(entry.id, entry.units, entry.unitSymbol, digits);
  const exact = changes(points); // in the value's own unit, unrounded (an exchange rate moves by 0.0006)
  const text = (bp: number | null, v: number | null) =>
    head.change === "bp" ? formatBp(bp)
    : head.change === "pp" ? formatPp(v)
    : v === null ? "n/a"
    : signed(v, entry.unitSymbol, head.digits);

  return (
    <article className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="font-serif text-3xl font-semibold tracking-tight sm:text-[44px] dark:text-accent">{entry.shortTitle}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">{entry.title}</p>
      </header>

      <Card className="gap-5">
        <CardContent className="flex flex-col gap-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex flex-col gap-2">
              <p className="flex flex-wrap items-baseline gap-x-3">
                <span data-testid="latest-value" className="font-serif text-4xl font-semibold tracking-tight tabular-nums">
                  {formatValue(latest.value, entry.unitSymbol, head.digits)}
                </span>
                <span data-testid="latest-date" className="text-sm text-muted-foreground">
                  {forecast ? `IMF forecast ${yearOf(latest)}` : formatPeriod(latest.date, entry.frequency)}
                </span>
              </p>
              {forecast ? null : (
                <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums">
                  <ChangeItem testId="change-1d" label={priorLabel(entry.frequency)} text={text(change.oneDay, exact.previous)} />
                  <ChangeItem testId="change-1y" label="1Y" text={text(change.oneYear, exact.oneYear)} />
                </p>
              )}
              <StaleBadge text={stale} />
            </div>

            {forecast ? null : (
              <PillRow as="div" role="group" label="Chart range" tone="muted" className="w-fit rounded-[11px] bg-muted p-1" listClassName="gap-1">
                {RANGES.map((key) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={range === key}
                    onClick={() => setRange(key)}
                    className="min-h-11 min-w-14 rounded-[8px] px-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-accent aria-pressed:text-accent-on sm:min-h-9"
                  >
                    {key}
                  </button>
                ))}
              </PillRow>
            )}
          </div>

          {forecast ? (
            <p className="text-sm text-muted-foreground">{`Every year on this chart, ${yearOf(points[0])} to ${yearOf(last)}, is an IMF forecast.`}</p>
          ) : null}

          <SeriesChart
            points={shown}
            unitSymbol={entry.unitSymbol}
            label={entry.shortTitle}
            minStep={minStepFor(entry.units, digits)}
            frequency={entry.frequency}
            digits={head.digits}
            forecast={forecast}
          />
        </CardContent>
      </Card>

      <section className="flex flex-col gap-2 text-sm">
        <p>
          Units: {entry.units} · {entry.frequency}
        </p>
        <p className="max-w-3xl text-muted-foreground">{entry.description}</p>
      </section>

      <footer className="flex flex-col gap-1.5 border-t pt-6 text-xs text-muted-foreground">
        <p>
          {entry.creditLine}. Retrieved {formatDate(retrievedOn)}.
        </p>
        {/* FRED's notice and terms only for data retrieved from FRED (an NBG or Geostat series names its own source) */}
        {entry.creditLine.includes("FRED") ? (
          <>
            <p>{FRED_API_NOTICE}</p>
            <p>
              {TERMS_ACCEPTANCE}{" "}
              <a
                href={FRED_TERMS_URL}
                className="inline-flex min-h-11 items-center text-primary underline underline-offset-2 sm:min-h-0"
                rel="noopener noreferrer"
              >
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
