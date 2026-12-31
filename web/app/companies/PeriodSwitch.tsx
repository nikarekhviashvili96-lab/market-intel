// The one switch of a company's page and of Compare: Annual, Quarterly, Last 12 months (SPEC-0026, the owner's order of 2026-12-31). The
// choice stands in the address and holds for every company and every figure on the screen.
import Link from "next/link";
import { VIEWS, type View } from "@/lib/companies/periods";
import { cn } from "@/lib/utils";

export const PILL = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-ctl px-3 text-[13px] hover:bg-hover aria-[current=page]:bg-hover aria-[current=page]:font-semibold aria-[current=page]:text-foreground text-ink-2";

/** `said`: which period the screen stands on. `replace`: "Back" leads to the page before this one, not to the period before. */
export default function PeriodSwitch({ view, to, said, replace = false }: { view: View; to: (view: View) => string; said?: string; replace?: boolean }) {
  return (
    <div className="flex flex-col gap-1" data-testid="period-switch" data-view={view}>
      <nav aria-label="Period" className="flex gap-1">
        {VIEWS.map(({ id, title }) => (
          <Link key={id} href={to(id)} replace={replace} scroll={false} aria-current={id === view ? "page" : undefined} className={cn(PILL, "whitespace-nowrap")}>
            {title}
          </Link>
        ))}
      </nav>
      {said ? (
        <p className="type-meta px-1 text-ink-2" data-testid="period-said">
          {said}
        </p>
      ) : null}
    </div>
  );
}
