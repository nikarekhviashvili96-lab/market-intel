// The list of a kind's good issues, newest first (SPEC-0019 REQ-1901; the look: the owner's words of 2026-12-25): every
// issue is one small card, all of one size, in a grid — how it was started, its period as the title, the first point of
// "In short" on at most two lines, the stories and the minutes to read, and "Draft" as a quiet label. The whole card is
// one link to the issue's own address under the kind's place (IssueCard.tsx). With no issue it says so in the kind's own
// words. Every stored string is a text node (see IssueView.tsx).
import IssueCard, { CARD_GRID } from "@/app/components/issues/IssueCard";
import { issueHead, issueSize, issueStarted } from "@/lib/issue-look";
import { ISSUE_PLACES, periodText, type IssueRow, type MountedKind } from "@/lib/issues";

/** A regulatory issue, or an issue of another kind with what its card says. */
type Listed = IssueRow | (Omit<IssueRow, "body"> & { card: { point: string | null; facts: string[] } });

function cardOf(issue: Listed, kind: MountedKind) {
  const place = ISSUE_PLACES[kind];
  const head = issueHead(issue.title, periodText(issue.periodStart, issue.periodEnd));
  const { point, facts } = "card" in issue ? issue.card : { point: issue.body.inShort.at(0), facts: issueSize(issue.body) };
  // every stored issue is a draft until the owner has read it (REQ-1901): there is no other state
  return { href: `${place.path}/${issue.id}`, label: issueStarted(issue, place.scheduled), state: "Draft", title: head.subtitle ?? head.title, point, facts };
}

export default function IssueList({ kind, issues }: { kind: MountedKind; issues: Listed[] }) {
  if (!issues.length) {
    return (
      <p className="rounded-panel bg-soft px-4 py-10 text-center text-sm text-ink-2" data-testid="issues-empty">
        {ISSUE_PLACES[kind].empty}
      </p>
    );
  }
  return (
    <ul className={CARD_GRID} data-testid="issues-list">
      {issues.map((issue) => (
        <li key={issue.id} className="min-w-0">
          <IssueCard {...cardOf(issue, kind)} />
        </li>
      ))}
    </ul>
  );
}
