// The list of a kind's good issues, newest first (SPEC-0019 REQ-1901; the look: the owner's words of 2026-12-25): every
// issue is one small card, all of one size, in a grid — how it was started, its period as the title, the first point of
// "In short" on at most two lines, the stories and the minutes to read, and "Draft" as a quiet label. The whole card is
// one link to the issue's own address under the kind's place. With no issue it says so in the kind's own words. Every
// stored string is a text node (see IssueView.tsx).
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { issueHead, issueSize, issueStarted } from "@/lib/issue-look";
import { ISSUE_PLACES, periodText, type IssueRow, type MountedKind } from "@/lib/issues";

/** A regulatory issue, or an issue of another kind with what its card says. */
type Listed = IssueRow | (Omit<IssueRow, "body"> & { card: { point: string | null; facts: string[] } });

function IssueCard({ issue, kind }: { issue: Listed; kind: MountedKind }) {
  const place = ISSUE_PLACES[kind];
  const head = issueHead(issue.title, periodText(issue.periodStart, issue.periodEnd));
  const started = issueStarted(issue, place.scheduled);
  const { point, facts } = "card" in issue ? issue.card : { point: issue.body.inShort.at(0), facts: issueSize(issue.body) };
  return (
    // no label of its own: the card's text, which begins with the kind and the period, is the link's name, read once
    <Link href={`${place.path}/${issue.id}`} className="group block h-full rounded-panel" data-testid="issue-card">
      {/* no colour transition: half-way through a change of theme the text would be unreadable (as lib/nav.ts SEGMENT) */}
      <Card className="h-full gap-2 px-4 group-hover:border-[var(--ctl-border-hover)]">
        <span className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          {started ? <span data-testid="issue-card-kind">{started}</span> : null}
          {/* every stored issue is a draft until the owner has read it (REQ-1901): there is no other state */}
          <Badge variant="outline" className="ml-auto font-normal text-muted-foreground" data-testid="issue-card-draft">
            Draft
          </Badge>
        </span>
        <h2 className="font-serif text-[19px] leading-snug font-semibold break-words">{head.subtitle ?? head.title}</h2>
        {point ? (
          <p className="line-clamp-2 text-sm leading-snug break-words text-ink-2" data-testid="issue-card-point">
            {point}
          </p>
        ) : null}
        <p className="mt-auto text-xs text-muted-foreground" data-testid="issue-card-facts">
          {facts.join(" · ")}
        </p>
      </Card>
    </Link>
  );
}

export default function IssueList({ kind, issues }: { kind: MountedKind; issues: Listed[] }) {
  if (!issues.length) {
    return (
      <p className="px-2 py-10 text-center text-sm text-muted-foreground" data-testid="issues-empty">
        {ISSUE_PLACES[kind].empty}
      </p>
    );
  }
  return (
    // the site's tile columns (Page.tsx TILE_COLUMNS) without the fourth; rows of equal height make one size of card
    <ul className="grid auto-rows-fr grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3" data-testid="issues-list">
      {issues.map((issue) => (
        <li key={issue.id} className="min-w-0">
          <IssueCard issue={issue} kind={kind} />
        </li>
      ))}
    </ul>
  );
}
