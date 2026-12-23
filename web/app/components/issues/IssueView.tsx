// One stored issue, plain (SPEC-0019 REQ-1911, AC-1907): the title, the period, "Draft", the focus topics; "In
// short"; the topics in their fixed order; "Also worth knowing"; "Could not be read"; the count line. It takes a kind,
// so the weekly letter (SPEC-0020) is shown by the same component.
//
// Everything here came from storage and is shown as a text node — React writes it out letter by letter, so stored
// markup stays text. The only addresses are the ones lib/issues.ts let through (whole https: URLs); a title whose
// link did not pass is shown without a link.
import Link from "next/link";
import { ISSUE_PLACES, itemDate, periodText, type IssueItem, type IssueRow, type MountedKind, type UnreadItem } from "@/lib/issues";

const OUTSIDE = "text-primary underline underline-offset-2";

function Title({ title, href }: { title: string; href: string | null }) {
  return href ? (
    <a href={href} rel="noopener noreferrer" className={OUTSIDE}>
      {title}
    </a>
  ) : (
    <span>{title}</span>
  );
}

/** "European Banking Authority · December 3, 2026 · From the press release" */
function Byline({ institution, date, mark }: { institution: string | null; date: string | null; mark?: string | null }) {
  const parts = [institution, date ? itemDate(date) : null].filter((p): p is string => p !== null);
  if (!parts.length && !mark) return null;
  return (
    <p className="text-xs text-muted-foreground">
      {parts.join(" · ")}
      {mark ? (
        <span data-testid="issue-mark">
          {parts.length ? " · " : ""}
          {mark}
        </span>
      ) : null}
    </p>
  );
}

function ReadItem({ item }: { item: IssueItem }) {
  return (
    <article className="flex flex-col gap-1.5" data-testid="issue-item">
      <Byline institution={item.institution} date={item.date} mark={item.mark} />
      <h3 className="font-serif text-[19px] leading-snug font-semibold">
        {item.star ? (
          <span data-testid="issue-star" aria-label="Starred" title="Starred" className="mr-1.5 text-accent">
            ★
          </span>
        ) : null}
        <Title title={item.title} href={item.href} />
      </h3>
      {item.summary ? <p className="text-sm leading-relaxed">{item.summary}</p> : null}
      {item.why ? (
        <p className="text-sm leading-relaxed">
          <span className="font-semibold">Why it matters: </span>
          {item.why}
        </p>
      ) : null}
    </article>
  );
}

function Unread({ item }: { item: UnreadItem }) {
  return (
    <li className="flex flex-col gap-1" data-testid="issue-unread">
      <Byline institution={item.institution} date={item.date} />
      <p className="text-sm font-medium">
        <Title title={item.title} href={item.href} />
      </p>
      {item.words ? <p className="text-sm text-muted-foreground">{item.words}</p> : null}
    </li>
  );
}

function Part({ title, testId, children }: { title: string; testId: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4 border-t pt-5" data-testid={testId}>
      <h2 className="section-title">{title}</h2>
      {children}
    </section>
  );
}

/** "Sources read: 12 · not read: 2", and the sources that may not be summarised when there are any. */
function countLine(c: NonNullable<IssueRow["body"]["counts"]>): string {
  return `Sources read: ${c.read} · not read: ${c.notRead}${c.withheld ? ` · not summarised: ${c.withheld}` : ""}`;
}

export default function IssueView({ kind, issue }: { kind: MountedKind; issue: IssueRow }) {
  const place = ISSUE_PLACES[kind];
  const { body } = issue;
  const period = periodText(issue.periodStart, issue.periodEnd);
  return (
    <article className="flex max-w-3xl flex-col gap-6" data-testid="issue">
      <header className="flex flex-col gap-2">
        <Link href={place.path} className="w-fit text-sm text-primary underline underline-offset-2">
          All issues
        </Link>
        <h1 className="font-serif text-[28px] leading-tight font-semibold sm:text-[36px] dark:text-accent">{issue.title}</h1>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          {period ? <span data-testid="issue-period">{period}</span> : null}
          <span data-testid="issue-draft" className="rounded-md border px-1.5 text-xs font-medium text-foreground">Draft</span>
        </p>
        {body.focus.length ? (
          <p className="text-sm text-muted-foreground" data-testid="issue-focus">
            Focus: {body.focus.join(", ")}
          </p>
        ) : null}
      </header>
      {body.inShort.length ? (
        <Part title="In short" testId="issue-in-short">
          <ul className="flex list-disc flex-col gap-2 pl-5 text-sm leading-relaxed">
            {body.inShort.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </Part>
      ) : null}
      {body.topics.map((t) => (
        <Part key={t.topic} title={t.name} testId={`issue-topic-${t.topic}`}>
          {t.items.map((item, i) => (
            <ReadItem key={i} item={item} />
          ))}
        </Part>
      ))}
      {body.also.length ? (
        <Part title="Also worth knowing" testId="issue-also">
          {body.also.map((item, i) => (
            <ReadItem key={i} item={item} />
          ))}
        </Part>
      ) : null}
      {body.unread.length ? (
        <Part title="Could not be read" testId="issue-unread-list">
          <ul className="flex flex-col gap-4">
            {body.unread.map((item, i) => (
              <Unread key={i} item={item} />
            ))}
          </ul>
        </Part>
      ) : null}
      {body.counts ? (
        <p className="border-t pt-4 text-xs text-muted-foreground" data-testid="issue-counts">
          {countLine(body.counts)}
        </p>
      ) : null}
    </article>
  );
}
