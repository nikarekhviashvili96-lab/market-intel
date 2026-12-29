// The owner's reports and requests, newest first, as the newsletter's small cards (SPEC-0025 REQ-2501, REQ-2517): the
// mode, "Country — topic", the first sentence, the day — or "Refused" with its reason, "Not run yet" with the request's
// id, or that a report has the first form. Under each card its Start and Delete (T8), outside the card, which is one link. `cards` null: they could not be
// read. Every stored string is a text node.
import IssueCard, { CARD_GRID } from "@/app/components/issues/IssueCard";
import ResearchActions from "./ResearchActions";
import type { Card } from "@/lib/research";

export default function ResearchList({ cards }: { cards: Card[] | null }) {
  if (!cards?.length) {
    return (
      <p className="rounded-panel bg-soft px-4 py-10 text-center text-sm text-ink-2" data-testid="research-empty">
        {cards ? "No report yet" : "No report can be shown: the stored reports could not be read."}
      </p>
    );
  }
  return (
    <ul className={CARD_GRID} data-testid="research-list">
      {cards.map(({ key, reported, ...card }) => (
        <li key={key} className="flex min-w-0 flex-col gap-1.5">
          <div className="flex-1">
            <IssueCard {...card} />
          </div>
          <ResearchActions request={key} title={card.title} reported={reported} />
        </li>
      ))}
    </ul>
  );
}
