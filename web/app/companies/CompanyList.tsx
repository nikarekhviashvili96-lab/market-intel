// The list of companies (SPEC-0026 REQ-2625; the owner's orders of 2026-12-30): the overview of those on the site, and under it what is
// still open — one asked for and not read yet, a ticker the SEC does not know, a reading that failed and why.
// The box to add one stands above it (AddCompany.tsx).
import { CARD } from "@/app/components/CardBlock";
import { TickerLogo } from "@/app/components/Logo";
import type { Overview } from "@/lib/companies/build-overview";
import { cn } from "@/lib/utils";
import OverviewTable from "./OverviewTable";

/** `overview` null: the stored rows could not be read. */
export default function CompanyList({ overview }: { overview: Overview | null }) {
  if (!overview || (!overview.rows.length && !overview.open.length)) {
    return (
      <p className={cn(CARD, "type-body text-center text-ink-2")} data-testid="companies-empty">
        {overview ? "No company yet." : "No company can be shown: the stored companies could not be read."}
      </p>
    );
  }
  return (
    <>
      {overview.rows.length ? <OverviewTable rows={overview.rows} headings={overview.headings} /> : null}
      {overview.open.length ? (
        <ul aria-label="Asked for" className={cn(CARD, "flex flex-col divide-y divide-[var(--rule)] py-1 sm:py-1")} data-testid="companies-open">
          {overview.open.map(({ id, name, facts, note, state }) => (
            <li key={id} data-testid="company-row" className="flex items-start gap-3 py-3.5">
              <TickerLogo ticker={name} pictured={false} />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-[15px] leading-snug break-words">{name}</span>
                <span className="type-meta text-ink-2">{facts.join(" · ")}</span>
                <span className="type-meta text-ink-2">{state}</span>
                {note ? <span className="type-meta max-w-2xl text-ink-2">{note}</span> : null}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
