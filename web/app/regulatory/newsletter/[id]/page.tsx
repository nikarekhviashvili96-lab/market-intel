// One issue of the regulatory newsletter, /regulatory/newsletter/<id> (SPEC-0019 REQ-1901, REQ-1911; PLAN-0006 T11).
// Owner only, decided on the server, as the list is. The id in the address is checked first — digits only, the type
// of `markets.issues.id` — so nothing else ever reaches a query; an id that is not a number, an issue of another
// kind, a refused run and an id nobody has are all the same "not found". Read on every request, never kept.
import { notFound } from "next/navigation";
import { Suspense } from "react";
import IssueView from "@/app/components/issues/IssueView";
import { RowsSkeleton } from "@/app/components/Skeleton";
import { loadIssue, parseIssueId } from "@/lib/issues";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";

const KIND = "regulatory";

type Params = Promise<{ id: string }>;

export default function IssuePage({ params }: { params: Params }) {
  return (
    // the label is read out before the role is known, so it names nothing a viewer may not learn
    <Suspense fallback={<RowsSkeleton rows={6} label="page" />}>
      <Issue params={params} />
    </Suspense>
  );
}

async function Issue({ params }: { params: Params }) {
  const id = parseIssueId((await params).id);
  if (id === null) notFound();
  const supabase = await createClient();
  const role = await roleAnswer(supabase);
  if (role.error || role.data !== "owner") notFound();
  const issue = await loadIssue(supabase, KIND, id);
  if (!issue) notFound();
  return (
    <main className="flex flex-col gap-6">
      <IssueView kind={KIND} issue={issue} />
    </main>
  );
}
