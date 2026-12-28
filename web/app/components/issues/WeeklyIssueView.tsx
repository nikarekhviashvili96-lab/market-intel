// One stored Weekly letter (SPEC-0020 REQ-2002, AC-2009, AC-2018): the title, the week and "Draft"; Part one — Investment,
// connected paragraphs, each with the source of its cause; Part two — AI, each item ending with "What is practical"; then
// the lines code wrote: what is not in this issue, and what could not be read. An absent part has no heading.
// Everything stored is a text node, and every source opens in a new tab, as on the regulatory issue's page (IssueView.tsx).
//
// Print (A4, one or two pages): the site's header, menu and buttons are hidden, and globals.css gives the light tokens to
// a page that holds `data-letter`, whatever theme the screen has. The sizes below keep the longest letter the guard lets
// through on two pages with room to spare, in a wider font too: a source runs on after its text, and "Could not be read"
// stands in two columns.
import Link from "next/link";
import PrintButton from "@/app/portfolio/analytics/factsheet/PrintButton";
import { Badge } from "@/components/ui/badge";
import { issueStarted, SOURCE_LINK } from "@/lib/issue-look";
import { ISSUE_PLACES } from "@/lib/issues";
import { PORTFOLIO_HEADING, weeklyMinutes, type PortfolioSection, type SourceLine, type WeeklyItem, type WeeklyRow } from "@/lib/weekly-issue";
import { isOwnPeriod } from "@/lib/weekly-own-dates";

const PRINT_CSS = `
@media print {
  @page { size: A4; margin: 12mm; }
  body > header, nav, footer { display: none !important; }
  body { background: var(--bg) !important; }
  [data-letter] { max-width: none !important; gap: 10px !important; }
  [data-letter] article, [data-letter] li { break-inside: avoid; }
  [data-letter] h2, [data-letter] h3 { break-after: avoid; }
  [data-letter] section { gap: 6px; padding: 0 !important; border: 0 !important; background: transparent !important; }
  [data-letter] > header { gap: 1px; }
  [data-letter] h1 { font-size: 18pt; }
  [data-letter] h2 { font-size: 11pt; }
  [data-letter] h2[data-part-title] { font-size: 13pt; }
  [data-letter] h3, [data-letter] [data-testid="weekly-week"] { font-size: 11pt; }
  [data-letter] p, [data-letter] li { line-height: 1.35; }
  [data-letter] section p { font-size: 9.6pt; }
  [data-letter] li, [data-letter] [data-testid="issue-facts"], [data-letter] [data-testid="weekly-source"] { font-size: 8pt; }
  [data-letter] [data-testid="weekly-paragraph"], [data-letter] [data-testid="weekly-ai-item"] { display: block; font-size: 9.6pt; line-height: 1.35; }
  [data-letter] p:has(+ [data-testid="weekly-source"]), [data-letter] [data-testid="weekly-source"] { display: inline; }
  [data-letter] [data-testid="weekly-source"] { margin-left: 6px; }
  [data-letter] [data-testid="weekly-unread"] ul { display: block; columns: 2; column-gap: 20px; }
  [data-letter] [data-testid="weekly-unread"] li { margin-bottom: 3px; }
}`;

const QUIET = "text-xs text-muted-foreground";
const TEXT = "text-sm leading-relaxed break-words"; // body 14 (the owner's order of 2026-12-26)
/** A part of the letter on the screen: the order's card. On paper it is flat again (PRINT_CSS). */
const PART = "rounded-panel border bg-card shadow-none p-[var(--card-pad)] sm:p-[var(--card-pad-wide)] flex flex-col";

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

/** `portfolio` (SPEC-0020 REQ-2004; PLAN-0011 T8): the one sentence, or fixed line, that code puts under "Your portfolio
 *  against its benchmark" — the page's own, joined to the stored letter on the screen and on paper. It is given only on
 *  the owner's page (lib/weekly-portfolio.ts); without it the section is not there at all. */
export default function WeeklyIssueView({ issue, portfolio = null }: { issue: WeeklyRow; portfolio?: PortfolioSection | null }) {
  const { path, scheduled } = ISSUE_PLACES.weekly;
  const { body } = issue;
  const facts = [issueStarted(issue, scheduled), `${weeklyMinutes(body)} min read`].filter((f) => f !== null);
  return (
    <article className="flex max-w-[760px] flex-col gap-[var(--card-gap)]" data-letter data-testid="weekly-issue">
      <style>{PRINT_CSS}</style>
      <header className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
          <Link href={path} className="inline-flex min-h-11 items-center text-sm text-primary underline underline-offset-2 sm:min-h-0">
            All letters
          </Link>
          <PrintButton />
        </div>
        <h1 className="type-page-title break-words">{issue.title}</h1>
        {/* a letter over the owner's own dates has them in its title */}
        {body.week && !issue.title.endsWith(body.week) ? (
          <p className="text-base break-words text-ink-2" data-testid="weekly-week">
            {body.week}
          </p>
        ) : null}
        <p className={QUIET} data-testid="issue-facts">
          <span data-testid="issue-draft">Draft</span>
          {facts.map((fact) => ` · ${fact}`)}
        </p>
      </header>
      {body.market.length || portfolio ? (
        <section className={`${PART} gap-4`} data-testid="weekly-part-one">
          <h2 data-part-title className="type-card-title">Part one — Investment</h2>
          {body.market.length ? <h3 className="text-sm leading-snug font-semibold text-ink-2">{isOwnPeriod(issue) ? "The markets in this period" : "The week in the markets"}</h3> : null}
          {body.market.map((p, i) => (
            <div key={i} className="flex flex-col gap-1" data-testid="weekly-paragraph">
              <p className={TEXT}>{p.text}</p>
              <Source line={p.source} />
            </div>
          ))}
          {portfolio ? (
            <>
              <h3 className="text-sm leading-snug font-semibold text-ink-2">{PORTFOLIO_HEADING}</h3>
              {/* a plain line by code, not part of the story (ADR-0107): a text node, no link */}
              <p className={TEXT} data-testid="weekly-portfolio" data-kind={portfolio.kind}>
                {portfolio.text}
              </p>
            </>
          ) : null}
        </section>
      ) : null}
      {body.ai.length ? (
        <section className={`${PART} gap-5`} data-testid="weekly-part-two">
          <h2 data-part-title className="type-card-title">Part two — AI</h2>
          {body.ai.map((item, i) => (
            <AiItem key={i} item={item} />
          ))}
        </section>
      ) : null}
      {body.notInThisIssue.length ? (
        <section className={`${PART} gap-2`} data-testid="weekly-not-in">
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
        <section className={`${PART} gap-2`} data-testid="weekly-unread">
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
