// The digest page, /markets/digest (SPEC-0008 REQ-809): the full digest of the selected day (`?date=YYYY-MM-DD`, the
// data date; `&v=N` for an older version of it — the newest by default), sentiment over the last 30 digests, and the
// archive: every good digest, each opening on this page with its own day's figures. Owner only, read per request
// through row-level security; a reader without access sees the empty note.
import Link from "next/link";
import { Suspense } from "react";
import DigestFull from "@/app/components/DigestFull";
import DigestTrends, { type TrendPoint } from "@/app/components/DigestTrends";
import { NoData, PageHeader } from "@/app/components/Page";
import { formatDate } from "@/lib/format";
import { dataDate, loadDigests, tbilisiTime, type Digest } from "@/lib/load-digest";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

const TREND_DAYS = 30;

type Props = { searchParams: Promise<{ date?: string | string[]; v?: string | string[] }> };

export default function DigestPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <Page searchParams={searchParams} />
    </Suspense>
  );
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** The newest version of each data date, newest date first. */
function newestPerDate(digests: Digest[]): Digest[] {
  const seen = new Set<string>();
  return digests.filter((d) => (seen.has(dataDate(d)) ? false : (seen.add(dataDate(d)), true)));
}

function trend(digests: Digest[]): TrendPoint[] {
  return newestPerDate(digests)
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
  const { date, v } = await searchParams;
  const supabase = await createClient();
  const [digests, role] = await Promise.all([
    loadDigests(supabase, 200),
    supabase.schema("core").rpc("app_role").then((a) => (a.error ? null : a.data)),
  ]);
  const wanted = one(date);
  const version = Number(one(v));
  const ofDate = wanted ? digests.filter((d) => dataDate(d) === wanted) : [];
  const selected =
    (Number.isInteger(version) ? ofDate.find((d) => d.version === version) : undefined) ?? ofDate[0] ?? digests[0] ?? null;
  const siblings = selected ? digests.filter((d) => dataDate(d) === dataDate(selected)) : [];
  return (
    <main className="flex flex-col gap-8">
      <PageHeader
        title="Digest"
        description="The daily AI digest in full, how sentiment moved, and every past digest. Claude writes the words; every number comes from the stored data and is checked before it is shown."
      />
      {selected ? (
        <>
          {wanted && dataDate(selected) !== wanted ? (
            <p className="text-sm text-muted-foreground">There is no digest for {wanted}; showing the newest.</p>
          ) : null}
          <DigestFull digest={selected} owner={role === "owner"} siblings={siblings} />
          <section aria-label="Sentiment over time" className="flex flex-col gap-3">
            <h2 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">Sentiment over time · last {TREND_DAYS} digests</h2>
            <DigestTrends points={trend(digests)} />
          </section>
          <Archive digests={digests} selected={selected} />
        </>
      ) : (
        <NoData>No digest has been written yet.</NoData>
      )}
    </main>
  );
}

function NetChip({ net, total }: { net: number; total: number }) {
  if (!total) return null;
  const tone = net > 0 ? "bg-up/10 text-up" : net < 0 ? "bg-down/10 text-down" : "bg-muted text-muted-foreground";
  return (
    <span className={cn("inline-flex h-5 shrink-0 items-center rounded-md px-1.5 text-xs font-medium tabular-nums", tone)} title="Net news sentiment">
      net {net > 0 ? `+${net}` : net}
    </span>
  );
}

function Archive({ digests, selected }: { digests: Digest[]; selected: Digest }) {
  return (
    <section aria-label="Archive" className="flex flex-col gap-3">
      <h2 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">Archive</h2>
      <ol className="flex flex-col divide-y rounded-lg border bg-card" data-testid="digest-archive">
        {digests.map((d) => {
          const current = d.id === selected.id;
          return (
            <li key={d.id}>
              <Link
                href={`/markets/digest?date=${dataDate(d)}&v=${d.version}`}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "flex min-h-11 flex-col gap-1 px-3 py-2 hover:bg-muted/50 sm:flex-row sm:items-center sm:gap-3",
                  current && "bg-primary/5",
                )}
              >
                <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground tabular-nums sm:w-56">
                  <span className="font-medium text-foreground">{formatDate(dataDate(d))}</span>
                  {d.versions > 1 ? <span>v{d.version}</span> : null}
                  <span>· {tbilisiTime(d.createdAt)}</span>
                </span>
                <span className="min-w-0 flex-1 text-sm leading-snug">{d.body.headline}</span>
                <NetChip net={d.body.engine.sentiment.net} total={d.body.engine.sentiment.total} />
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
