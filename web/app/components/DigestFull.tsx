// SPEC-0008 REQ-809: one digest in full on /markets/digest — the header with its dates and versions, the four sections
// with tiles, the context line (1W / 1M / YTD, place in the 1-year range) and the full text; "Our read", labelled as
// interpretation; what changed since the last digest; the market sentiment box; the risks; watch next. A digest written
// before the full texts existed shows its short texts and no "Our read" or risks. Every number is the engine's.
import Link from "next/link";
import RegenerateButton from "@/app/components/RegenerateButton";
import { AiNote, Arrow, causeOf, DigestDates, MarketSentiment, SectionBox, WatchNext } from "@/app/components/DigestCard";
import { Card, CardAction, CardContent, CardHeader } from "@/components/ui/card";
import { formatDate } from "@/lib/format";
import { dataDate, SECTION_KEYS, type Changes, type Digest, type Engine, type SectionText } from "@/lib/load-digest";
import { cn } from "@/lib/utils";

export default function DigestFull({ digest, owner, siblings }: { digest: Digest; owner: boolean; siblings: Digest[] }) {
  const b = digest.body;
  const e = b.engine;
  const full = b.full;
  return (
    <Card className="gap-5" data-testid="digest-full">
      <CardHeader className="gap-x-4 gap-y-1">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
            Digest · close of {formatDate(dataDate(digest))}
          </span>
          <h2 className="text-2xl leading-snug font-semibold text-balance sm:text-3xl">{b.headline}</h2>
          <DigestDates digest={digest} />
          {siblings.length > 1 ? (
            <nav aria-label="Versions of this date" className="flex flex-wrap gap-1.5 pt-1">
              {[...siblings].sort((x, y) => x.version - y.version).map((s) => (
                <Link
                  key={s.id}
                  href={`/markets/digest?date=${dataDate(s)}&v=${s.version}`}
                  aria-current={s.id === digest.id ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-8 items-center rounded-md border px-2 text-xs tabular-nums",
                    s.id === digest.id ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  v{s.version}
                </Link>
              ))}
            </nav>
          ) : null}
        </div>
        {owner ? (
          <CardAction className="col-start-1 row-span-1 row-start-auto justify-self-start sm:col-start-2 sm:row-span-2 sm:row-start-1 sm:justify-self-end">
            <RegenerateButton />
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {SECTION_KEYS.map((k) => {
            const text = full?.sections[k] ?? b.sections[k];
            return <SectionBox key={k} k={k} tiles={e.sections[k] ?? []} text={text.text} cause={causeOf(e, text.cause_id)} withContext />;
          })}
        </div>
        {full ? <OurRead read={full.our_read} engine={e} /> : null}
        {e.changes ? <ChangesBox c={e.changes} /> : null}
        <MarketSentiment engine={e} />
        {full?.risks.length ? <Risks risks={full.risks} engine={e} /> : null}
        <WatchNext text={b.watch_next} />
        <AiNote />
      </CardContent>
    </Card>
  );
}

function CauseLink({ engine, id }: { engine: Engine; id: string | null }) {
  const cause = causeOf(engine, id);
  if (!cause) return null;
  return (
    <a
      href={cause.link}
      target="_blank"
      rel="noopener noreferrer"
      data-testid="digest-cause"
      className="inline-flex min-h-6 max-w-full items-baseline gap-1 text-xs text-primary underline-offset-2 hover:underline"
    >
      <span className="shrink-0 text-muted-foreground">Source:</span>
      <span className="truncate">{cause.title}</span>
      <span aria-hidden="true">↗</span>
    </a>
  );
}

function OurRead({ read, engine }: { read: SectionText; engine: Engine }) {
  return (
    <section aria-label="Our read" data-testid="our-read" className="flex flex-col gap-2 rounded-lg border border-dashed border-primary/40 bg-primary/[0.03] p-3 sm:p-4">
      <h3 className="text-xs font-semibold tracking-wider text-primary uppercase">
        Our read <span className="font-normal tracking-normal normal-case text-muted-foreground">— interpretation, not fact</span>
      </h3>
      <p className="text-sm leading-relaxed italic">{read.text}</p>
      <CauseLink engine={engine} id={read.cause_id} />
    </section>
  );
}

function Delta({ delta }: { delta: number | null }) {
  if (delta === null) return null;
  if (delta === 0) return <span className="text-xs text-muted-foreground">unchanged</span>;
  const up = delta > 0;
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs font-medium tabular-nums", up ? "text-up" : "text-down")}>
      <Arrow direction={up ? "up" : "down"} />
      {up ? `+${delta}` : delta}
    </span>
  );
}

const signed = (n: number | null) => (n === null ? "—" : n > 0 ? `+${n}` : String(n));

function ChangesBox({ c }: { c: Changes }) {
  const rows = [
    { name: "Net news sentiment", from: signed(c.net.prev), to: signed(c.net.now), extra: <Delta delta={c.net.delta} />, cap: false },
    {
      name: "VIX band",
      from: `${c.vix_band.prev ?? "—"}${c.vix_band.prev_level ? ` (${c.vix_band.prev_level})` : ""}`,
      to: `${c.vix_band.now ?? "—"}${c.vix_band.now_level ? ` (${c.vix_band.now_level})` : ""}`,
      extra: c.vix_band.prev === c.vix_band.now ? <span className="text-xs text-muted-foreground">same band</span> : null,
      cap: true,
    },
    { name: "Breadth", from: c.breadth.prev ?? "—", to: c.breadth.now ?? "—", extra: null, cap: false },
  ];
  return (
    <section aria-label="What changed since the last digest" data-testid="digest-changes" className="flex flex-col gap-3 rounded-lg border bg-background/60 p-3 sm:p-4">
      <h3 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
        What changed since the last digest <span className="font-normal tracking-normal normal-case">(close of {formatDate(c.since_close_date)})</span>
      </h3>
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {rows.map((r) => (
          <div key={r.name} className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-xs text-muted-foreground">{r.name}</dt>
            <dd className="flex flex-wrap items-baseline gap-x-2 text-sm tabular-nums">
              <span className={cn("text-muted-foreground", r.cap && "capitalize")}>{r.from}</span>
              <span aria-hidden="true">→</span>
              <span className="sr-only">to</span>
              <span className={cn("font-semibold", r.cap && "capitalize")}>{r.to}</span>
              {r.extra}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Risks({ risks, engine }: { risks: SectionText[]; engine: Engine }) {
  return (
    <section aria-label="Risks to watch" data-testid="digest-risks" className="flex flex-col gap-2 rounded-lg border bg-background/60 p-3 sm:p-4">
      <h3 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">Risks to watch</h3>
      <ul className="flex list-disc flex-col gap-2 pl-5 text-sm leading-relaxed marker:text-warn">
        {risks.map((r, i) => (
          <li key={i}>
            {r.text}
            {r.cause_id ? (
              <span className="block">
                <CauseLink engine={engine} id={r.cause_id} />
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
