// The digest page, /markets/digest (SPEC-0008 REQ-809): the full digest of the selected day (`?date=YYYY-MM-DD`, the
// data date; one digest per date — a Regenerate replaces it in place), "What the market thinks" per asset, sentiment over
// the last 30 digests, and the archive: one entry per date, each opening on this page with its own day's figures. Owner only, read per request
// through row-level security; a reader without access sees the empty note.
import Link from "next/link";
import { Suspense } from "react";
import DigestFull from "@/app/components/DigestFull";
import type { TrendPoint } from "@/app/components/DigestTrends";
import { DigestTrends } from "@/app/components/lazy-charts";
import { NoData } from "@/app/components/Page";
import { PageTitle } from "@/app/components/PageTitle";
import { SignalMark } from "@/app/components/SignalMark";
import { CardSkeleton, RowsSkeleton } from "@/app/components/Skeleton";
import { formatDate, signedNumber, trueMinus } from "@/lib/format";
import { cachedDigests as loadDigests } from "@/lib/cached";
import { dataDate, tbilisiTime, type Digest } from "@/lib/load-digest";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

const TREND_DAYS = 30;

type Props = { searchParams: Promise<{ date?: string | string[] }> };

export default function DigestPage({ searchParams }: Props) {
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
            <RowsSkeleton rows={6} label="past digests" />
          </>
        }
      >
        <Page searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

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

async function Page({ searchParams }: Props) {
  const { date } = await searchParams;
  const supabase = await createClient();
  const [digests, role] = await Promise.all([
    loadDigests(supabase, 200),
    roleAnswer(supabase).then((a) => (a.error ? null : a.data)),
  ]);
  const wanted = one(date);
  const selected = (wanted ? digests.find((d) => dataDate(d) === wanted) : undefined) ?? digests[0] ?? null;
  return (
    <>
      {selected ? (
        <>
          {wanted && dataDate(selected) !== wanted ? (
            <p className="type-body text-ink-2">There is no digest for {wanted}; showing the newest.</p>
          ) : null}
          <DigestFull digest={selected} owner={role === "owner"} />
          <section aria-label="Sentiment over time" className="flex flex-col gap-3">
            <h2 className="type-card-title mt-2">Sentiment over time · last {TREND_DAYS} digests</h2>
            <DigestTrends points={trend(digests)} />
          </section>
          <Archive digests={digests} selected={selected} />
        </>
      ) : (
        <NoData>No digest has been written yet.</NoData>
      )}
    </>
  );
}

function NetChip({ net, total }: { net: number; total: number }) {
  if (!total) return null;
  const tone = net > 0 ? "bg-up/10 text-up" : net < 0 ? "bg-down/10 text-down-text" : "bg-muted text-muted-foreground";
  return (
    <span className={cn("inline-flex h-5 shrink-0 items-center rounded-md px-1.5 text-xs font-medium tabular-nums", tone)} title="Net news sentiment">
      net {signedNumber(net)}
    </span>
  );
}

function Archive({ digests, selected }: { digests: Digest[]; selected: Digest }) {
  return (
    <section aria-label="Archive" className="flex flex-col gap-3">
      <h2 className="type-card-title mt-2">Archive</h2>
      <ol className="flex flex-col divide-y divide-[var(--rule)] overflow-hidden rounded-panel border bg-card" data-testid="digest-archive">
        {digests.map((d) => {
          const current = d.id === selected.id;
          return (
            <li key={d.id}>
              <Link
                href={`/markets/digest?date=${dataDate(d)}`}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "flex min-h-11 flex-col gap-1 px-[var(--card-pad)] py-2.5 hover:bg-hover/60 sm:flex-row sm:items-center sm:gap-3 sm:px-[var(--card-pad-wide)]",
                  current && "bg-primary/5",
                )}
              >
                <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground tabular-nums sm:w-56">
                  <span className="font-medium text-foreground">{formatDate(dataDate(d))}</span>
                  <span>· {tbilisiTime(d.createdAt)}</span>
                </span>
                <span className="min-w-0 flex-1 text-sm leading-snug">{trueMinus(d.body.headline)}</span>
                <NetChip net={d.body.engine.sentiment.net} total={d.body.engine.sentiment.total} />
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
