// The list of a kind's good issues, newest first (SPEC-0019 REQ-1901): title, period, when it was written, how it was
// started, the focus topics if any, and "Draft"; each opens at its own address under the kind's place. With no issue
// it says so in the kind's own words. Every stored string is a text node (see IssueView.tsx).
import Link from "next/link";
import { ISSUE_PLACES, periodText, writtenText, type IssueRow, type MountedKind } from "@/lib/issues";

export default function IssueList({ kind, issues }: { kind: MountedKind; issues: IssueRow[] }) {
  const place = ISSUE_PLACES[kind];
  if (!issues.length) {
    return (
      <p className="px-2 py-10 text-center text-sm text-muted-foreground" data-testid="issues-empty">
        {place.empty}
      </p>
    );
  }
  return (
    <ol className="flex flex-col divide-y rounded-lg border bg-card" data-testid="issues-list">
      {issues.map((issue) => {
        const period = periodText(issue.periodStart, issue.periodEnd);
        const started = issue.origin === "scheduled" ? place.scheduled : issue.origin === "generated" ? "Generated" : null;
        const facts = [period, issue.createdAt ? `written ${writtenText(issue.createdAt)}` : null, started].filter((f): f is string => f !== null);
        return (
          <li key={issue.id}>
            <Link href={`${place.path}/${issue.id}`} className="flex min-h-11 flex-col gap-1 px-3 py-3 hover:bg-muted/50">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-serif text-[19px] leading-snug font-semibold">{issue.title}</span>
                <span className="rounded-md border px-1.5 text-xs font-medium">Draft</span>
              </span>
              <span className="text-xs text-muted-foreground">{facts.join(" · ")}</span>
              {issue.body.focus.length ? <span className="text-xs text-muted-foreground">Focus: {issue.body.focus.join(", ")}</span> : null}
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
