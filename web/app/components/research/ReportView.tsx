// One stored Research report as a reader gets it (the owner's order of 2026-12-28, points 2 and 3; PLAN-0016, deviations):
// the title and the date, "In short", "At a glance", the sections, the sources, and at the very end what is not covered.
// Nothing about how it was made. It has the newsletter's frame, look and paper (components/issues/IssueView.tsx,
// `data-issue` in globals.css); the paper prints a source's title without its address (`data-quiet-links`).
//
// Everything here came from storage, most of it from a model and from other sites: all of it is a text node, and the only
// addresses are the ones safeLink let through. Every link to a source opens in a new tab (lib/issue-look.ts SOURCE_LINK).
import Link from "next/link";
import { PAD, PANEL, PANEL_TITLE, Title } from "@/app/components/issues/IssueView";
import SavePdfButton from "@/app/components/issues/SavePdfButton";
import ScrollHint from "@/app/components/ScrollHint";
import { keepCase } from "@/lib/keep-case";
import { dayOf, requestTitle, RESEARCH_PATH, type Block, type Cite, type Report, type Sentence } from "@/lib/research";
import Cites, { EvidenceFrame } from "./Cites";

const CARD = `${PANEL} ${PAD} flex min-w-0 flex-col`;

function Said({ sentence }: { sentence: Sentence }) {
  const last = sentence.text.lastIndexOf(" ") + 1;
  return (
    <>
      {sentence.text.slice(0, last)}
      <Cites cites={sentence.cites} word={sentence.text.slice(last)} />
    </>
  );
}

/** Three to five columns do not fit a phone: the table keeps a readable width and scrolls inside its own frame. */
const WIDTH: Record<number, string> = { 2: "", 3: "min-w-[440px]", 4: "min-w-[600px]", 5: "min-w-[720px]" };

function Table({ label, columns, rows }: { label: string; columns: string[]; rows: { cells: string[]; cites: Cite[] }[] }) {
  return (
    <ScrollHint className="rounded-ctl border">
      <table aria-label={label} className={`w-full text-left text-sm print:min-w-0 ${WIDTH[columns.length]}`}>
        <thead className="border-b text-xs text-muted-foreground">
          <tr>
            {[...columns, "Source"].map((column, i) => (
              <th key={i} scope="col" className="px-3 py-2 font-semibold break-words">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        {/* running text, not columns of figures: a table's own figures would widen every "." and "," */}
        <tbody className="normal-nums">
          {rows.map((row, r) => (
            <tr key={r} className="border-b align-top last:border-b-0">
              {row.cells.map((cell, i) =>
                i === 0 ? (
                  <th key={i} scope="row" className="px-3 py-3 font-semibold break-words">
                    {cell}
                  </th>
                ) : (
                  <td key={i} className="px-3 py-3 break-words">
                    {cell}
                  </td>
                ),
              )}
              <td className="w-20 min-w-20 px-3 py-3 whitespace-nowrap">
                <Cites cites={row.cites} atEnd />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollHint>
  );
}

function BlockView({ block, heading }: { block: Block; heading: string }) {
  if (block.kind === "table") return <Table label={heading} columns={block.columns} rows={block.rows} />;
  return (
    <p className="text-sm leading-relaxed break-words">
      {block.sentences.map((sentence, i) => (
        <span key={i}>
          {i ? " " : null}
          <Said sentence={sentence} />
        </span>
      ))}
    </p>
  );
}

export default function ReportView({ report }: { report: Report }) {
  const { body, request } = report;
  const day = dayOf(report.createdAt);
  return (
    <EvidenceFrame sources={body.sources} passages={body.passages}>
      <article className="relative flex max-w-[800px] flex-col gap-[var(--card-gap)]" data-issue data-quiet-links data-testid="research-report" lang="en">
        <header className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
            <Link href={RESEARCH_PATH} className="inline-flex min-h-11 w-fit items-center text-sm text-primary underline underline-offset-2 sm:min-h-0">
              All reports
            </Link>
            <SavePdfButton />
          </div>
          <h1 className="type-page-title break-words">{requestTitle(request)}</h1>
          {day ? (
            <p className="text-xs text-muted-foreground" data-testid="research-date">
              {day}
            </p>
          ) : null}
        </header>
        {body.inShort.length ? (
          <section className={`${CARD} gap-1`} data-testid="research-in-short">
            <h2 className={PANEL_TITLE}>In short</h2>
            <ul className="flex flex-col divide-y text-sm leading-relaxed">
              {body.inShort.map((sentence, i) => (
                <li key={i} className="py-2.5 break-words last:pb-0">
                  <Said sentence={sentence} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {body.glance.length ? (
          <section className={`${CARD} gap-3`} data-testid="research-glance">
            <h2 className={PANEL_TITLE}>At a glance</h2>
            <Table label="At a glance" columns={["Question", "Answer"]} rows={body.glance.map((line) => ({ cells: [line.question, line.answer], cites: line.cites }))} />
          </section>
        ) : null}
        {body.sections.map((section, i) => (
          <section key={i} className={`${CARD} gap-3`} data-testid="research-section">
            <h2 className={`${PANEL_TITLE} break-words ${keepCase(section.heading)}`}>{section.heading}</h2>
            {section.blocks.map((block, b) => (
              <BlockView key={b} block={block} heading={section.heading} />
            ))}
          </section>
        ))}
        <section className={`${CARD} gap-1`} data-testid="research-sources">
          <h2 className={PANEL_TITLE}>Sources</h2>
          <ul className="flex flex-col divide-y text-sm leading-relaxed">
            {body.sources.map((source) => (
              <li key={source.number} className="flex gap-2.5 py-2.5 last:pb-0">
                <span className="min-w-7 shrink-0 text-muted-foreground">[{source.number}]</span>
                <span className="min-w-0 break-words">
                  <Title title={source.title} href={source.href} />
                  <span className="block text-xs text-muted-foreground">{[source.publisher, source.date].filter((x) => x !== null).join(" · ")}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
        {body.notCovered ? (
          <p className="text-sm break-words text-ink-2" data-testid="research-not-covered">
            {body.notCovered}
          </p>
        ) : null}
      </article>
    </EvidenceFrame>
  );
}
