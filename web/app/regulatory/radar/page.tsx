// Regulatory Radar, /regulatory/radar (SPEC-0004 REQ-407; redesigned by SPEC-0013; moved by SPEC-0018 REQ-1817): what regulators, standard setters,
// resolution authorities and development banks published lately, from their own feeds (ingest/feeds.py). Read per
// request as the logged-in user through row-level security. Layout, top to bottom (owner, 2026-12-12):
//   1. Institutions — "All", then card buttons with logo, short name and count, multi-select, in five groups; the last
//      group folded under "More" (components/RadarFilters.tsx).
//   2. Themes — one row of tabs with icon, colour and count, multi-select (keyword rules, lib/radar-theme.ts).
//   3. A slim bar — Type, Date range, Sort, "Clear all" (components/RadarBar.tsx).
// Then the list, 10 a page, with a numbered pager; every filter and the page are in the address (lib/radar-query.ts),
// and the counts use every matching item.
import { Suspense } from "react";
import FeedCards from "@/app/components/FeedCards";
import { CARD } from "@/app/components/CardBlock";
import { NoData } from "@/app/components/Page";
import { PageTitle } from "@/app/components/PageTitle";
import { NoAccessCard, SourcesLine } from "@/app/components/SectionCard";
import { SignalMark } from "@/app/components/SignalMark";
import { PillsSkeleton, RowsSkeleton, TilesSkeleton } from "@/app/components/Skeleton";
import Pager from "@/app/components/Pager";
import RadarBar from "@/app/components/RadarBar";
import { InstitutionGrid, ThemeTabs } from "@/app/components/RadarFilters";
import Updated from "@/app/components/Updated";
import { cachedFeed as loadFeed } from "@/lib/cached";
import { latestSuccess } from "@/lib/load-feed";
import { INSTITUTIONS, RADAR_IDS, institution } from "@/lib/radar-institutions";
import { applyRadar, DEFAULT_RANGE, parseRadar, radarHref, toggle, TYPES } from "@/lib/radar-query";
import { THEME_NAMES } from "@/lib/radar-theme";
import { createClient } from "@/lib/supabase/server";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** The newest items read for the Radar: enough for "All dates" across sixteen sources, under the API's 1,000-row cap. */
const RADAR_LIMIT = 800;
/** What the description under the title said: a small sentence in the page's last line, and under "no access". */
const NOTE = "What regulators, standard setters, resolution authorities and development banks published lately.";

export default function Radar({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className="flex flex-col gap-[var(--card-gap)]">
      {/* the frame first (SPEC-0016 REQ-1606) */}
      <PageTitle title="Radar" mark={<SignalMark size={28} section="radar" label="Radar" className="shrink-0" />} />
      <Suspense
        fallback={
          <>
            <TilesSkeleton count={8} label="institutions" />
            <PillsSkeleton count={6} label="themes" />
            <RowsSkeleton rows={8} label="publications" />
          </>
        }
      >
        <RadarPage searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function RadarPage({ searchParams }: { searchParams: SearchParams }) {
  const { asked, ...state } = parseRadar(await searchParams);
  const supabase = await createClient();
  const now = new Date();
  const loaded = await loadFeed(supabase, "radar", RADAR_IDS, RADAR_LIMIT);
  if (loaded.kind === "no-role") return <NoAccessCard note={NOTE} />;
  const sources = [...loaded.sources.values()];
  const failed = sources.filter((s) => s.lastRun?.result === "failed").map((s) => institution(s.id)?.short ?? s.name);
  const items = loaded.items.map((it) => ({ ...it, publisher: institution(it.source_id)?.short ?? it.publisher }));
  const r = applyRadar(items, state, asked, now);
  const active = state.inst.length > 0 || state.themes.length > 0 || state.type !== null || state.range !== DEFAULT_RANGE || state.byInstitution;
  const instTotal = [...r.byInstitution.values()].reduce((a, b) => a + b, 0);
  const themeTotal = [...r.byTheme.values()].reduce((a, b) => a + b, 0);
  const missing = INSTITUTIONS.filter((i) => !i.live).map((i) => i.short);

  return (
    <>
      <div className="-mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <Updated at={latestSuccess(sources)} />
      </div>
      {/* the filters, each block a card: the institutions; then the themes with the slim bar and the count */}
      <div className={CARD}>
        <InstitutionGrid
          selected={state.inst}
          counts={r.byInstitution}
          total={instTotal}
          allHref={radarHref({ ...state, inst: [] })}
          hrefFor={(id) => radarHref({ ...state, inst: toggle(state.inst, id) })}
        />
      </div>
      <div className={`${CARD} flex flex-col gap-3`}>
        <ThemeTabs
          themes={THEME_NAMES}
          selected={state.themes}
          counts={r.byTheme}
          total={themeTotal}
          allHref={radarHref({ ...state, themes: [] })}
          hrefFor={(t) => radarHref({ ...state, themes: toggle(state.themes, t) })}
        />
        <RadarBar state={state} typeCounts={Object.fromEntries(TYPES.map((t) => [t, r.byType.get(t) ?? 0]))} active={active} />
        {failed.length ? (
          <p className="type-meta text-ink-2">The last update failed for {failed.join(", ")}; showing what was stored before.</p>
        ) : null}
        <p className="type-meta text-ink-2 tabular-nums" aria-live="polite" data-testid="radar-count">
          {r.matching.length} {r.matching.length === 1 ? "publication" : "publications"}
        </p>
      </div>
      {r.shown.length ? (
        <>
          <FeedCards
            items={r.shown.map((it) => ({ ...it, label: it.theme, theme: it.theme }))}
            now={now}
            label="Regulator publications"
            pictures={false}
          />
          <Pager page={r.page} pages={r.pages} total={r.matching.length} size={r.pageSize} href={(page) => radarHref({ ...state, page })} />
        </>
      ) : (
        <NoData>{loaded.items.length ? "Nothing matches these filters." : "No publications have been loaded yet."}</NoData>
      )}
      <SourcesLine
        note={NOTE}
        credits={[
          "Sources: each institution's own RSS or Atom feeds (the FDIC's through its GovDelivery topics, ADB's through its FeedBurner feed) and the World Bank's public search API; each item links to the institution's own page. BCBS publishes through the BIS",
          `No feed a script can read: ${missing.join(", ")} (docs/domain/radar-sources.md); the National Bank of Georgia publishes no feed either`,
        ]}
        fred={false}
      />
    </>
  );
}
