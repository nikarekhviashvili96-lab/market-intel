// One series' chart page (PLAN-0001 T7; SPEC-0002: any registry series at /series/<id>). It reads the database as
// the logged-in user: every label from the registry, the data through row-level security, never an outside API.
import { notFound } from "next/navigation";
import { Suspense } from "react";
import AppNav, { AccountLinks } from "@/app/components/AppNav";
import NotShared from "@/app/components/NotShared";
import SeriesView from "@/app/components/SeriesView";
import { loadSeries } from "@/lib/load-series";
import { pageState, staleBadge, toEntry } from "@/lib/series-data";
import { createClient } from "@/lib/supabase/server";

type Params = Promise<{ id: string }>;

// Everything on this page belongs to the logged-in user, so it is read per request and streamed in.
export default function SeriesRoute({ params }: { params: Params }) {
  return (
    <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
      <SeriesPage params={params} />
    </Suspense>
  );
}

async function SeriesPage({ params }: { params: Params }) {
  const { id } = await params;
  if (!/^[A-Z0-9]{1,40}$/.test(id)) notFound();
  const supabase = await createClient();
  const loaded = await loadSeries(supabase, id);
  if (loaded.kind === "not-found") notFound();
  const nav = <AppNav current={`/series/${id}`} />;

  if (loaded.kind === "no-role") {
    return (
      <main className="flex flex-col gap-4">
        {nav}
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
      <main className="flex flex-col gap-6">
        {nav}
        <NotShared entry={entry} stale={stale} />
        <AccountLinks />
      </main>
    );
  }

  if (state === "no-data") {
    return (
      <main className="flex flex-col gap-4">
        {nav}
        <h1 className="text-lg font-semibold">{entry.shortTitle}</h1>
        <p>No data has been loaded yet.</p>
        <AccountLinks />
      </main>
    );
  }

  const latest = loaded.points[loaded.points.length - 1];
  const stale = staleBadge({
    latestDate: latest.date,
    lastUpdate: loaded.lastUpdate,
    threshold: loaded.row.stale_after_business_days,
    now,
  });
  return (
    <main className="flex flex-col gap-6">
        {nav}
      <SeriesView
        entry={entry}
        points={loaded.points}
        retrievedOn={(loaded.lastUpdate ?? latest.date).slice(0, 10)}
        stale={stale}
      />
      <AccountLinks />
    </main>
  );
}
