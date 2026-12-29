// The site's one small card for a stored text (the owner's words of 2026-12-25; SPEC-0025 REQ-2501: "one component, not
// a second design"): a quiet label and a state on top, the title, one point on at most two lines, the facts at the
// bottom. The newsletter, the Weekly letter and Research draw it; the whole card is one link when it has an address.
// Every string is a text node (see IssueView.tsx).
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

/** The grid the cards stand in: the site's tile columns (Page.tsx TILE_COLUMNS) without the fourth; rows of equal
 *  height make one size of card. */
export const CARD_GRID = "grid auto-rows-fr grid-cols-1 gap-[var(--card-gap)] md:grid-cols-2 lg:grid-cols-3";

type Props = {
  /** null: there is nothing to open, and the card is no link. */
  href: string | null;
  label: React.ReactNode;
  /** The quiet word on the right: "Draft", "Refused"; null for none. */
  state: string | null;
  title: string;
  point: string | null | undefined;
  facts: string[];
  /** Room for a point that is one whole sentence: four lines in the place of two. */
  roomy?: boolean;
};

export default function IssueCard({ href, label, state, title, point, facts, roomy = false }: Props) {
  // no colour transition: half-way through a change of theme the text would be unreadable (as lib/nav.ts SEGMENT)
  const card = (
    <Card className="h-full gap-2 p-[var(--card-pad)] shadow-none group-hover:border-[var(--ctl-border-hover)] sm:p-[var(--card-pad-wide)]">
      <span className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        {label ? <span data-testid="issue-card-kind">{label}</span> : null}
        {state ? (
          <Badge variant="outline" className="ml-auto font-normal text-muted-foreground" data-testid="issue-card-draft">
            {state}
          </Badge>
        ) : null}
      </span>
      <h2 className="type-card-title break-words">{title}</h2>
      {point ? (
        <p className={`${roomy ? "line-clamp-4" : "line-clamp-2"} text-sm leading-snug break-words text-ink-2`} data-testid="issue-card-point">
          {point}
        </p>
      ) : null}
      <p className="mt-auto text-xs text-muted-foreground" data-testid="issue-card-facts">
        {facts.join(" · ")}
      </p>
    </Card>
  );
  // no label of its own: the card's text, which begins with the kind and the period, is the link's name, read once
  return href ? (
    <Link href={href} className="group block h-full rounded-panel" data-testid="issue-card">
      {card}
    </Link>
  ) : (
    <div className="h-full" data-testid="issue-card">
      {card}
    </div>
  );
}
