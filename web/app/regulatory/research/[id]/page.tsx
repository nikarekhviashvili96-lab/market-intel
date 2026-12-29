// One Research report, /regulatory/research/<id> (SPEC-0025 REQ-2514, REQ-2516, REQ-2517; PLAN-0016 T6). Owner only,
// decided on the server, as the list is. The id in the address is checked first — digits only — so nothing else ever
// reaches a query; an id that is not a number, a refused run, an id nobody has and a read that failed are all the same
// "not found". Read on every request, never kept.
import { notFound } from "next/navigation";
import { Suspense } from "react";
import ReportView from "@/app/components/research/ReportView";
import ResearchActions from "@/app/components/research/ResearchActions";
import { RowsSkeleton } from "@/app/components/Skeleton";
import { parseIssueId } from "@/lib/issues";
import { loadReport, requestTitle, RESEARCH_PATH } from "@/lib/research";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";

type Params = Promise<{ id: string }>;

export default function ReportPage({ params }: { params: Params }) {
  return (
    // the label is read out before the role is known, so it names nothing a viewer may not learn
    <Suspense fallback={<RowsSkeleton rows={6} label="page" />}>
      <Report params={params} />
    </Suspense>
  );
}

async function Report({ params }: { params: Params }) {
  const id = parseIssueId((await params).id);
  if (id === null) notFound();
  const supabase = await createClient();
  const role = await roleAnswer(supabase);
  if (role.error || role.data !== "owner") notFound();
  const report = await loadReport(supabase, id);
  if (!report) notFound();
  return (
    <main className="flex flex-col gap-6">
      <ReportView report={report} />
      <div className="print:hidden">
        <ResearchActions request={report.request.id} title={requestTitle(report.request)} reported leaveTo={RESEARCH_PATH} />
      </div>
    </main>
  );
}
