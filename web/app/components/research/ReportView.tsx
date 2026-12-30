// One stored Research report as a reader gets it (the owner's orders of 2026-12-28, points 2 and 3, and 2026-12-29, point 6;
// PLAN-0016, deviations): the title and the date, on a partial report what is missing and why, how many main questions are answered and which are not, "In short" as one paragraph, "At a glance", the sections, on some partial
// reports the statements that stand in no text (the owner's order of 2026-12-30), the sources, and
// at the very end what is not covered. Nothing about how it was made. It is one sheet with the text in a column of a
// comfortable width; on a wide screen the list of its sections stands beside it, on a narrow one it is a button on top
// (SectionList.tsx). It has the newsletter's paper (`data-issue` in globals.css); the paper prints a source's title without
// its address (`data-quiet-links`).
//
// Everything here came from storage, most of it from a model and from other sites: all of it is a text node, and the only
// addresses are the ones safeLink let through. Every link to a source opens in a new tab (lib/issue-look.ts SOURCE_LINK).
import Link from "next/link";
import { Title } from "@/app/components/issues/IssueView";
import SavePdfButton from "@/app/components/issues/SavePdfButton";
import ScrollHint from "@/app/components/ScrollHint";
import { Badge } from "@/components/ui/badge";
import { keepCase } from "@/lib/keep-case";
import { dayOf, PARTIAL, partialLine, requestTitle, RESEARCH_PATH, type Block, type Cite, type Found, type Partial, type Report, type Sentence, type Source } from "@/lib/research";
import Cites, { EvidenceFrame } from "./Cites";
import SectionList from "./SectionList";

const TITLE = "text-[19px] leading-snug font-bold tracking-[-0.01em] break-words sm:text-[21px]";
/** 65 to 75 characters a line on a computer. */
const TEXT = "max-w-[620px] text-base leading-[1.65] break-words sm:text-[17px]";
/** What a jump to a section leaves above it: the site's header, and on a narrow screen the button of the sections. */
const PART = "flex min-w-0 scroll-mt-32 flex-col gap-3 lg:scroll-mt-24";

function Said({ sentence }: { sentence: Pick<Sentence, "text" | "cites"> }) {
  const last = sentence.text.lastIndexOf(" ") + 1;
  return (
    <>
      {sentence.text.slice(0, last)}
      <Cites cites={sentence.cites} word={sentence.text.slice(last)} />
    </>
  );
}

function Paragraph({ sentences }: { sentences: Sentence[] }) {
  return (
    <p className={TEXT}>
      {sentences.map((sentence, i) => (
        <span key={i}>
          {i ? " " : null}
          <Said sentence={sentence} />
        </span>
      ))}
    </p>
  );
}

/** Three to five columns do not fit a phone: the table keeps a readable width and scrolls inside its own frame. */
const WIDTH: Record<number, string> = { 2: "", 3: "min-w-[440px]", 4: "min-w-[600px]", 5: "min-w-[720px]" };

