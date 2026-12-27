// The digest page, /markets/digest (SPEC-0008 REQ-809): the newest digest in full (one digest per data date — a
// Regenerate replaces it in place), "What the market thinks" per asset, and sentiment over the last 30 digests.
// No archive (the owner's order of 2026-12-27): the page lists no earlier day and links to none. The earlier digests
// stay stored — the charts here and the writer (ingest/) read them. The address's query is not read at all, so an old
// address with `?date=…` (any value) shows the newest digest. Owner only, read per request through row-level security;
// a reader without access sees the empty note.
import { Suspense } from "react";
import DigestFull from "@/app/components/DigestFull";
import type { TrendPoint } from "@/app/components/DigestTrends";
import { DigestTrends } from "@/app/components/lazy-charts";
import { NoData } from "@/app/components/Page";
import { PageTitle } from "@/app/components/PageTitle";
import { SignalMark } from "@/app/components/SignalMark";
import { CardSkeleton } from "@/app/components/Skeleton";
import SourcesLine from "@/app/components/SourcesLine";
import { cachedDigests as loadDigests } from "@/lib/cached";
import { dataDate, type Digest } from "@/lib/load-digest";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";

const TREND_DAYS = 30;

export default function DigestPage() {
  return (
    <main className="flex flex-col gap-[var(--card-gap)]">
      {/* the frame first (SPEC-0016 REQ-1606). No description under the title (the owner's order of 2026-12-26): who
          wrote the words and whose the numbers are stands in the digest's own last line (DigestCard.tsx AiNote). */}
      <PageTitle title="Digest" mark={<SignalMark size={28} section="digest" label="Digest" className="shrink-0" />} />
      <Suspense
        fallback={
          <>
            <CardSkeleton label="digest" className="h-[28rem]" />
            <CardSkeleton label="sentiment over time" className="h-56" />
          </>
        }
      >
        <Page />
      </Suspense>
    </main>
  );
}

function trend(digests: Digest[]): TrendPoint[] {
  return digests
    .slice(0, TREND_DAYS)
    .reverse()
    .map((d) => {
      const e = d.body.engine;
      const vix = e.vix ? Number(e.vix.level_text.replace(/,/g, "")) : null;
      const date = dataDate(d);
      return {
        date,
        label: new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
        net: e.sentiment.total ? e.sentiment.net : null,
        vix: vix !== null && Number.isFinite(vix) ? vix : null,
        up: e.breadth?.up ?? null,
        total: e.breadth?.total ?? null,
      };
    });
}

async function Page() {
  const supabase = await createClient();
  // 200 rows, as before: the charts take the newest 30 of what is left after the old-shape rows and a date's earlier
  // rows are dropped (lib/load-digest.ts), so the read is kept as it was and the charts show what they showed
  const [digests, role] = await Promise.all([
    loadDigests(supabase, 200),
    roleAnswer(supabase).then((a) => (a.error ? null : a.data)),
  ]);
  const newest = digests[0] ?? null;
  return (
    <>
      {newest ? (
        <>
          <DigestFull digest={newest} owner={role === "owner"} />
          <section aria-label="Sentiment over time" className="flex flex-col gap-3">
            <h2 className="type-card-title mt-2">Sentiment over time · last {TREND_DAYS} digests</h2>
            <DigestTrends points={trend(digests)} />
          </section>
          {/* the digest's figures and the VIX chart come from stored FRED series (ingest/digest_facts.py): FRED's API
              notice, the acceptance sentence and the Terms of Use, as on the Overview (docs/domain/fred.md) */}
          <SourcesLine credits={[]} fred />
        </>
      ) : (
        <NoData>No digest has been written yet.</NoData>
      )}
    </>
  );
}
