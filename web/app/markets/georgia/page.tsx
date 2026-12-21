// Georgia, /markets/georgia (SPEC-0003; SPEC-0012 REQ-1208): four sections in the owner's order (2026-12-12) — the
// National Bank of Georgia (policy rate, official GEL/USD and GEL/EUR), Geostat (annual inflation, unemployment, real
// GDP growth, and the inflation-vs-policy-rate chart), the Pension Fund of Georgia (net assets, each portfolio's return
// this year, participants, and its three portfolios' unit prices over time), and the latest five Georgia headlines,
// linking to News → Georgia. Read per request as the logged-in user through row-level security; labels and credit
// lines from the registry; the same tiles as the Overview. Geostat publishes its rates to one decimal, so the tiles
// and the chart show them that way (lib/headline.ts).
import Link from "next/link";
import { Suspense } from "react";
import FeedCards from "@/app/components/FeedCards";
import { LinesChart } from "@/app/components/lazy-charts";
import { ChartCard, NoAccessBody, NoData, PageHeader, SourcesFooter, TileGrid } from "@/app/components/Page";
import { CardSkeleton, TilesSkeleton } from "@/app/components/Skeleton";
import TileCard from "@/app/components/TileCard";
import { formatDate, formatPeriod } from "@/lib/format";
import { cachedFeed as loadFeed, cachedMany as loadMany } from "@/lib/cached";
import { categorize, GEORGIA_TOPICS_NOTE, onGeorgiaTopics } from "@/lib/news-category";
import { newsHref, regionOf } from "@/lib/news-regions";
import { buildTile, type TileDef } from "@/lib/overview";
import { latestPriceDate, netAssetsTile, participantsTile, PORTFOLIOS, portfolioTile, weekly } from "@/lib/pension";
import { createClient } from "@/lib/supabase/server";
import { monthlyStep, monthsBefore, rowsByDate } from "@/lib/transforms";

const NBG: TileDef[] = [
  { base: "NBGPOLICYRATE", derive: "raw" },
  { base: "NBGGELUSD", derive: "raw" },
  { base: "NBGGELEUR", derive: "raw" },
];
const GEOSTAT: TileDef[] = [
  { base: "GEOSTATCPIYOY", derive: "raw" },
  { base: "GEOSTATUNEMP", derive: "raw" },
  { base: "GEOSTATGDPYOY", derive: "raw" },
];
const PENSION_START = "2019-01-01"; // the fund's first published day is 2019-01-07: the whole history
const GEORGIA_NEWS = regionOf("georgia");
/** Headlines shown, and how many of the newest are read to find them: the page shows four topics only (owner,
 *  2026-12-20), so some of the newest are left out after the read — for the owner and a viewer alike. */
const LATEST_SHOWN = 5;
const LATEST_READ = 40;

export default function Georgia() {
  return (
    <main className="flex flex-col gap-8">
      {/* the frame first (SPEC-0016 REQ-1606) */}
      <PageHeader
        section="georgia"
        title="Georgia"
        description={`The National Bank of Georgia's rates, Geostat's economy figures, the Pension Fund of Georgia and the latest Georgia news. The news here ${GEORGIA_TOPICS_NOTE.replace("Shows", "shows")}`}
      />
      <Suspense
        fallback={
          <>
            <TilesSkeleton count={3} label="National Bank of Georgia" />
            <CardSkeleton label="chart" />
            <TilesSkeleton count={3} label="Geostat" />
          </>
        }
      >
        <GeorgiaPage />
      </Suspense>
    </main>
  );
}

