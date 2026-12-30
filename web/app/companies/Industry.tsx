// "Industry" in Quality and debt, and the playbook to read under "More detail" (SPEC-0026 REQ-2609 to REQ-2611; PLAN-0017 T6). Whatever
// is taken from a playbook the owner has not read carries the mark "draft". No word and no colour says how the company stands. The
// main view holds each measure that has a figure with its one sentence; where the comparisons were read, and what has no level or
// no comparison, stands with the playbook under "More detail". `change`: the owner's own choice, beside the heading.
import { SOURCE_LINK } from "@/lib/issue-look";
import { formatDate } from "@/lib/format";
import { safeLink } from "@/lib/issues";
import { isDraft, type Playbook, type PlaybookMeasure } from "@/lib/companies/playbooks";
import type { Page } from "@/lib/companies/view";
import { lower, upper } from "@/lib/companies/words";
import { YearTable } from "./Tables";

const LINK = "inline-flex min-h-11 items-center text-primary underline underline-offset-2 sm:min-h-6";

export function Draft({ on }: { on: boolean }) {
  return on ? (
    <span className="type-meta rounded-ctl border px-1.5 font-normal whitespace-nowrap text-ink-2" data-testid="draft">
      draft
    </span>
  ) : null;
}

/** Which playbook the company has, and where that comes from. */
function Which({ industry }: { industry: Page["industry"] }) {
  const { books, chosen, playbook, reason } = industry;
  const why = chosen
    ? "Your choice."
    : playbook === null
      ? "None has been proposed yet: the next reading of the company does it."
      : !reason
        ? null
        : books.length
          ? `Proposed from the SEC’s industry code, because ${lower(reason)}`
          : reason;
  return (
    <div className="flex max-w-3xl min-w-0 flex-col gap-1 max-sm:px-3" data-testid="industry-which">
      <p className="type-body flex flex-wrap items-center gap-x-2 gap-y-1">
        {books.length
          ? books.map(({ book, draft }, i) => (
              <span key={book.playbook} className="inline-flex flex-wrap items-center gap-x-2">
                {i ? <span>and {book.title}</span> : book.title}
                <Draft on={draft} />
              </span>
            ))
          : playbook === null
            ? "No playbook yet"
            : "No playbook fits"}
      </p>
      {why ? <p className="type-meta text-ink-2">{why}</p> : null}
    </div>
  );
}

export function IndustryBlock({ page: { industry, years }, change }: { page: Page; change?: React.ReactNode }) {
  const near = years.slice(-2).reverse();
  const any = industry.books.some(({ measures }) => measures.some((one) => one.any));
  return (
    <div className="mt-5 flex flex-col gap-2 border-t pt-4" data-testid="industry">
      <div className="flex max-w-3xl items-center justify-between gap-3 max-sm:px-3">
        <h3 className="type-body font-semibold">Industry</h3>
        {change}
      </div>
      <Which industry={industry} />
      {/* on a phone the measures and their sentences wait behind one tap; on a wide screen (globals.css, data-phone-fold) they are open */}
      {any ? (
        <details data-phone-fold="" data-testid="industry-fold">
          <summary className="type-body flex min-h-11 cursor-pointer items-center text-primary underline underline-offset-2 max-sm:px-3">The industry’s measures and what they say</summary>
      {industry.books.map(({ book, draft, measures: every }) => {
        const measures = every.filter((one) => one.any);
        return measures.length ? (
          <div key={book.playbook} className="max-w-3xl">
            <YearTable
              quiet
              label={`Industry: ${book.title}`}
              rows={measures.map(({ row }) => row)}
              periods={near}
              under={measures.map(({ sentence, kind }) => (
                <>
                  {sentence ? <span className="type-body">{sentence} </span> : null}
                  <span className="type-meta inline-flex items-center gap-2 text-ink-2">
                    {upper(kind)} <Draft on={draft} />
                  </span>
                </>
              ))}
            />
          </div>
        ) : null;
      })}
        </details>
      ) : null}
    </div>
  );
}

