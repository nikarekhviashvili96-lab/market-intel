// One company, /companies/<ticker or id> (SPEC-0026 REQ-2601, REQ-2605, REQ-2622; PLAN-0017 T5). Owner only, decided on the server, as
// the list is. "?period=" is the switch of the periods (lib/companies/periods.ts). The address is checked before anything of it reaches a query; one that names no company is "not found". Read on
// every request, never kept: only the database is asked, and nothing is started.
import { notFound } from "next/navigation";
import { Suspense } from "react";
import BackLink from "@/app/components/BackLink";
import SavePdfButton from "@/app/components/issues/SavePdfButton";
import { CardBlock } from "@/app/components/CardBlock";
import { PageTitle } from "@/app/components/PageTitle";
import { RowsSkeleton } from "@/app/components/Skeleton";
import { checkedLines, checkedOf } from "@/lib/companies/checked";
import { formulasOf } from "@/lib/companies/formula";
import { foreignFacts, loadForeignReport, reportCurrency, unreadYear } from "@/lib/companies/foreign-report";
import { noFiguresBecause, readingNote, wishState } from "@/lib/companies/list";
import { fits, loadCompany, loadTraits, parseCompany, schema, type Found } from "@/lib/companies/load";
import { buildPeers } from "@/lib/companies/peers";
import { cardPrice } from "@/lib/companies/price-card";
import { buildShown, parseView, type View } from "@/lib/companies/periods";
import { hasBlock } from "@/lib/companies/valuation-service";
import { formatDate } from "@/lib/format";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";
import AddToList from "../AddToList";
import CompanyView, { ValuationLink } from "../CompanyView";
import ForeignFacts from "../ForeignFacts";
import PriceCard from "../PriceCard";
import WhatItIs from "../WhatItIs";

type Params = Promise<{ company: string }>;
type Asked = Promise<Record<string, string | string[] | undefined>>;

export default function CompanyPage({ params, searchParams }: { params: Params; searchParams: Asked }) {
  return (
    // the label is read out before the role is known, so it names nothing a viewer may not learn
    <Suspense fallback={<RowsSkeleton rows={8} label="page" />}>
      <Company params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Company({ params, searchParams }: { params: Params; searchParams: Asked }) {
  const wanted = parseCompany((await params).company);
  if (wanted === null) notFound();
  const supabase = await createClient();
  const role = await roleAnswer(supabase);
  if (role.error || role.data !== "owner") notFound();
  const view = parseView((await searchParams).period);
  const found = await loadCompany(supabase, wanted, view === "quarter");
  if (found.is === "nothing") notFound();
  // the way to the valuation stands at the top, and its small card below, whatever periods the page stands on; neither calculates anything
  const company = found.is === "company" ? found.stored.company : null;
  const traits = company ? await loadTraits(schema(supabase), [company.id]) : null;
  const report = company && !fits(company) ? await loadForeignReport(supabase, company.id) : null;
  const unread = unreadYear(report);
  const lab = company && hasBlock(company.ticker) ? `/companies/${encodeURIComponent(company.ticker ?? company.id)}/valuation` : null;
  const card = lab && found.is === "company" && (fits(found.stored.company) || !found.stored.measures.length) ? <PriceCard price={await cardPrice(supabase, found.stored)} href={lab} /> : null;
  return (
    <main data-paper="" className="flex flex-col gap-[var(--card-gap)]">
      <div className="flex items-center justify-between gap-2 print:hidden">
        <BackLink fallback="/companies" label="the list of companies" />
        {found.is === "company" ? <SavePdfButton /> : null}
      </div>
      {found.is === "company" && found.stored.company.for_comparison ? <AddToList company={found.stored.company.id} /> : null}
      {unread ? (
        <CardBlock label="Newest report" data-testid="year-unread">
          <p className="type-body">{unread}</p>
        </CardBlock>
      ) : null}
      <Body found={found} view={view} lab={lab} card={card} />
      {report && found.is === "company" ? <ForeignFacts facts={foreignFacts(report, found.stored.measures, reportCurrency(found.stored.measures))} /> : null}
      {company ? <WhatItIs company={company} traits={traits && (traits.get(company.id) ?? {})} open={found.is !== "company" || !found.stored.measures.length} /> : null}
      <p className="type-meta hidden text-ink-2 print:block">Source: the reports the company files with the SEC (www.sec.gov). On the site a press on a figure shows its own report.</p>
    </main>
  );
}

function Body({ found, view, lab, card }: { found: Exclude<Found, { is: "nothing" }>; view: View; /** The address of its valuation; null where it is switched off. */ lab: string | null; card: React.ReactNode }) {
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
  const none = noFiguresBecause(company, found.stored.measures.length > 0);
  const note = readingNote(reading);
  // a company with figures draws its own head: logo, name, industry and the five large figures (CompanyView)
  if (!none) {
    const shown = buildShown(found.stored, view);
    return <CompanyView {...shown} formulas={formulasOf(found.stored, shown)} note={note} peers={found.peers && view === "year" ? buildPeers(found.stored, shown.page, found.peers) : null} valuation={card} lab={lab} />;
  }
  const facts = [company.ticker, ...checkedLines(checkedOf(company))].filter(Boolean);
  return (
    <>
      <PageTitle
        title={company.name}
        right={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="type-meta text-ink-2">{facts.join(" · ")}</span>
            {lab ? <ValuationLink href={lab} /> : null}
          </span>
        }
      />
      {note ? (
        <p className="type-body px-1 text-ink-2" data-testid="reading-note">
          {note}
        </p>
      ) : null}
      <CardBlock label="Company" data-testid="company-without-figures">
        <p className="type-body max-w-3xl">{none}</p>
      </CardBlock>
      {company.kind === "financial" ? card : null}
    </>
  );
}
