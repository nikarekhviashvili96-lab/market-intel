// One stored Weekly letter (SPEC-0020 REQ-2002, AC-2009, AC-2018): the title, the week and "Draft"; Part one — Investment,
// connected paragraphs, each with the source of its cause; Part two — AI, each item ending with "What is practical"; then
// the lines code wrote: what is not in this issue, and what could not be read. An absent part has no heading.
// Everything stored is a text node, and every source opens in a new tab, as on the regulatory issue's page (IssueView.tsx).
//
// Print (A4, one or two pages): the site's header, menu and buttons are hidden, and globals.css gives the light tokens to
// a page that holds `data-letter`, whatever theme the screen has.
import Link from "next/link";
import PrintButton from "@/app/portfolio/analytics/factsheet/PrintButton";
import { Badge } from "@/components/ui/badge";
import { issueStarted, SOURCE_LINK } from "@/lib/issue-look";
import { ISSUE_PLACES } from "@/lib/issues";
import { weeklyMinutes, type SourceLine, type WeeklyItem, type WeeklyRow } from "@/lib/weekly-issue";

const PRINT_CSS = `
@media print {
  @page { size: A4; margin: 14mm; }
  body > header, nav, footer { display: none !important; }
  body { background: var(--bg) !important; }
  [data-letter] { zoom: 0.8; max-width: none !important; gap: 16px !important; }
  [data-letter] article, [data-letter] li { break-inside: avoid; }
  [data-letter] h2, [data-letter] h3 { break-after: avoid; }
}`;

const QUIET = "text-xs text-muted-foreground";
const TEXT = "text-base leading-relaxed break-words";

function Outside({ href, children }: { href: string | null; children: string }) {
  return href ? (
    <a href={href} {...SOURCE_LINK} className="text-primary underline underline-offset-2">
      {children}
    </a>
  ) : (
    <span>{children}</span>
  );
}

function Source({ line }: { line: SourceLine | null }) {
  return line ? (
    <p className={`${QUIET} break-words`} data-testid="weekly-source">
      <Outside href={line.href}>{line.text}</Outside>
    </p>
  ) : null;
}

function AiItem({ item }: { item: WeeklyItem }) {
  return (
    <article className="flex flex-col gap-1.5" data-testid="weekly-ai-item">
      {item.addedByYou ? (
        <Badge variant="outline" className="w-fit font-normal text-muted-foreground">
          Added by you
        </Badge>
      ) : null}
      <p className={TEXT}>
        <strong className="font-semibold">{item.opening}</strong> {item.text}
      </p>
      {/* the source stands before the last line: every item ends with "What is practical" (AC-2009) */}
      <Source line={item.source} />
      {item.practical ? (
        <p className={TEXT} data-testid="weekly-practical">
          <span className="font-semibold">What is practical: </span>
          {item.practical}
        </p>
      ) : null}
    </article>
  );
}

export default function WeeklyIssueView({ issue }: { issue: WeeklyRow }) {
  const { path, scheduled } = ISSUE_PLACES.weekly;
  const { body } = issue;
  const facts = [issueStarted(issue, scheduled), `${weeklyMinutes(body)} min read`].filter((f) => f !== null);
  return (
    <article className="flex max-w-[760px] flex-col gap-7" data-letter data-testid="weekly-issue">
      <style>{PRINT_CSS}</style>
      <header className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
          <Link href={path} className="inline-flex min-h-11 items-center text-sm text-primary underline underline-offset-2 sm:min-h-0">
            All letters
          </Link>
          <PrintButton />
        </div>
        <h1 className="font-serif text-[28px] leading-tight font-semibold break-words sm:text-[40px] dark:text-accent">{issue.title}</h1>
        {body.week ? (
          <p className="font-serif text-[19px] break-words text-ink-2" data-testid="weekly-week">
            {body.week}
          </p>
        ) : null}
        <p className={QUIET} data-testid="issue-facts">
          <span data-testid="issue-draft">Draft</span>
          {facts.map((fact) => ` · ${fact}`)}
        </p>
      </header>
      {body.market.length ? (
        <section className="flex flex-col gap-4" data-testid="weekly-part-one">
          <h2 className="section-title">Part one — Investment</h2>
          <h3 className="font-serif text-[19px] leading-snug font-semibold">The week in the markets</h3>
          {body.market.map((p, i) => (
            <div key={i} className="flex flex-col gap-1" data-testid="weekly-paragraph">
              <p className={TEXT}>{p.text}</p>
              <Source line={p.source} />
            </div>
          ))}
        </section>
      ) : null}
      {body.ai.length ? (
        <section className="flex flex-col gap-5" data-testid="weekly-part-two">
          <h2 className="section-title">Part two — AI</h2>
          {body.ai.map((item, i) => (
            <AiItem key={i} item={item} />
          ))}
        </section>
      ) : null}
      {body.notInThisIssue.length ? (
        <section className="flex flex-col gap-2" data-testid="weekly-not-in">
          <h2 className="text-sm font-semibold">Not in this issue</h2>
          <ul className={`${QUIET} flex flex-col gap-1`}>
            {body.notInThisIssue.map((line, i) => (
              <li key={i} className="break-words">
                {line}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {body.unread.length ? (
        <section className="flex flex-col gap-2" data-testid="weekly-unread">
          <h2 className="text-sm font-semibold">Could not be read</h2>
          <ul className={`${QUIET} flex flex-col gap-1.5`}>
            {body.unread.map((u, i) => (
              <li key={i} className="break-words">
                <Outside href={u.href}>{u.title}</Outside>
                {[u.publisher, u.date].filter(Boolean).map((part) => ` · ${part}`)}
                {u.words ? ` — ${u.words}` : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </article>
  );
}