/** Beside the playbook under "More detail": what has no level, what has no comparison, and where each comparison was read. */
export function IndustryNotes({ industry: { books, noLevel, noReference, sources } }: { industry: Page["industry"] }) {
  const draft = books.some((one) => one.draft);
  return books.length ? (
        <div className="type-meta flex max-w-3xl flex-col gap-1 text-ink-2 max-sm:px-3" data-testid="industry-notes">
          {noLevel.map((text) => (
            <p key={text}>{upper(text)}.</p>
          ))}
          {noReference.map(({ reason, labels }) => (
            <p key={reason}>
              {upper(reason)}. This holds for: {labels.join("; ")}.
            </p>
          ))}
          {sources.map(({ name, link, read, labels }) => (
            <p key={labels.join()}>
              The comparison for {labels.join("; ")} was read on {read}:{" "}
              {link ? (
                <a href={link} {...SOURCE_LINK} className={LINK}>
                  {name}
                </a>
              ) : (
                `${name}.`
              )}
            </p>
          ))}
          {draft ? (
            <p>
              <Draft on />
            </p>
          ) : null}
        </div>
  ) : null;
}

const said = (form: string): string => `${form.replace("{value}", "…%").replace("{year}", "the fiscal year")}.`;

function Measure({ measure, label }: { measure: PlaybookMeasure; label: string }) {
  const { reference } = measure;
  const parts: [string, React.ReactNode][] = [
    ...(measure.sentence ? [["What it says", said(measure.sentence)] as [string, string]] : []),
    ["Formula", measure.formula],
    ["Where it comes from", measure.sentence ? measure.comes_from : `${upper(measure.kind)}. ${measure.comes_from}`],
    ...(measure.waits ? [["Why it is empty", measure.waits] as [string, string]] : []),
    ["When it misleads", measure.misleads],
    ["What to look at next", measure.next],
    ...(measure.no_level ? [["Level", `${upper(measure.no_level)}.`] as [string, string]] : []),
    ...(measure.no_reference ? [["For comparison", `${upper(measure.no_reference)}.`] as [string, string]] : []),
  ];
  const link = reference ? safeLink(reference.link) : null;
  return (
    <li className="flex flex-col gap-2" data-testid="playbook-measure">
      <h4 className="font-semibold">{label}</h4>
      <dl className="flex flex-col gap-1.5 text-ink-2">
        {parts.map(([name, text]) => (
          <div key={name}>
            <dt className="type-meta text-ink-3">{name}</dt>
            <dd>{text}</dd>
          </div>
        ))}
        {reference ? (
          <div>
            <dt className="type-meta text-ink-3">For comparison</dt>
            <dd>
              Totals of US groups, {reference.as_of}: {reference.groups.map((one) => `“${one.group}” ${one.cell}`).join("; ")}. A company sees only the groups of its own industry code. Read on {formatDate(reference.date)}:{" "}
              {link ? (
                <a href={link} {...SOURCE_LINK} className={LINK}>
                  {reference.name}
                </a>
              ) : (
                `${reference.name}.`
              )}
            </dd>
          </div>
        ) : null}
      </dl>
    </li>
  );
}

/** A whole playbook as the owner should read it. `labels`: the registry's names of the calculated measures. */
export function PlaybookText({ book, labels }: { book: Playbook; labels: Map<string, string> }) {
  return (
    <article className="type-body flex max-w-3xl flex-col gap-4 max-sm:px-3" data-testid="playbook">
      <header className="flex flex-col gap-1">
        <h3 className="flex items-center gap-2 font-semibold">
          {book.title}
          <Draft on={isDraft(book)} />
        </h3>
        <p className="type-meta text-ink-2">
          Version {book.version}.{book.read_by_owner ? ` Read by you on ${formatDate(book.read_by_owner)}.` : " You have not given your word on it yet."}
        </p>
        <p className="text-ink-2">{book.companies}</p>
      </header>
      <ul className="flex flex-col gap-6">
        {book.measures.map((measure) => (
          <Measure key={measure.id} measure={measure} label={measure.label ?? labels.get(measure.id) ?? measure.formula} />
        ))}
      </ul>
    </article>
  );
}
