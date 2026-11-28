// The chart page reads the database as the logged-in user (PLAN-0001 T7): every label from the registry, the data
// through row-level security, never an outside API (REQ-004).
import Link from "next/link";
import { Suspense } from "react";
import NotShared from "./components/NotShared";
import SeriesView from "./components/SeriesView";
import SignOutButton from "./components/SignOutButton";
import { loadSeries } from "@/lib/load-series";
import { pageState, staleBadge, toEntry } from "@/lib/series-data";
import { createClient } from "@/lib/supabase/server";

const SERIES_ID = "DGS10";

function AccountLinks() {
  return (
    <nav className="flex items-center gap-4 text-sm">
      <Link href="/account/password" className="inline-flex min-h-11 items-center underline">
        Change password
      </Link>
      <SignOutButton />
    </nav>
  );
}

// Everything on this page belongs to the logged-in user, so it is read per request and streamed in.
export default function Home() {
  return (
    <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
      <SeriesPage />
    </Suspense>
  );
}

async function SeriesPage() {
  const supabase = await createClient();
  const loaded = await loadSeries(supabase, SERIES_ID);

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
      <main className="flex flex-col gap-6">
        <NotShared entry={entry} stale={stale} />
        <AccountLinks />
      </main>
    );
  }

  if (state === "no-data") {
    return (
      <main className="flex flex-col gap-4">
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
