// One series' chart page (PLAN-0001 T7; SPEC-0002: any registry series at /series/<id>). It reads the database as
// the logged-in user: every label from the registry, the data through row-level security, never an outside API.
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AccountLinks } from "@/app/components/AppNav";
import NotShared from "@/app/components/NotShared";
import SeriesView from "@/app/components/SeriesView";
import { Bone, CardSkeleton } from "@/app/components/Skeleton";
import { cachedSeries as loadSeries } from "@/lib/cached";
import { isForecast, rateDigitsOf } from "@/lib/economy/digits";
import { policyRateOf, policyStaleBadge } from "@/lib/economy/policy-rate";
import { policyReadOf } from "@/lib/economy/policy-read";
import { isRetired } from "@/lib/retired-series";
import { pageState, staleBadge, toEntry } from "@/lib/series-data";
import { createClient } from "@/lib/supabase/server";

type Params = Promise<{ id: string }>;

/** The kinds of ticker one can own (lib/ticker.ts ACCEPTED_TYPES without the index). */
const OWNED_TYPES = new Set(["EQUITY", "ETF", "MUTUALFUND"]);

// Everything on this page belongs to the logged-in user, so it is read per request and streamed in.
export default function SeriesRoute({ params }: { params: Params }) {
  return (
    <Suspense fallback={<SeriesFrame title={null} />}>
      <Framed params={params} />
    </Suspense>
  );
}

/** The frame first (SPEC-0016 REQ-1606): the series' id as the title until its own name and chart arrive. */
function SeriesFrame({ title }: { title: string | null }) {
  return (
    <main className="flex flex-col gap-[var(--card-gap)]">
      {title ? <h1 className="type-page-title">{title}</h1> : <Bone className="h-9 w-48" />}
      <CardSkeleton label="chart" className="h-96" />
    </main>
  );
}

/** The id is in the address, known as soon as the request starts — before any read. */
async function Framed({ params }: { params: Params }) {
  const { id } = await params;
  return (
    <Suspense fallback={<SeriesFrame title={/^[A-Z0-9]{1,40}$/.test(id) ? id : null} />}>
      <SeriesPage params={params} />
    </Suspense>
  );
}

async function SeriesPage({ params }: { params: Params }) {
  const { id } = await params;
  if (!/^[A-Z0-9]{1,40}$/.test(id) || isRetired(id)) notFound();
  const supabase = await createClient();
  const loaded = await loadSeries(supabase, id);
  if (loaded.kind === "not-found") notFound();

  if (loaded.kind === "no-role") {
    return (
      <main className="flex flex-col gap-4">
        <p>Your account does not have access yet. Please ask the site owner.</p>
        <AccountLinks />
      </main>
    );
  }

  const entry = toEntry(loaded.row);
  const state = pageState({ role: loaded.role, shareable: loaded.shareable, pointCount: loaded.points.length });
  const now = new Date();

  if (state === "not-shared") {
    const stale = staleBadge({
      latestDate: null,
      lastUpdate: null,
      threshold: loaded.row.stale_after_business_days,
      now,
      lastRunFailed: loaded.lastRunFailed,
    });
    return (
      <main className="flex flex-col gap-8">
        <NotShared entry={entry} stale={stale} />
        <AccountLinks />
      </main>
    );
  }

  if (state === "no-data") {
    return (
      <main className="flex flex-col gap-4">
        <h1 className="type-page-title">{entry.shortTitle}</h1>
        <p>No data has been loaded yet.</p>
        <AccountLinks />
      </main>
    );
  }

  const latest = loaded.points[loaded.points.length - 1];
  // A policy rate read from a central bank's own page (SPEC-0018 REQ-1820; PLAN-0012 T5) is stored once per value, so
  // the age of its newest observation says nothing: its "stale" mark follows the last accepted read of that page, by
  // the one rule the country page's figure uses (lib/economy/policy-rate.ts). Asked for the owner alone — a viewer
  // never reaches this state for such a series (its source is not shareable: "not-shared" above).
  const policy = loaded.role === "owner" ? policyRateOf(id) : undefined;
  const read = policy ? await policyReadOf(supabase, policy.source) : null;
  const policyRead = read?.lastRead ?? null;
  const stale = policy
    ? policyStaleBadge(policyRead, now, read?.failed)
    : staleBadge({
        latestDate: latest.date,
        lastUpdate: loaded.lastUpdate,
        threshold: loaded.row.stale_after_business_days,
        now,
      });
  return (
    <main className="flex flex-col gap-[var(--card-gap)]">
      <SeriesView
        // green and red only for the price of a thing one can own: a stock or a fund, never an index or a figure
        owned={OWNED_TYPES.has(loaded.row.instrument_type ?? "")}
        entry={entry}
        points={loaded.points}
        retrievedOn={(policyRead ?? loaded.lastUpdate ?? latest.date).slice(0, 10)}
        stale={stale}
        digits={rateDigitsOf(entry.id)}
        forecastYear={isForecast(entry.id) ? now.getUTCFullYear() : undefined}
      />
      <AccountLinks />
    </main>
  );
}