/** The numbers of a row stand at the end of its last cell. */
function Table({ label, columns, rows }: { label: string; columns: string[]; rows: { cells: string[]; cites: Cite[] }[] }) {
  return (
    <ScrollHint className="rounded-ctl border">
      <table aria-label={label} className={`w-full text-left text-sm print:min-w-0 ${WIDTH[columns.length]}`}>
        <thead className="border-b bg-soft text-xs text-muted-foreground">
          <tr>
            {columns.map((column, i) => (
              <th key={i} scope="col" className="px-3 py-2 font-semibold break-words sm:px-4">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        {/* running text, not columns of figures: a table's own figures would widen every "." and "," */}
        <tbody className="leading-snug normal-nums">
          {rows.map((row, r) => (
            <tr key={r} className="border-b align-top last:border-b-0">
              {row.cells.map((cell, i) =>
                i === 0 ? (
                  <th key={i} scope="row" className={`px-3 py-3 font-semibold break-words sm:px-4 ${columns.length === 2 ? "w-[36%]" : ""}`}>
                    {cell}
                  </th>
                ) : (
                  <td key={i} className="px-3 py-3 break-words sm:px-4">
                    {i === row.cells.length - 1 ? <Said sentence={{ text: cell, cites: row.cites }} /> : cell}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollHint>
  );
}

const BlockView = ({ block, heading }: { block: Block; heading: string }) =>
  block.kind === "table" ? <Table label={heading} columns={block.columns} rows={block.rows} /> : <Paragraph sentences={block.sentences} />;

/** One plain line for each thing that is missing, then how many main questions are answered and the names of the others. */
function PartialNote({ partial }: { partial: Partial }) {
  const count = `${partialLine(partial)}${partial.open.length ? " Not answered:" : ""}`;
  const [first, ...more] = [...partial.why, count];
  return (
    <div className="mt-2 flex max-w-[620px] flex-col gap-1.5 rounded-ctl border bg-soft px-4 py-3 text-sm leading-snug" data-testid="research-partial">
      <p>
        <strong>{PARTIAL}:</strong> {first}
      </p>
      {more.map((line, i) => (
        <p key={i}>{line}</p>
      ))}
      {partial.open.length ? (
        <ul className="flex list-disc flex-col gap-0.5 pl-5">
          {partial.open.map((name, i) => (
            <li key={i} className="break-words">
              {name}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Statements without a text around them: by question, each with its own sources under it, and "Not reviewed" at each that no
 *  reviewer looked at. */
function PlainList({ groups, sources }: { groups: Found[]; sources: Source[] }) {
  return groups.map((group, g) => (
    <div key={g} className="flex flex-col gap-3" data-testid="research-found-question">
      <h3 className={`max-w-[620px] text-base leading-snug font-semibold break-words ${keepCase(group.question)}`}>{group.question}</h3>
      <ul className="flex max-w-[620px] flex-col divide-y border-y">
        {group.statements.map((s, i) => (
          <li key={i} className="flex flex-col gap-1.5 py-3" data-testid="research-statement">
            {s.notReviewed ? (
              <Badge variant="warn" data-testid="research-not-reviewed">
                Not reviewed
              </Badge>
            ) : null}
            <p className="text-base leading-relaxed break-words">
              <Said sentence={s} />
            </p>
            {s.cites.map((cite) => {
              const source = sources.find((x) => x.number === cite.source);
              return source ? (
                <p key={cite.source} className="text-xs leading-snug break-words text-muted-foreground">
                  {source.number} <Title title={source.title} href={source.href} /> · {[source.publisher, source.date].filter((x) => x !== null).join(" · ")}
                </p>
              ) : null;
            })}
          </li>
        ))}
      </ul>
    </div>
  ));
}

export default function ReportView({ report, children }: { report: Report; children?: React.ReactNode }) {
  const { body, request } = report;
  const day = dayOf(report.createdAt);
  const hasText = body.inShort.length > 0 || body.sections.length > 0;
  const plainHeading = hasText ? "Found, but not reviewed" : "What was found";
  const parts = [
    ...(body.inShort.length ? [{ id: "in-short", label: "In short" }] : []),
    ...(body.glance.length ? [{ id: "at-a-glance", label: "At a glance" }] : []),
    ...body.sections.map((section, i) => ({ id: `section-${i + 1}`, label: section.heading })),
    ...(body.plain.length ? [{ id: "found", label: plainHeading }] : []),
    { id: "sources", label: "Sources" },
  ];
  return (
    <EvidenceFrame sources={body.sources} passages={body.passages}>
      <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_240px] lg:items-start lg:gap-x-10 print:block">
        <div className="flex flex-wrap items-center justify-between gap-2 lg:col-span-2 print:hidden">
          <Link href={RESEARCH_PATH} className="inline-flex min-h-11 w-fit items-center text-sm text-primary underline underline-offset-2 sm:min-h-0">
            All reports
          </Link>
          <SavePdfButton />
        </div>
        <SectionList parts={parts} />
        <article
          className="relative flex min-w-0 flex-col gap-9 sm:rounded-panel sm:border sm:bg-card sm:p-8 lg:col-start-1 lg:row-start-2 lg:p-12 print:border-0 print:bg-transparent print:p-0"
          data-issue
          data-quiet-links
          data-testid="research-report"
          lang="en"
        >
          <header className="flex flex-col gap-1.5">
            <h1 className="type-page-title break-words">{requestTitle(request)}</h1>
            {day ? (
              <p className="text-xs text-muted-foreground" data-testid="research-date">
                {day}
              </p>
            ) : null}
            {body.partial ? <PartialNote partial={body.partial} /> : null}
          </header>
          {body.inShort.length ? (
            <section id="in-short" className={PART} data-testid="research-in-short">
              <h2 className={TITLE}>In short</h2>
              <Paragraph sentences={body.inShort} />
            </section>
          ) : null}
          {body.glance.length ? (
            <section id="at-a-glance" className={PART} data-testid="research-glance">
              <h2 className={TITLE}>At a glance</h2>
              <Table label="At a glance" columns={["Question", "Answer"]} rows={body.glance.map((line) => ({ cells: [line.question, line.answer], cites: line.cites }))} />
            </section>
          ) : null}
          {body.sections.map((section, i) => (
            <section key={i} id={`section-${i + 1}`} className={PART} data-testid="research-section">
              <h2 className={`${TITLE} ${keepCase(section.heading)}`}>{section.heading}</h2>
              {section.blocks.map((block, b) => (
                <BlockView key={b} block={block} heading={section.heading} />
              ))}
            </section>
          ))}
          {body.plain.length ? (
            <section id="found" className={PART} data-testid="research-found">
              <h2 className={TITLE}>{plainHeading}</h2>
              <PlainList groups={body.plain} sources={body.sources} />
            </section>
          ) : null}
          <section id="sources" className={PART} data-testid="research-sources">
            <h2 className={TITLE}>Sources</h2>
            <ul className="flex flex-col gap-3 text-sm leading-snug print:gap-0">
              {body.sources.map((source) => (
                <li key={source.number} className="flex gap-2">
                  <span className="min-w-6 shrink-0 text-muted-foreground tabular-nums">{source.number}</span>
                  <span className="min-w-0 break-words">
                    <Title title={source.title} href={source.href} />
                    <span className="block text-xs text-muted-foreground">{[source.publisher, source.date].filter((x) => x !== null).join(" · ")}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
          {body.notCovered ? (
            <p className="max-w-[620px] text-sm break-words text-ink-2" data-testid="research-not-covered">
              {body.notCovered}
            </p>
          ) : null}
        </article>
        {children ? <div className="lg:col-start-1 print:hidden">{children}</div> : null}
      </div>
    </EvidenceFrame>
  );
}
