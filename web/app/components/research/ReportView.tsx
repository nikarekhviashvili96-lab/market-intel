// One stored Research report (SPEC-0025 REQ-2503 to REQ-2505, REQ-2514, REQ-2516; §4a). The body carries the parts, their
// order, headings, columns and sentences, in the report's language; this file only lays them out (lib/research.ts reads
// them). A table's row is a statement: its fields, and under them its sentence, quotes, marks and links.
//
// Everything here came from storage, most of it from a model and from other sites: all of it is a text node, and the only
// addresses are the ones safeLink let through. Every link to a source opens in a new tab (lib/issue-look.ts SOURCE_LINK).
import Link from "next/link";
import { CARD } from "@/app/components/CardBlock";
import { SOURCE_LINK } from "@/lib/issue-look";
import { keepCase } from "@/lib/keep-case";
import { dayOf, MODES, NOT_ESTABLISHED, reportFacts, requestTitle, RESEARCH_PATH, type Part, type Report, type ReportBody, type Source, type Statement } from "@/lib/research";

const LINK = "text-primary underline underline-offset-2 [overflow-wrap:anywhere]";
const QUIET = "text-xs text-muted-foreground";
const TEXT = "text-sm leading-relaxed break-words";
const NONE = "—";

/** What no check by code can know (SPEC-0025 §7). */
const LIMITS =
  "What the check cannot prove: that a linked document supports the sentence, that a translation is right, that the search found everything, that a copy at another address is the same text. Open the source before you rely on a statement.";

/** A source's title as a link, and its label: "Official", "International body", "Press, blog or other". */
function Sources({ sources }: { sources: Source[] }) {
  return sources.map((s, i) => (
    <span key={s.number}>
      {i ? "; " : null}
      {s.href ? (
        <a href={s.href} {...SOURCE_LINK} className={LINK}>
          {s.title}
        </a>
      ) : (
        <span className="[overflow-wrap:anywhere]">{s.title}</span>
      )}
      {s.label ? ` · ${s.label}` : null}
    </span>
  ));
}

function Law({ law, texts }: { law: NonNullable<Statement["law"]>; texts: ReportBody["texts"] }) {
  const facts = [law.title, `Date: ${law.date ?? texts.none_stated}`, `Version: ${law.version ?? texts.none_stated}`, ...(law.textDate ? [`Text read, dated: ${law.textDate}`] : [])];
  return (
    <>
      <p className="text-sm font-semibold break-words" data-testid="research-law">
        {facts.join(" · ")}
      </p>
      {law.warning ? (
        <p className="text-sm text-warn" data-testid="research-warning">
          {texts.not_original}
        </p>
      ) : null}
    </>
  );
}

/** What stands under a statement: the review's marks, the quoted passages (each with its translation beside it) and the
 *  links. `bare`: the sentence and the links stand in the table's own cells. */
function Evidence({ s, body, bare = false }: { s: Statement; body: ReportBody; bare?: boolean }) {
  const extra = [s.row?.assessment ? `Assessment: ${s.row.assessment}` : null, body.language === "en" ? s.level : null].filter((x) => x !== null);
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {s.law ? <Law law={s.law} texts={body.texts} /> : null}
      {!bare && s.text ? <p className={TEXT}>{s.text}</p> : null}
      {s.marks.map((mark) => (
        <p key={mark} className="rounded-tile bg-[var(--tint)] px-3 py-2 text-sm font-medium" data-testid="research-mark">
          {mark}
        </p>
      ))}
      {s.quotes.map((q, i) => (
        <div key={i} className={`grid gap-x-6 gap-y-2 border-l pl-3 ${q.translation ? "sm:grid-cols-2" : ""}`}>
          <blockquote className={`${TEXT} text-ink-2`} data-testid="research-original">
            {q.text}
          </blockquote>
          {q.translation ? (
            <p className={`${TEXT} text-ink-2`} data-testid="research-translation">
              <span className="font-semibold">{body.texts.ai_translation}: </span>
              {q.translation}
            </p>
          ) : null}
          {s.sources.length > 1 && q.source ? <p className={`${QUIET} break-words`}>{q.source.title}</p> : null}
        </div>
      ))}
      {s.press ? <p className="text-xs font-semibold text-warn">{body.texts.press_only}</p> : null}
      <p className={`${QUIET} break-words`}>
        {[s.id, ...extra].join(" · ")}
        {!bare && s.sources.length ? (
          <>
            {" · "}
            <Sources sources={s.sources} />
          </>
        ) : null}
      </p>
    </div>
  );
}

