// The card of the owner's order of 2026-12-26 (design/OWNER-ORDER-2026-12-26.md): "Every block is a card: card fill,
// 1 px line on all four sides, radius 14, padding 20-22 px, no shadow. Gap between cards 16 px. Rows inside a card are
// parted by a 1 px line." The numbers are tokens in globals.css (--radius-panel, --card-pad, --card-pad-wide,
// --card-gap); the look is the same in both themes. Its only hook is useId, so a server or a client component can draw it.
import { useId } from "react";
import { cn } from "@/lib/utils";

/** A grid (or a column) of cards: 16 px between them. Add the columns: `${CARD_GRID} lg:grid-cols-3`. */
export const CARD_GRID = "grid gap-[var(--card-gap)]";

/** The card's own look, for an element that must be a card without this component (a link, a list item). */
export const CARD = "min-w-0 rounded-panel border bg-card text-card-foreground shadow-none p-[var(--card-pad)] sm:p-[var(--card-pad-wide)]";

/** Rows inside a card: one under another, parted by a 1 px line, none above the first or below the last. */
export const CARD_ROWS = "flex flex-col divide-y divide-[var(--rule)] [&>*]:py-3 [&>*:first-child]:pt-0 [&>*:last-child]:pb-0";

export function CardBlock({
  title,
  label,
  action,
  rows = false,
  className,
  children,
  ...rest
}: {
  /** the card's title (16/600), an h2 that also names the card */
  title?: string;
  /** a name for a card without a visible title */
  label?: string;
  /** stands at the right of the title: a link, a small control */
  action?: React.ReactNode;
  /** the children are rows parted by a 1 px line */
  rows?: boolean;
  className?: string;
  children: React.ReactNode;
  "data-testid"?: string;
}) {
  const titleId = useId();
  const body = rows ? (
    <div data-testid="card-rows" className={CARD_ROWS}>
      {children}
    </div>
  ) : (
    children
  );
  // the head is drawn for a title or an action: an action without a title stands alone at the right
  const head =
    title || action ? (
      <div className={cn("mb-3 flex items-baseline gap-3", title ? "justify-between" : "justify-end")}>
        {title ? (
          <h2 id={titleId} className="type-card-title min-w-0">
            {title}
          </h2>
        ) : null}
        {action ? <div className="type-meta shrink-0 text-ink-2">{action}</div> : null}
      </div>
    ) : null;
  // a named card is a region a screen reader can jump to; an unnamed one is a plain box
  if (title || label) {
    return (
      <section aria-labelledby={title ? titleId : undefined} aria-label={title ? undefined : label} className={cn(CARD, className)} {...rest}>
        {head}
        {body}
      </section>
    );
  }
  return (
    <div className={cn(CARD, className)} {...rest}>
      {body}
    </div>
  );
}
