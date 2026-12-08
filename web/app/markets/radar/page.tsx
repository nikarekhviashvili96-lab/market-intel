// Regulatory Radar, /markets/radar (SPEC-0004 REQ-407): regulators' latest publications from their own RSS/Atom
// feeds. Read per request as the logged-in user through row-level security; the daily job stores the items. The
// National Bank of Georgia publishes no feed, so it is not listed. Themes and sorting (owner, 2026-12-08): each item
// gets a theme from keyword rules (lib/radar-theme.ts), shown as its badge; chips filter by regulator (?r=ecb) and by
// theme (?t=Capital); the list is newest first, or grouped by regulator (?sort=regulator). The regulator's logo is on
// every item.
import { Suspense } from "react";
import FeedCards, { Chips } from "@/app/components/FeedCards";
import { NoAccess, NoData, PageHeader, SourcesFooter } from "@/app/components/Page";
import { loadFeed, RADAR_SOURCES } from "@/lib/load-feed";
import { THEME_NAMES, themeOf } from "@/lib/radar-theme";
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
  const params = await searchParams;
  const chosen = RADAR_SOURCES.find(([id]) => id === params.r)?.[0] ?? null; // anything else: all regulators
  const theme = THEME_NAMES.find((t) => t === params.t) ?? null;
  const byRegulator = params.sort === "regulator";
  const supabase = await createClient();
  const now = new Date();
  const ids = chosen ? [chosen] : RADAR_SOURCES.map(([id]) => id);
  const loaded = await loadFeed(supabase, "radar", ids, 80);
  if (loaded.kind === "no-role") return <NoAccess />;
  const failed = [...loaded.sources.values()].filter((s) => s.lastRun?.result === "failed").map((s) => s.name);
  const names = [...loaded.sources.values()].map((s) => s.name).sort();
  const short = new Map<string, string>(RADAR_SOURCES);
  const order = new Map<string, number>(RADAR_SOURCES.map(([id], i) => [id, i]));

  const all = loaded.items.map((it) => ({ ...it, publisher: short.get(it.source_id) ?? it.publisher, label: themeOf(it.title) }));
  const counts = new Map<string, number>();
  for (const it of all) counts.set(it.label, (counts.get(it.label) ?? 0) + 1);
  const shown = (theme ? all.filter((it) => it.label === theme) : all).sort((a, b) =>
    byRegulator
      ? (order.get(a.source_id) ?? 99) - (order.get(b.source_id) ?? 99) || b.published_at.localeCompare(a.published_at)
      : b.published_at.localeCompare(a.published_at),
  );

  const href = (change: { r?: string | null; t?: string | null; sort?: string | null }) => {
    const q = new URLSearchParams();
    const r = change.r === undefined ? chosen : change.r;
    const t = change.t === undefined ? theme : change.t;
    const sort = change.sort === undefined ? (byRegulator ? "regulator" : null) : change.sort;
    if (r) q.set("r", r);
    if (t) q.set("t", t);
    if (sort) q.set("sort", sort);
    const qs = q.toString();
    return qs ? `/markets/radar?${qs}` : "/markets/radar";
  };

  return (
    <main className="flex flex-col gap-5">
      <PageHeader
        title="Radar"
        description="What regulators and central banks published lately: press releases, speeches and publications."
      />
      <div className="flex flex-col gap-3">
        <Chips
          label="Regulator"
          chips={[
            { href: href({ r: null }), text: "All regulators", current: chosen === null },
            ...RADAR_SOURCES.map(([id, label]) => ({ href: href({ r: id }), text: label, current: chosen === id })),
          ]}
        />
        <Chips
          label="Theme"
          chips={[
            { href: href({ t: null }), text: "All themes", count: all.length, current: theme === null },
            ...THEME_NAMES.filter((t) => counts.has(t)).map((t) => ({ href: href({ t }), text: t, count: counts.get(t), current: theme === t })),
          ]}
        />
        <Chips
          label="Sort"
          chips={[
            { href: href({ sort: null }), text: "Newest first", current: !byRegulator },
            { href: href({ sort: "regulator" }), text: "By regulator", current: byRegulator },
          ]}
        />
      </div>
      {failed.length ? (
        <p className="text-xs text-muted-foreground">The last update failed for {failed.join(", ")}; showing what was stored before.</p>
      ) : null}
      {shown.length ? (
        <FeedCards items={shown} now={now} label="Regulator publications" pictures={false} />
      ) : (
        <NoData>{all.length ? "Nothing under this theme right now." : "No publications have been loaded yet."}</NoData>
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
