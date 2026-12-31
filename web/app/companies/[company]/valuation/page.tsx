// The valuation lab, /companies/<ticker or id>/valuation (D-772). Owner only and only where the valuation is switched on for the company, as
// the block on its page: decided on the server, and "not found" for everyone and everything else. The page itself calculates nothing and
// asks for nothing: a calculation starts with "Generate valuation" or with opening a saved case. His saved cases are read here, on the server.
import { notFound } from "next/navigation";
import { Suspense } from "react";
import BackLink from "@/app/components/BackLink";
import { RowsSkeleton } from "@/app/components/Skeleton";
import { noFiguresBecause } from "@/lib/companies/list";
import { loadCompany, parseCompany } from "@/lib/companies/load";
import { loadSaved } from "@/lib/companies/saved-load";
import { hasBlock } from "@/lib/companies/valuation-service";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";
import Lab from "../../lab/lazy-lab";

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
  const found = await loadCompany(supabase, wanted);
  if (found.is !== "company") notFound();
  const { company } = found.stored;
  // his words on the SEC's list; where nothing of that list is stored, the set he saved before it: both are handed to the calculation
  const confirmed = (found.peers?.list ? found.peers.list.confirmed : found.peers?.chosen) === true;
  // the block stands on the page of a company with figures, and on a bank's, where it says why there is no method yet
  if (!hasBlock(company.ticker) || (noFiguresBecause(company) && company.kind !== "financial")) notFound();
  const saved = await loadSaved(supabase, company.id);
  return (
    <main className="flex flex-col gap-[var(--card-gap)] lg:mx-[min(0px,calc((100%-min(1400px,100vw-80px))/2))]">
      <BackLink fallback={`/companies/${encodeURIComponent(company.ticker ?? company.id)}`} label={`the page of ${company.name}`} />
      <Lab company={company.id} name={company.name} ticker={company.ticker} bank={company.kind === "financial"} confirmed={confirmed} version={process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 8) || null} saved={saved} />
    </main>
  );
}
