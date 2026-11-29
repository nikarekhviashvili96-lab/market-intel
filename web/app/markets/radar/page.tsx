// Regulatory Radar, /markets/radar (SPEC-0004 REQ-407): regulators' latest publications from their own RSS/Atom
// feeds, newest first, filtered by regulator (?r=ecb). Read per request as the logged-in user through row-level
// security; the daily job stores the items. The National Bank of Georgia publishes no feed, so it is not listed.
import Link from "next/link";
import { Suspense } from "react";
import FeedList from "@/app/components/FeedList";
import { NoAccess, NoData, PageHeader, SourcesFooter } from "@/app/components/Page";
import { loadFeed, RADAR_SOURCES } from "@/lib/load-feed";
import { createClient } from "@/lib/supabase/server";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function Radar({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <RadarPage searchParams={searchParams} />
    </Suspense>
  );
}

async function RadarPage({ searchParams }: { searchParams: SearchParams }) {
  const asked = (await searchParams).r;
  const chosen = RADAR_SOURCES.find(([id]) => id === asked)?.[0] ?? null; // anything else: all regulators
  const supabase = await createClient();
  const now = new Date();
  const ids = chosen ? [chosen] : RADAR_SOURCES.map(([id]) => id);
  const loaded = await loadFeed(supabase, "radar", ids, 60);
  if (loaded.kind === "no-role") return <NoAccess />;
  const failed = [...loaded.sources.values()].filter((s) => s.lastRun?.result === "failed").map((s) => s.name);
  const names = [...loaded.sources.values()].map((s) => s.name).sort();

  const pill = (href: string, label: string, current: boolean) => (
    <li key={href}>
      <Link
        href={href}
        aria-current={current ? "page" : undefined}
        className="inline-flex min-h-11 items-center rounded-full border bg-card px-3.5 text-sm text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground sm:min-h-9"
      >
        {label}
      </Link>
    </li>
  );

  return (
    <main className="flex flex-col gap-6">
      <PageHeader
        title="Radar"
        description="What regulators and central banks published lately: press releases, speeches and publications, newest first."
      />
      <nav aria-label="Regulator">
        <ul className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
          {pill("/markets/radar", "All", chosen === null)}
          {RADAR_SOURCES.map(([id, label]) => pill(`/markets/radar?r=${id}`, label, chosen === id))}
        </ul>
      </nav>
      {failed.length ? (
        <p className="-mt-2 text-xs text-muted-foreground">
          The last update failed for {failed.join(", ")}; showing what was stored before.
        </p>
      ) : null}
      {loaded.items.length ? (
        <FeedList items={loaded.items} now={now} label="Regulator publications" />
      ) : (
        <NoData>No publications have been loaded yet.</NoData>
      )}
      <SourcesFooter
        credits={[
          `Sources: the feeds of ${names.length ? names.join(", ") : "each regulator"}; each item links to the regulator's own page`,
          "The National Bank of Georgia publishes no RSS or Atom feed, so it is not on the Radar",
        ]}
        fred={false}
      />
    </main>
  );
}