/** One field of a table's row; what is not there reads "could not be established". */
function Cell({ field, s, body }: { field: string; s: Statement; body: ReportBody }) {
  const missing = body.marks[NOT_ESTABLISHED] ?? NOT_ESTABLISHED;
  if (field === "source") return s.sources.length ? <Sources sources={s.sources} /> : NONE;
  if (field === "gap") return s.requirement?.gap ?? NONE;
  if (field === "mark") {
    const mark = s.requirement?.mark ?? "";
    return Object.hasOwn(body.marks, mark) ? body.marks[mark] : missing; // "constructor" is a word every object carries
  }
  if (field === "law_says") return s.text ?? missing;
  if (field === "requirement") return `${s.requirement?.title ?? NONE}${s.requirement?.chosenByAi ? ` (${body.texts.chosen_by_ai})` : ""}`;
  const value = s.row && Object.hasOwn(s.row, field) ? s.row[field] : null;
  return value ?? <span className="text-muted-foreground">{missing}</span>;
}

function Table({ part, rows, body }: { part: Part; rows: Statement[]; body: ReportBody }) {
  const comparison = part.columns.some((c) => c.field === "requirement");
  return (
    // a wide table scrolls inside its own frame, by keyboard too
    <div className="relative overflow-x-auto rounded-ctl border" role="region" aria-label={part.heading} tabIndex={0}>
      <table className="w-full text-left text-sm">
        <thead className="border-b text-xs text-muted-foreground">
          <tr>
            {part.columns.map((c) => (
              <th key={c.field} scope="col" className="px-3 py-2 font-semibold">
                {c.heading}
              </th>
            ))}
          </tr>
        </thead>
        {rows.map((s) => (
          // running text, not columns of figures: a table's own figures would widen every "." and ","
          <tbody key={s.id} id={s.id} className="scroll-mt-24 border-b normal-nums last:border-b-0">
            <tr className="align-top">
              {part.columns.map((c, i) =>
                i === 0 ? (
                  <th key={c.field} scope="row" className="px-3 pt-3 pb-2 font-semibold break-words">
                    <Cell field={c.field} s={s} body={body} />
                  </th>
                ) : (
                  <td key={c.field} className="px-3 pt-3 pb-2 break-words">
                    <Cell field={c.field} s={s} body={body} />
                  </td>
                ),
              )}
            </tr>
            {comparison && !s.quotes.length && !s.marks.length ? null : (
              <tr>
                <td colSpan={part.columns.length} className="px-3 pb-3">
                  <Evidence s={s} body={body} bare={comparison} />
                </td>
              </tr>
            )}
          </tbody>
        ))}
      </table>
    </div>
  );
}

function PartView({ part, body }: { part: Part; body: ReportBody }) {
  const inTable = (s: Statement) => part.columns.length > 0 && (s.row !== null || s.requirement !== null);
  const [rows, prose] = [part.statements.filter(inTable), part.statements.filter((s) => !inTable(s))];
  const known = new Set(body.parts.flatMap((p) => p.statements.map((s) => s.id)));
  return (
    <section className={`${CARD} flex flex-col gap-4`} data-testid={`research-part-${part.id}`}>
      <h2 className={`type-card-title ${body.language === "ka" ? "keep-case" : keepCase(part.heading)}`}>{part.heading}</h2>
      {part.sentences.map((k, i) => (
        <p key={i} className={`${TEXT} [overflow-wrap:anywhere]`}>
          {k.text}
          {k.restsOn.filter((id) => known.has(id)).map((id) => (
            <span key={id} className="text-xs">
              {" "}
              <a href={`#${id}`} className="text-primary underline underline-offset-2">
                {id}
              </a>
            </span>
          ))}
        </p>
      ))}
      {rows.length ? <Table part={part} rows={rows} body={body} /> : null}
      {prose.length ? (
        <div className="flex flex-col divide-y">
          {prose.map((s) => (
            <div key={s.id} id={s.id} className="scroll-mt-24 py-4 first:pt-0 last:pb-0">
              <Evidence s={s} body={body} />
            </div>
          ))}
        </div>
      ) : null}
      {part.documents.length ? (
        <ul className="flex flex-col gap-2 text-sm">
          {part.documents.map((d) => (
            <li key={d.number} className="break-words">
              <Sources sources={[d]} />
            </li>
          ))}
        </ul>
      ) : null}
      {part.missing.map((sentence) => (
        <p key={sentence} className="text-sm text-muted-foreground">
          {sentence}
        </p>
      ))}
    </section>
  );
}

