// SPEC-0008 REQ-809: one digest in full on /markets/digest — the header with its dates (one digest per data date), the four sections
// with tiles, the context line (1W / 1M / YTD, place in the 1-year range) and the full text; "Our read", labelled as
// interpretation; what changed since the last digest; the market sentiment box; the risks; watch next. A digest written
// before the full texts existed shows its short texts and no "Our read" or risks. Every number is the engine's.
import { AssetCards } from "@/app/components/AssetViews";
import RegenerateButton from "@/app/components/RegenerateButton";
import { CARD } from "@/app/components/CardBlock";
import { AiNote, Arrow, causeOf, DigestDates, MarketSentiment, PART, PART_TITLE, SectionBox, WatchNext } from "@/app/components/DigestCard";
import { formatDate, signedNumber, trueMinus } from "@/lib/format";
import { dataDate, SECTION_KEYS, type Changes, type Digest, type Engine, type SectionText } from "@/lib/load-digest";
import { cn } from "@/lib/utils";

export default function DigestFull({ digest, owner }: { digest: Digest; owner: boolean }) {
  const b = digest.body;
  const e = b.engine;
  const full = b.full;
  return (
    // the card of the owner's order of 2026-12-26; its parts are soft-fill areas, with no box inside the card
    <div data-slot="card" className={`${CARD} flex flex-col gap-4`} data-testid="digest-full">
      <div className="flex flex-col gap-x-4 gap-y-1 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="type-meta font-medium text-ink-2">
            Digest · close of {formatDate(dataDate(digest))}
          </span>
          {/* stored with hyphens, shown with the minus sign U+2212 (DESIGN.md section 3, Figures) */}
          <h2 className="type-card-title text-balance">{trueMinus(b.headline)}</h2>
          <DigestDates digest={digest} />
          {b.warnings.length ? (
            <p className="type-meta text-ink-3" data-testid="digest-warning">
              Format note: after a second attempt the writer still broke {b.warnings.length === 1 ? "a length or style rule" : "length or style rules"} ({b.warnings.join(", ")}); every number and cause was checked as usual.
            </p>
          ) : null}
        </div>
        {owner ? (
          <div className="shrink-0">
            <RegenerateButton />
          </div>
        ) : null}
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {SECTION_KEYS.map((k) => {
          const text = full?.sections[k] ?? b.sections[k];
          return <SectionBox key={k} k={k} tiles={e.sections[k] ?? []} text={text.text} cause={causeOf(e, text.cause_id)} withContext />;
        })}
      </div>
      {full ? <OurRead read={full.our_read} engine={e} /> : null}
      {e.changes ? <ChangesBox c={e.changes} /> : null}
      <MarketSentiment engine={e} />
      {e.assets?.length ? <AssetCards assets={e.assets} /> : null}
      {full?.risks.length ? <Risks risks={full.risks} engine={e} /> : null}
      <WatchNext text={b.watch_next} />
      <AiNote />
    </div>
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
    <section aria-label="Our read" data-testid="our-read" className={`${PART} flex flex-col gap-2`}>
      <h3 className={PART_TITLE}>
        Our read <span className="font-normal text-ink-2">— interpretation, not fact</span>
      </h3>
      <p className="type-body italic">{trueMinus(read.text)}</p>
      <CauseLink engine={engine} id={read.cause_id} />
    </section>
  );
}

function Delta({ delta }: { delta: number | null }) {
  if (delta === null) return null;
  if (delta === 0) return <span className="text-xs text-muted-foreground">unchanged</span>;
  const up = delta > 0;
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs font-medium tabular-nums", up ? "text-up" : "text-down-text")}>
      <Arrow direction={up ? "up" : "down"} />
      {signedNumber(delta)}
    </span>
  );
}

const signed = (n: number | null) => (n === null ? "—" : signedNumber(n));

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
    <section aria-label="What changed since the last digest" data-testid="digest-changes" className={`${PART} flex flex-col gap-3`}>
      <h3 className={PART_TITLE}>
        What changed since the last digest <span className="font-normal text-ink-2">(close of {formatDate(c.since_close_date)})</span>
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
    <section aria-label="Risks to watch" data-testid="digest-risks" className={`${PART} flex flex-col gap-2`}>
      <h3 className={PART_TITLE}>Risks to watch</h3>
      <ul className="type-body flex list-disc flex-col gap-2 pl-5 marker:text-warn">
        {risks.map((r, i) => (
          <li key={i}>
            {trueMinus(r.text)}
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
