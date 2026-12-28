// Regulatory → Research, /regulatory/research (SPEC-0025 REQ-2501, REQ-2502; PLAN-0016 T6): the owner's reports and
// requests, newest first, with "New report" on top. In the menu as the owner's third Regulatory tab since the owner's order of 2026-12-28
// (lib/menu.json; PLAN-0016, deviations); each card has its Start and Delete (T8). Owner only, decided on the server as the
// newsletter is: the role is asked first, and anyone else gets "not found" before a request or a report is read. Read on
// every request under the owner's own session. As long as the tables are not on the live database (T3) the list says
// that nothing could be read.
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageTitle } from "@/app/components/PageTitle";
import ResearchForm from "@/app/components/research/ResearchForm";
import ResearchList from "@/app/components/research/ResearchList";
import { RowsSkeleton } from "@/app/components/Skeleton";
import { loadCards } from "@/lib/research";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";

export default function ResearchPage() {
  return (
    // the label is read out before the role is known, so it names nothing a viewer may not learn
    <Suspense fallback={<RowsSkeleton rows={4} label="page" />}>
      <Reports />
    </Suspense>
  );
}

async function Reports() {
  const supabase = await createClient();
  const role = await roleAnswer(supabase);
  if (role.error || role.data !== "owner") notFound();
  const cards = await loadCards(supabase);
  return (
    <main className="flex flex-col gap-[var(--card-gap)]">
      <PageTitle title="Research" />
      <ResearchForm />
      <ResearchList cards={cards} />
    </main>
  );
}
