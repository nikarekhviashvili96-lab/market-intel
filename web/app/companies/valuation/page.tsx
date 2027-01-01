// Valuation, /companies/valuation: the third tab of Companies (the owner's order of 2027-01-01). He chooses a company here, with the search
// field and the logos of the list, and its lab opens at /companies/<ticker>/valuation. Owner only, decided on the server as every page of
// Companies is: anyone else gets "not found" before a row is read. The page calculates nothing and asks the calculation nothing.
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CardBlock } from "@/app/components/CardBlock";
import { TickerLogo } from "@/app/components/Logo";
import { PageTitle } from "@/app/components/PageTitle";
import { RowsSkeleton } from "@/app/components/Skeleton";
import { mineOf } from "@/lib/companies/list";
import { loadList } from "@/lib/companies/load";
import { CHOOSE, OFF } from "@/lib/companies/valuation-door";
import { hasBlock, isSetUp } from "@/lib/companies/valuation-service";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";
import ValuationChoice from "./ValuationChoice";

export default function ValuationPage() {
  return (
    // the label is read out before the role is known, so it names nothing a viewer may not learn
    <Suspense fallback={<RowsSkeleton rows={8} label="page" />}>
      <Chosen />
    </Suspense>
  );
}

async function Chosen() {
  const supabase = await createClient();
  const role = await roleAnswer(supabase);
  if (role.error || role.data !== "owner") notFound();
  if (!isSetUp()) {
    return (
      <main className="flex flex-col gap-[var(--card-gap)]">
        <PageTitle title="Valuation" />
        <CardBlock label="Valuation" data-testid="valuation-off">
          <p className="type-body max-w-3xl">{OFF}</p>
        </CardBlock>
      </main>
    );
  }
  const listed = await loadList(supabase);
  // those the valuation is switched on for: another one, found by the search, says on its own page that it is not
  const companies = (listed?.companies ?? []).filter((company) => hasBlock(company.ticker));
  return (
    <main className="flex flex-col gap-[var(--card-gap)]">
      <PageTitle title="Valuation" />
      <p className="type-body max-w-3xl px-1 text-ink-2">{CHOOSE}</p>
      <ValuationChoice mine={mineOf(companies)} />
      <CardBlock label="Your companies" data-testid="valuation-companies">
        {listed === null ? (
          <p className="type-body">Your companies cannot be shown now: the stored list could not be read. The search above still finds a company.</p>
        ) : companies.length ? (
          <ul className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
            {companies.map((company) => (
              <li key={company.id} className="min-w-0 border-t first:border-t-0 sm:[&:nth-child(2)]:border-t-0 lg:[&:nth-child(3)]:border-t-0">
                <Link href={`/companies/${encodeURIComponent(company.ticker ?? company.id)}/valuation`} prefetch={false} className="flex min-h-14 items-center gap-3 py-2 hover:bg-ctl-hover">
                  {company.ticker ? <TickerLogo ticker={company.ticker} name={company.name} size={32} /> : null}
                  <span className="min-w-0 flex-1">
                    <span className="type-body block truncate font-semibold">{company.name}</span>
                    <span className="type-meta block text-ink-2">{company.ticker ?? "No ticker"}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="type-body max-w-3xl">No company on your list can be valued yet. Add one on the list of companies, or search for one above.</p>
        )}
      </CardBlock>
    </main>
  );
}
