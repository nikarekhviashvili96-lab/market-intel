// The valuation lab, /companies/<ticker or id>/valuation (D-772; the owner's order of 2027-01-01). Owner only, decided on the server: "not
// found" for everyone else, before a row is read, and for an address that names no company at all. For the owner a company he named always
// gets a page: the lab, or one plain sentence that says why there is no valuation of it (lib/companies/valuation-door.ts), with the choice
// of another company. The page itself calculates nothing and asks for nothing: a calculation starts with "Generate valuation" alone.
import { notFound } from "next/navigation";
import { Suspense } from "react";
import BackLink from "@/app/components/BackLink";
import { CardBlock } from "@/app/components/CardBlock";
import { PageTitle } from "@/app/components/PageTitle";
import { RowsSkeleton } from "@/app/components/Skeleton";
import { mineOf } from "@/lib/companies/list";
import { loadCompany, loadList, parseCompany } from "@/lib/companies/load";
import { doorOf } from "@/lib/companies/valuation-door";
import { hasBlock, isSetUp } from "@/lib/companies/valuation-service";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";
import Lab from "../../lab/lazy-lab";
import ValuationChoice from "../../valuation/ValuationChoice";

type Params = Promise<{ company: string }>;

export default function LabPage({ params }: { params: Params }) {
  return (
    // the label is read out before the role is known, so it names nothing a viewer may not learn
    <Suspense fallback={<RowsSkeleton rows={8} label="page" />}>
      <Guarded params={params} />
    </Suspense>
  );
}

async function Guarded({ params }: { params: Params }) {
  const wanted = parseCompany((await params).company);
  if (wanted === null) notFound();
  const supabase = await createClient();
  const role = await roleAnswer(supabase);
  if (role.error || role.data !== "owner") notFound();
  const [found, listed] = await Promise.all([loadCompany(supabase, wanted), loadList(supabase)]);
  const named = "ticker" in wanted ? wanted.ticker.toUpperCase() : "this address";
  const door = doorOf(found, named, hasBlock, isSetUp());
  const mine = mineOf((listed?.companies ?? []).filter((company) => hasBlock(company.ticker)));
  if (door.is === "words") {
    return (
      <main className="flex flex-col gap-[var(--card-gap)]">
        <BackLink fallback="/companies/valuation" label="the choice of a company" />
        <PageTitle title={`${door.name}, valuation`} />
        <CardBlock label="Valuation" data-testid="lab-none" data-state={door.state}>
          <p className="type-body max-w-3xl">{door.words}</p>
        </CardBlock>
        {isSetUp() ? <ValuationChoice mine={mine} label="Value another company" /> : null}
      </main>
    );
  }
  const { company } = door;
  // his words on the SEC's list; where nothing of that list is stored, the set he saved before it: both are handed to the calculation
  const peers = found.is === "company" ? found.peers : null;
  const confirmed = (peers?.list ? peers.list.confirmed : peers?.chosen) === true;
  const key = company.ticker ?? company.id;
  return (
    <main className="flex flex-col gap-[var(--card-gap)] lg:mx-[min(0px,calc((100%-min(1400px,100vw-80px))/2))]">
      <div className="flex flex-col gap-2 print:hidden">
        <BackLink fallback={`/companies/${encodeURIComponent(key)}`} label={`the page of ${company.name}`} />
        <div className="flex flex-col gap-1" data-testid="lab-change">
          <p className="type-meta px-1 text-ink-2">Value another company</p>
          <ValuationChoice mine={mine} current={key} label="Value another company" />
        </div>
      </div>
      {/* a lab of its own for each company: nothing chosen or shown for one stays when another is opened */}
      <Lab key={company.id} company={company.id} name={company.name} ticker={company.ticker} bank={door.bank} confirmed={confirmed} version={process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 8) || null} />
    </main>
  );
}
