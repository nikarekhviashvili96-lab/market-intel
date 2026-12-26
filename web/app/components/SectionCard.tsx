// The parts the pages of pull request 3 share (the owner's order of 2026-12-26, design/OWNER-ORDER-2026-12-26.md):
// a card that keeps the name and the small caption a block had before ("nothing a page shows today may be lost"), the
// tile of a key figure, and "sources go in one small line at the end of the page" — which also holds, as a small
// sentence, what the page's description said. They stand beside CardBlock, PageTitle and Figure and change none of them.
import { AccountLinks } from "./AppNav";
import { CARD } from "./CardBlock";
import { keepCase } from "@/lib/keep-case";
import { FRED_API_NOTICE, FRED_TERMS_URL, TERMS_ACCEPTANCE } from "@/lib/registry";
import { cn } from "@/lib/utils";

/** A card with its title (16/600) and a small caption under it. `label` stays the section's name, as it was. */
export function SectionCard({
  label,
  title,
  caption,
  className,
  children,
}: {
  label: string;
  title: string;
  caption?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={label} className={cn(CARD, "flex h-full flex-col gap-3", className)}>
      <div className="flex flex-col gap-1">
        <h2 className={`type-card-title ${keepCase(title)}`}>{title}</h2>
        {caption ? <div className="type-meta text-ink-2">{caption}</div> : null}
      </div>
      {/* on a phone the body keeps the width it had before the cards (8 px from the card's edge): a table or a chart
          that fitted 375 px still fits, and the page never scrolls sideways (SPEC-0016 REQ-1617) */}
      <div className="min-w-0 max-sm:-mx-3">{children}</div>
    </section>
  );
}

/** A table that runs from edge to edge of its card, with a 1 px line above and below: the card's full width, so the
 *  ten columns of the holdings fit at 1440 px as they did. */
export const CARD_BLEED = "-mx-[var(--card-pad)] overflow-hidden border-y sm:-mx-[var(--card-pad-wide)]";

/** A key figure's tile: a card of its own. The figure is 30/600; on a phone, two by two, it is 17 px so that an
 *  amount in the millions never wraps or leaves its card (SPEC-0016 REQ-1617). */
export const KPI_TILE = cn(CARD, "flex flex-col gap-1");
export const KPI_GRID = "grid grid-cols-2 gap-[var(--card-gap)]";
export const KPI_LABEL = "type-meta font-semibold text-ink-2";
export const KPI_VALUE = "text-[17px] leading-tight font-semibold whitespace-nowrap tabular-nums sm:type-figure";

/** A message that stands where a page's data would: a card. `note` is what the page's description said — a reader who
 *  is shown only this message (no role yet, not the owner) could read that sentence before, and still can. */
export function MessageCard({ note, account = false, children, ...rest }: { note?: string; /** the account's links under the message */ account?: boolean; children: React.ReactNode; "data-testid"?: string }) {
  return (
    <>
      <div className={cn(CARD, "type-body flex flex-col gap-2")} {...rest}>
        {children}
        {account ? <AccountLinks /> : null}
      </div>
      {note ? (
        <p className="type-meta text-ink-3" data-testid="page-note">
          {note}
        </p>
      ) : null}
    </>
  );
}

/** "Your account does not have access yet", as a card, for a page whose frame is already on screen. */
export function NoAccessCard({ note }: { note?: string }) {
  return (
    <MessageCard note={note} account data-testid="no-access">
      <p>Your account does not have access yet. Please ask the site owner.</p>
    </MessageCard>
  );
}

/** The credit lines in one small line at the end of the page; FRED's notice and terms only where FRED data is shown. */
export function SourcesLine({ credits, fred, note }: { credits: string[]; fred: boolean; /** what the page's description said */ note?: string }) {
  return (
    <footer className="type-meta flex flex-col gap-2 text-ink-3 sm:flex-row sm:items-start sm:justify-between">
      <div data-testid="sources" className="max-w-3xl [&>p]:mr-1.5 [&>p]:inline">
        {note ? <p data-testid="page-note">{note}</p> : null}
        {credits.map((c) => (
          <p key={c}>{c}.</p>
        ))}
        {fred ? (
          <>
            <p>{FRED_API_NOTICE}</p>
            <p>
              {TERMS_ACCEPTANCE}{" "}
              <a href={FRED_TERMS_URL} className="inline-flex min-h-11 items-center text-primary underline underline-offset-2 sm:min-h-0" rel="noopener noreferrer">
                FRED Terms of Use
              </a>
              .
            </p>
          </>
        ) : null}
      </div>
      <AccountLinks />
    </footer>
  );
}
