// One company, /companies/<ticker or id> (SPEC-0026 REQ-2601, REQ-2605, REQ-2622; PLAN-0017 T5). Owner only, decided on the server, as
// the list is. The address is checked before anything of it reaches a query; one that names no company is "not found". Read on
// every request, never kept: only the database is asked, and nothing is started.
import { notFound } from "next/navigation";
import { Suspense } from "react";
import BackLink from "@/app/components/BackLink";
import { CardBlock } from "@/app/components/CardBlock";
import { PageTitle } from "@/app/components/PageTitle";
import { RowsSkeleton } from "@/app/components/Skeleton";
import { noFiguresBecause, readingNote, wishState } from "@/lib/companies/list";
import { loadCompany, parseCompany, type Found } from "@/lib/companies/load";
import { buildPeers } from "@/lib/companies/peers";
import { hasBlock } from "@/lib/companies/valuation-service";
import { buildPage } from "@/lib/companies/view";
import { formatDate } from "@/lib/format";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";
import CompanyView from "../CompanyView";
import ValuationBlock from "../Valuation";

type Params = Promise<{ company: string }>;

export default function CompanyPage({ params }: { params: Params }) {
  return (
    // the label is read out before the role is known, so it names nothing a viewer may not learn
    <Suspense fallback={<RowsSkeleton rows={8} label="page" />}>
      <Company params={params} />
    </Suspense>
  );
}

async function Company({ params }: { params: Params }) {
  const wanted = parseCompany((await params).company);
  if (wanted === null) notFound();
  const supabase = await createClient();
  const role = await roleAnswer(supabase);
  if (role.error || role.data !== "owner") notFound();
  const found = await loadCompany(supabase, wanted);
  if (found.is === "nothing") notFound();
  return (
    <main className="flex flex-col gap-[var(--card-gap)]">
      <BackLink fallback="/companies" label="the list of companies" />
      <Body found={found} />
    </main>
  );
}

function Body({ found }: { found: Exclude<Found, { is: "nothing" }> }) {
  if (found.is === "unread") {
    return (
      <CardBlock label="Company" data-testid="company-unread">
        <p className="type-body">This company cannot be shown now: the stored figures could not be read.</p>
      </CardBlock>
    );
  }
  if (found.is === "waiting") {
    const { state, note } = wishState(found.reading);
    return (
      <>
        <PageTitle title={found.ticker} />
        <CardBlock label="Company" data-testid="company-waiting">
          <p className="type-body">
            {state}. {note ?? "Its reports have not been read yet, so there is nothing to show."} Asked for on {formatDate(found.asked.slice(0, 10))}.
          </p>
        </CardBlock>
      </>
    );
  }
  const { company, reading } = found.stored;
  const none = noFiguresBecause(company);
  const note = readingNote(reading);
  const valuation = hasBlock(company.ticker) ? <ValuationBlock company={company.id} /> : null;
  // a company with figures draws its own head: logo, name, industry and the four large figures (CompanyView)
  if (!none) {
    const page = buildPage(found.stored);
    return <CompanyView page={page} note={note} peers={found.peers && buildPeers(found.stored, page, found.peers)} valuation={valuation} />;
  }
  const facts = [company.ticker, company.latest_filed && `Latest report filed ${formatDate(company.latest_filed)}`].filter(Boolean);
  return (
    <>
      <PageTitle title={company.name} right={<span className="type-meta text-ink-2">{facts.join(" · ")}</span>} />
      {note ? (
        <p className="type-body px-1 text-ink-2" data-testid="reading-note">
          {note}
        </p>
      ) : null}
      <CardBlock label="Company" data-testid="company-without-figures">
        <p className="type-body max-w-3xl">{none}</p>
      </CardBlock>
      {company.kind === "financial" ? valuation : null}
    </>
  );
}