/** What the check did not accept, closed until it is asked for and never dressed as a statement of the report. */
function LeftOutList({ list, body }: { list: NonNullable<ReportBody["leftOut"]>; body: ReportBody }) {
  return (
    <details className={`${CARD} min-w-0`} data-testid="research-left-out">
      <summary className={`type-card-title flex min-h-11 cursor-pointer items-center ${body.language === "ka" ? "keep-case" : ""}`}>
        {list.heading} ({list.statements.length})
      </summary>
      <p className="pt-2 text-sm font-medium text-warn">{list.note}</p>
      <div className="flex flex-col divide-y">
        {list.statements.map((s) => (
          // no anchor: no sentence of the report may lead here
          <div key={s.id} className="flex min-w-0 flex-col gap-2 py-4 last:pb-0">
            {s.rules.map((rule) => (
              <p key={rule} className="text-sm font-medium">
                {rule}
              </p>
            ))}
            {s.text ? <p className={`${TEXT} text-ink-2 [overflow-wrap:anywhere]`}>{s.text}</p> : null}
            {s.fields.map((field) => (
              <p key={field} className={`${TEXT} text-ink-2 [overflow-wrap:anywhere]`}>
                {field}
              </p>
            ))}
            {s.quotes.map((q, i) => (
              <div key={i} className={`grid gap-x-6 gap-y-2 border-l pl-3 ${q.translation ? "sm:grid-cols-2" : ""}`}>
                <blockquote className={`${TEXT} text-ink-2 [overflow-wrap:anywhere]`}>{q.text}</blockquote>
                {q.translation ? (
                  <p className={`${TEXT} text-ink-2 [overflow-wrap:anywhere]`}>
                    <span className="font-semibold">{body.texts.ai_translation}: </span>
                    {q.translation}
                  </p>
                ) : null}
              </div>
            ))}
            <p className={`${QUIET} break-words`}>
              {[s.id, s.part].filter((x) => x !== null).join(" · ")}
              {s.sources.length ? (
                <>
                  {" · "}
                  <Sources sources={s.sources} />
                </>
              ) : null}
            </p>
          </div>
        ))}
      </div>
    </details>
  );
}

export default function ReportView({ report }: { report: Report }) {
  const { body, request } = report;
  const facts = [MODES[request.mode], dayOf(report.createdAt), ...reportFacts(body)].filter((f) => f !== null);
  const methods = body.methods.map((m) => body.texts.method.replace("{name}", () => m.name).replace("{version}", String(m.version)));
  return (
    <article className="flex max-w-[960px] flex-col gap-[var(--card-gap)]" data-testid="research-report" lang={body.language}>
      <header className="flex flex-col gap-1.5">
        <Link href={RESEARCH_PATH} className="inline-flex min-h-11 w-fit items-center text-sm text-primary underline underline-offset-2 sm:min-h-0">
          All reports
        </Link>
        <h1 className="type-page-title break-words">{requestTitle(request)}</h1>
        <p className={QUIET} data-testid="research-facts">
          {facts.join(" · ")}
        </p>
        <div className="flex flex-col gap-0.5 pt-2 text-sm" data-testid="research-notes">
          {body.notes.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </div>
        <p className={QUIET} data-testid="research-limits">
          {LIMITS}
        </p>
        {methods.length ? (
          <p className={QUIET} data-testid="research-methods">
            {methods.join(" · ")}
          </p>
        ) : null}
      </header>
      {body.checkNotice ? (
        <p className={`${CARD} text-sm font-semibold`} data-testid="research-check-notice">
          {body.checkNotice}
        </p>
      ) : null}
      {body.notice ? (
        <p className={`${CARD} text-sm font-semibold`} data-testid="research-notice">
          {body.notice}
        </p>
      ) : null}
      {body.parts.map((part, i) => (
        <PartView key={i} part={part} body={body} />
      ))}
      {body.removed ? (
        <section className={`${CARD} flex flex-col gap-4`} data-testid="research-removed">
          <h2 className={`type-card-title ${body.language === "ka" ? "keep-case" : ""}`}>{body.removed.heading}</h2>
          <div className="flex flex-col divide-y">
            {body.removed.statements.map((s) => (
              // no address of its own: a removed row of a comparison stands in its table too, under the same id
              <div key={s.id} className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0">
                {s.sentence ? <p className="text-sm font-medium">{s.sentence}</p> : null}
                <Evidence s={s} body={body} />
              </div>
            ))}
          </div>
        </section>
      ) : null}
      {body.leftOut?.statements.length ? <LeftOutList list={body.leftOut} body={body} /> : null}
    </article>
  );
}
