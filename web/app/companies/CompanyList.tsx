// The list of companies (SPEC-0026 REQ-2625): one row a company with its name, ticker, industry and the day of its latest report,
// and what is still open — one asked for and not read yet, a ticker the SEC does not know, a reading that failed and why.
// The box to add one stands above it (AddCompany.tsx).
import Link from "next/link";
import { CARD } from "@/app/components/CardBlock";
import { listRows } from "@/lib/companies/list";
import type { Listed } from "@/lib/companies/load";
import { cn } from "@/lib/utils";

const LOOK = "flex flex-col gap-1 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-6";

export default function CompanyList({ listed, now }: { listed: Listed | null; now: Date }) {
  const rows = listed ? listRows(listed, now) : [];
  if (!rows.length) {
    return (
      <p className={cn(CARD, "type-body text-center text-ink-2")} data-testid="companies-empty">
        {listed ? "No company yet." : "No company can be shown: the stored companies could not be read."}
      </p>
    );
  }
  return (
    <ul className={cn(CARD, "flex flex-col divide-y divide-[var(--rule)] py-1 sm:py-1")} data-testid="companies-list">
      {rows.map(({ id, href, name, facts, note, state }) => {
        const body = (
          <>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className={cn("text-[15px] leading-snug break-words", href && "font-semibold group-hover:underline")}>{name}</span>
              <span className="type-meta text-ink-2">{facts.join(" · ")}</span>
              {note ? <span className="type-meta max-w-2xl text-ink-2">{note}</span> : null}
            </span>
            <span className="type-meta shrink-0 text-ink-2 sm:text-right">{state}</span>
          </>
        );
        return (
          <li key={id} data-testid="company-row">
            {href ? (
              <Link href={href} className={cn("group", LOOK)}>
                {body}
              </Link>
            ) : (
              <div className={LOOK}>{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
