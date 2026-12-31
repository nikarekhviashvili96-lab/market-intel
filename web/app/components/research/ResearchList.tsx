// Under the form (SPEC-0025 REQ-2501, REQ-2517; the owner's order of 2026-12-29, points 4 and 5): the finished reports, newest
// first, as the newsletter's small cards — the country with its flag, the topic, the first sentence, the day; the whole card
// opens the report. What did not finish is one closed line under them, with its reasons and Delete. `entries` null: they
// could not be read. Every stored string is a text node.
import FlagMark from "@/app/components/FlagMark";
import IssueCard, { CARD_GRID } from "@/app/components/issues/IssueCard";
import { dayOf, PARTIAL, requestTitle, STOPPED, type Entry } from "@/lib/research";
import { countryNamed } from "@/lib/research-countries";
import DeleteResearch from "./DeleteResearch";

function Country({ name }: { name: string }) {
  const flag = countryNamed(name)?.flag;
  return (
    <span className="inline-flex min-h-5 min-w-0 items-center gap-2 text-foreground">
      {flag ? <FlagMark flag={flag} height={14} lazy /> : null}
      <span className="min-w-0 break-words">{name}</span>
    </span>
  );
}

/** "2 earlier attempts did not finish"; a report of the first form finished, but it is no longer shown. */
function foldLine(entries: readonly Entry[]): string {
  const old = entries.filter((e) => e.outcome === "first-form").length;
  const failed = entries.length - old;
  const attempts = `${failed} earlier ${failed === 1 ? "attempt" : "attempts"} did not finish`;
  const reports = `${old} earlier ${old === 1 ? "report is" : "reports are"} no longer shown`;
  return [failed ? attempts : null, old ? reports : null].filter(Boolean).join(", ");
}

export default function ResearchList({ entries }: { entries: Entry[] | null }) {
  if (!entries) {
    return (
      <p className="rounded-panel bg-soft px-4 py-10 text-center text-sm text-ink-2" data-testid="research-empty">
        No report can be shown: the stored reports could not be read.
      </p>
    );
  }
  const finished = entries.filter((e) => e.outcome === "finished");
  // the newest attempt stands on top, in the desk; a report of the first form has no place there
  const folded = entries.filter((e, i) => e.outcome === "first-form" || (i > 0 && e.outcome !== "finished"));
  return (
    <>
      {finished.length ? (
        <ul aria-label="Reports" className={CARD_GRID} data-testid="research-list">
          {finished.map(({ request, href, point, madeAt, isPartial }) => (
            <li key={request.id} className="min-w-0">
              <IssueCard href={href} label={<Country name={request.country} />} state={isPartial ? PARTIAL : null} title={request.topic} point={point} facts={[dayOf(madeAt)].filter((day) => day !== null)} roomy />
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-1 py-4 text-sm text-muted-foreground" data-testid="research-empty">
          Your reports will appear here.
        </p>
      )}
      {folded.length ? (
        <details className="group text-sm" data-testid="research-fold">
          <summary className="flex min-h-11 w-fit cursor-pointer items-center gap-2 px-1 text-xs text-muted-foreground hover:text-foreground sm:min-h-8">
            {foldLine(folded)}
            <svg aria-hidden="true" viewBox="0 0 12 12" className="size-3 shrink-0 group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="m2 4.5 4 4 4-4" />
            </svg>
          </summary>
          <ul className="flex flex-col divide-y border-t">
            {folded.map((e) => (
              <li key={e.request.id} className="flex flex-col gap-1 px-1 py-3">
                <p className="font-semibold break-words">{requestTitle(e.request)}</p>
                <p className="break-words text-ink-2">{[e.reason ?? STOPPED, dayOf(e.request.createdAt)].filter(Boolean).join(" ")}</p>
                <DeleteResearch request={e.request.id} title={requestTitle(e.request)} what={e.outcome === "first-form" ? "report" : "attempt"} />
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </>
  );
}