async function GeorgiaPage() {
  const supabase = await createClient(); // request time first (connection()), then the clock
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const [loaded, news] = await Promise.all([
    loadMany(supabase, [
      // the policy rate from well before the chart starts, so its first month carries the rate then in force
      { ids: ["NBGPOLICYRATE", "GEOSTATCPIYOY"], since: monthsBefore(today, 12 * 12) },
      { ids: ["NBGGELUSD", "NBGGELEUR"], since: monthsBefore(today, 14) },
      { ids: ["GEOSTATUNEMP", "GEOSTATGDPYOY"], since: monthsBefore(today, 12 * 3) },
      { ids: ["PFGNAV", ...PORTFOLIOS.map((p) => p.id)], since: PENSION_START },
      { ids: ["PFGPARTICIPANTS"], since: monthsBefore(today, 26) },
    ]),
    loadFeed(supabase, "news", GEORGIA_NEWS.sources, LATEST_READ, GEORGIA_NEWS.id),
  ]);
  if (loaded.kind === "no-role") return <NoAccessBody />;
  const s = loaded.series;
  const role = loaded.role;
  const pts = (id: string) => s.get(id)?.points ?? [];
  const title = (id: string) => s.get(id)?.row.short_title ?? id;

  const cpi = pts("GEOSTATCPIYOY");
  const lastMonth = cpi.length ? cpi[cpi.length - 1].date : today;
  const rows = rowsByDate(
    { cpi, rate: monthlyStep(pts("NBGPOLICYRATE"), lastMonth) },
    monthsBefore(today, 12 * 10),
  );
  const lastPlotted = (key: string) => {
    for (let i = rows.length - 1; i >= 0; i--) {
      if (typeof rows[i][key] === "number") return formatPeriod(String(rows[i].date), "Monthly");
    }
    return "no data";
  };
  const decisions = pts("NBGPOLICYRATE");
  const lastDecision = decisions.length ? formatDate(decisions[decisions.length - 1].date) : "no data";

  const unitRows = rowsByDate(
    Object.fromEntries(PORTFOLIOS.map((p) => [p.id, weekly(pts(p.id))])),
    PENSION_START,
  );
  const lastPrice = latestPriceDate(s);
  const pensionTiles = [
    netAssetsTile(s, role, now),
    ...PORTFOLIOS.map((p) => portfolioTile(p, s, role, now)),
    participantsTile(s, role, now),
  ];

  const shown = [...NBG, ...GEOSTAT].map((t) => t.base).concat("PFGNAV", "PFGPARTICIPANTS");
  const credits = [...new Set(shown.map((id) => s.get(id)?.row.credit_line).filter(Boolean))].sort() as string[];
  const headlines = news.kind === "readable" ? onGeorgiaTopics(news.items).slice(0, LATEST_SHOWN) : [];

  return (
    <>
      <TileGrid label="National Bank of Georgia" title="National Bank of Georgia">
        {NBG.map((def) => buildTile(def, s, role, now)).map((t) => (
          <TileCard key={t.key} tile={t} />
        ))}
      </TileGrid>

      <div className="flex flex-col gap-4">
        <TileGrid label="Geostat" title="Geostat">
          {GEOSTAT.map((def) => buildTile(def, s, role, now)).map((t) => (
            <TileCard key={t.key} tile={t} />
          ))}
        </TileGrid>
        <ChartCard
          label="Inflation and the policy rate"
          title="Inflation vs the policy rate"
          caption={
            <>
              {title("GEOSTATCPIYOY")}, %; {title("NBGPOLICYRATE")}, the rate in force at each month&apos;s end. 10
              years. Latest: CPI {lastPlotted("cpi")}, policy rate decision {lastDecision}.
            </>
          }
        >
          {rows.length ? (
            <LinesChart
              data={rows}
              xKey="date"
              xFormat="date"
              unitSymbol="%"
              testId="georgia-chart"
              lines={[
                { key: "cpi", name: "CPI YoY", color: "var(--chart-1)", digits: 1 },
                { key: "rate", name: "Policy rate", color: "var(--chart-3)", dashed: true, step: true },
              ]}
            />
          ) : (
            <NoData />
          )}
        </ChartCard>
      </div>

      <div className="flex flex-col gap-4">
        <TileGrid label="Pension Fund of Georgia" title="Pension Fund of Georgia">
          {pensionTiles.map((t) => (
            <TileCard key={t.key} tile={t} />
          ))}
        </TileGrid>
        <ChartCard
          label="The three pension portfolios"
          title="Unit price of each pension portfolio"
          caption={
            <>
              Lari per unit, each portfolio starting at 10 (Conservative on Jan 7, 2019; Balanced and Dynamic on Aug 7,
              2023); weekly, as the fund publishes it. Returns on the tiles are worked out here from these prices, so
              they can differ slightly from the fund&apos;s own monthly figures. Latest: {lastPrice ?? "no data"}.
            </>
          }
        >
          {unitRows.length ? (
            <LinesChart
              data={unitRows}
              xKey="date"
              xFormat="date"
              unitSymbol=""
              testId="pension-chart"
              lines={PORTFOLIOS.map((p) => ({ key: p.id, name: p.name, color: p.color, dashed: p.dashed }))}
            />
          ) : (
            <NoData />
          )}
        </ChartCard>
      </div>

      <section aria-label="Georgia news" className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="section-title">Latest Georgia news</h2>
          <Link
            href={newsHref("georgia", null, "category")}
            className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-2 hover:underline"
          >
            All Georgia news →
          </Link>
        </div>
        {headlines.length ? (
          <FeedCards
            items={headlines.map((it) => ({ ...it, label: categorize(it.title, "georgia") }))}
            now={now}
            label="Latest Georgia news"
            pictures={false}
          />
        ) : (
          <NoData>
            {role === "viewer" ? "Georgia news is not available to viewers yet." : "No Georgia news has been loaded yet."}
          </NoData>
        )}
      </section>

      <SourcesFooter credits={headlines.length ? [...credits, GEORGIA_NEWS.credit] : credits} fred={false} />
    </>
  );
}
