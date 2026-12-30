// Companies, /companies (SPEC-0026 REQ-2601, REQ-2625; PLAN-0017 T5, T9): the owner's companies on one list, and the box to add one. The first tab of its section. Owner only,
// decided on the server as Research is: the role is asked first, and anyone else gets "not found" before a row is read. Read on
// every request under the owner's own session; opening it starts no run and asks no outside service; only a press on "Add" does (app/api/companies/add).
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageTitle } from "@/app/components/PageTitle";
import { RowsSkeleton } from "@/app/components/Skeleton";
import { saidOf } from "@/lib/companies/list";
import { loadList } from "@/lib/companies/load";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";
import AddCompany from "./AddCompany";
import CompanyList from "./CompanyList";

export default function CompaniesPage() {
  return (
    // the label is read out before the role is known, so it names nothing a viewer may not learn
    <Suspense fallback={<RowsSkeleton rows={4} label="page" />}>
      <Companies />
    </Suspense>
  );
}

async function Companies() {
  const supabase = await createClient();
  const role = await roleAnswer(supabase);
  if (role.error || role.data !== "owner") notFound();
  const listed = await loadList(supabase);
  const now = new Date();
  return (
    <main className="flex flex-col gap-[var(--card-gap)]">
      <PageTitle title="Companies" />
      <AddCompany said={listed && saidOf(listed, now)} />
      <CompanyList listed={listed} now={now} />
    </main>
  );
}
