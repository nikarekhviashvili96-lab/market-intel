// Compare, /companies/compare?companies=A,B&angle=…&period=… (SPEC-0026 REQ-2614, REQ-2615; PLAN-0017 T8). The second tab of Companies. Owner only,
// decided on the server as every page of Companies is: the role is asked first, and anyone else gets "not found" before a row is read.
// The address is checked before anything of it reaches a query, and it alone holds the view. Read on every request; only the database is
// asked, and nothing is started: a company is asked for by a press in the search field alone (app/api/companies/add).
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import BackLink from "@/app/components/BackLink";
import SavePdfButton from "@/app/components/issues/SavePdfButton";
import { CardBlock } from "@/app/components/CardBlock";
import { PageTitle } from "@/app/components/PageTitle";
import { RowsSkeleton } from "@/app/components/Skeleton";
import { buildCompare, compareAddress, MOST, overNote, parseChoice, priceLines, type Choice } from "@/lib/companies/compare";
import { loadCompared } from "@/lib/companies/load";
import { monthsBefore } from "@/lib/company/ranges";
import { readCloses } from "@/lib/load-many";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";
import CompareView from "./CompareView";

type Asked = Promise<Record<string, string | string[] | undefined>>;

export default function ComparePage({ searchParams }: { searchParams: Asked }) {
  return (
    // the label is read out before the role is known, so it names nothing a viewer may not learn
    <Suspense fallback={<RowsSkeleton rows={8} label="page" />}>
      <Compared searchParams={searchParams} />
    </Suspense>
  );
}

async function Compared({ searchParams }: { searchParams: Asked }) {
  const params = await searchParams;
  const supabase = await createClient();
  const role = await roleAnswer(supabase);
  if (role.error || role.data !== "owner") notFound();
  const { choice: asked, notes } = parseChoice(params);
  // the form that chooses sends one `companies` for each: the address becomes the one form every link of the page has
  if (Array.isArray(params.companies) && params.companies.length <= MOST && !notes.length) redirect(compareAddress(asked));
  const loaded = await loadCompared(supabase, asked.companies, MOST, new Date(), asked.period === "quarter");
  return (
    <main data-paper="" className="flex flex-col gap-[var(--card-gap)]">
      <div className="flex items-center justify-between gap-2 print:hidden">
        <BackLink fallback="/companies" label="the list of companies" />
        {loaded && loaded.order.length > 1 ? <SavePdfButton name={`Compare — ${loaded.order.join(", ")}`} /> : null}
      </div>
      <PageTitle title="Compare" />
      {loaded ? <Body asked={asked} notes={notes} loaded={loaded} supabase={supabase} /> : (
        <CardBlock label="Compare" data-testid="compare-unread">
          <p className="type-body">The comparison cannot be shown now: the stored figures could not be read.</p>
        </CardBlock>
      )}
      <p className="type-meta hidden text-ink-2 print:block">Source: the reports the companies file with the SEC (www.sec.gov). On the site a press on a figure shows its own report.</p>
    </main>
  );
}

async function Body({ asked, notes, loaded, supabase }: { asked: Choice; notes: string[]; loaded: NonNullable<Awaited<ReturnType<typeof loadCompared>>>; supabase: Awaited<ReturnType<typeof createClient>> }) {
  const compare = buildCompare(loaded.stored, asked.period);
  const said = [...notes, ...loaded.unknown.map((name) => `${name} is not on the site, so it was left out.`), ...(loaded.over.length ? [overNote(loaded.over)] : [])];
  let { angle } = asked;
  if (angle === "industry" && compare.industry === null) {
    angle = "growth";
    if (compare.columns.length > 1) said.push("These companies do not share an industry playbook, so there is no angle “Industry”; the first angle is shown.");
  }
  // the links of the page name the companies as they were found or asked for, in their order
  const choice: Choice = { companies: loaded.order, angle, period: asked.period };
  let price: Parameters<typeof CompareView>[0]["price"];
  if (angle === "price" && compare.columns.length > 1) {
    const tickers = compare.columns.flatMap((column) => column.ticker ?? []);
    price = await readCloses(supabase, tickers, monthsBefore(new Date().toISOString().slice(0, 10), 13)).then((closes) => priceLines(compare.columns, closes), () => "unread" as const);
  }
  return <CompareView compare={compare} choice={choice} companies={loaded.companies} waiting={loaded.waiting} notes={said} price={price} />;
}
