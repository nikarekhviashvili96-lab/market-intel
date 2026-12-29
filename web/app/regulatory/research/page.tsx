// Regulatory → Research, /regulatory/research (SPEC-0025 REQ-2501, REQ-2502; PLAN-0016 T6, T8 and its deviations of
// 2026-12-29): the form on top, or the report that is being made in its place, and under it the finished reports. In the menu
// as the owner's third Regulatory tab (lib/menu.json). Owner only, decided on the server as the newsletter is: the role is
// asked first, and anyone else gets "not found" before a request or a report is read. Read on every request under the
// owner's own session; how far a run is, the card asks by itself once the page stands.
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageTitle } from "@/app/components/PageTitle";
import ResearchDesk from "@/app/components/research/ResearchDesk";
import ResearchList from "@/app/components/research/ResearchList";
import { RowsSkeleton } from "@/app/components/Skeleton";
import { loadEntries } from "@/lib/research";
import { storedState } from "@/lib/research-live";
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
  const entries = await loadEntries(supabase);
  return (
    <main className="flex flex-col gap-[var(--card-gap)]">
      <PageTitle title="Research" />
      <ResearchDesk initial={storedState(entries?.at(0) ?? null, new Date())} />
      <ResearchList entries={entries} />
    </main>
  );
}
