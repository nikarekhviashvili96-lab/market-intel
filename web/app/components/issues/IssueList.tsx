// The list of a kind's good issues, newest first (SPEC-0019 REQ-1901; the look: PLAN-0006 T20, point 7): the newest
// issue large, in a flat panel — its name, its period, the quiet line and its "In short"; the older ones below as
// compact rows. Each opens at its own address under the kind's place. With no issue it says so in the kind's own
// words. Every stored string is a text node (see IssueView.tsx).
import Link from "next/link";
import { issueFacts, issueHead } from "@/lib/issue-look";
import { ISSUE_PLACES, periodText, writtenText, type IssueRow, type MountedKind } from "@/lib/issues";

/** "Draft · Monthly · 5 stories · 3 min read · written December 23, 2026, 16:40 Tbilisi" */
function facts(issue: IssueRow, scheduled: string): string {
  return ["Draft", ...issueFacts(issue, scheduled), issue.createdAt ? `written ${writtenText(issue.createdAt)}` : null].filter((f): f is string => f !== null).join(" · ");
}

function Newest({ issue, kind }: { issue: IssueRow; kind: MountedKind }) {
  const place = ISSUE_PLACES[kind];
  const period = periodText(issue.periodStart, issue.periodEnd);
  const head = issueHead(issue.title, period);
  return (
    <article className="flex flex-col gap-3 rounded-panel border bg-card px-4 py-4 sm:px-6 sm:py-5" data-testid="issue-newest">
      <header className="flex flex-col gap-1">
        <h2 className="font-serif text-[28px] leading-tight font-semibold break-words sm:text-[34px] dark:text-accent">
          <Link href={`${place.path}/${issue.id}`} className="hover:underline hover:underline-offset-4">
            {head.title}
          </Link>
        </h2>
        {head.subtitle ? <p className="font-serif text-[19px] break-words text-ink-2">{head.subtitle}</p> : null}
        <p className="text-xs break-words text-muted-foreground">{facts(issue, place.scheduled)}</p>
        {period && period !== head.subtitle ? <p className="text-xs text-muted-foreground">{period}</p> : null}
        {issue.body.focus.length ? <p className="text-xs break-words text-muted-foreground">Focus: {issue.body.focus.join(", ")}</p> : null}
      </header>
      {issue.body.inShort.length ? (
        <section className="flex flex-col" data-testid="issue-newest-in-short">
          <h3 className="text-xs font-semibold text-muted-foreground">In short</h3>
          <ul className="flex flex-col divide-y text-sm leading-relaxed">
            {issue.body.inShort.map((line, i) => (
              <li key={i} className="py-2.5 break-words">
                {line}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <Link href={`${place.path}/${issue.id}`} className="inline-flex min-h-11 w-fit items-center text-sm font-semibold text-primary underline underline-offset-2 sm:min-h-0" data-testid="issue-newest-open">
        Read the issue
      </Link>
    </article>
  );
}

export default function IssueList({ kind, issues }: { kind: MountedKind; issues: IssueRow[] }) {
  const place = ISSUE_PLACES[kind];
  if (!issues.length) {
    return (
      <p className="px-2 py-10 text-center text-sm text-muted-foreground" data-testid="issues-empty">
        {place.empty}
      </p>
    );
  }
  const [newest, ...older] = issues;
  return (
    <div className="flex max-w-[960px] flex-col gap-7" data-testid="issues-list">
      <Newest issue={newest} kind={kind} />
      {older.length ? (
        <section className="flex flex-col gap-3" data-testid="issues-older">
          <h2 className="section-title">Earlier issues</h2>
          <ol className="flex flex-col divide-y border-b">
            {older.map((issue) => {
              const period = periodText(issue.periodStart, issue.periodEnd);
              const head = issueHead(issue.title, period);
              return (
                <li key={issue.id}>
                  <Link href={`${place.path}/${issue.id}`} className="flex min-h-11 flex-col justify-center gap-x-4 gap-y-0.5 px-1 py-2 hover:bg-hover sm:flex-row sm:items-baseline sm:justify-between">
                    <span className="min-w-0 text-sm font-semibold break-words">{head.subtitle ? `${head.title} — ${head.subtitle}` : head.title}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{facts(issue, place.scheduled)}</span>
                  </Link>
                </li>
              );
            })}
          </ol>
        </section>
      ) : null}
    </div>
  );
}
