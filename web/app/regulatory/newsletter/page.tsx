// Regulatory → Newsletter, /regulatory/newsletter (SPEC-0019 REQ-1901; PLAN-0006 T11): every good issue of the
// regulatory kind, newest first. Owner only, decided on the server: the role is asked first (lib/role.ts, the same
// answer every owner-only page uses), and anyone else gets "not found" before a single issue is read. Read on every
// request under the owner's own session — never kept between requests, so an issue written a moment ago is listed.
// Above the list stands "Generate newsletter" (SPEC-0022, PLAN-0007 T3), which asks its own route for everything it says.
import { notFound } from "next/navigation";
import { Suspense } from "react";
import GenerateNewsletter from "@/app/components/GenerateNewsletter";
import IssueList from "@/app/components/issues/IssueList";
import { PageTitle } from "@/app/components/PageTitle";
import { RowsSkeleton } from "@/app/components/Skeleton";
import { ISSUE_PLACES, loadIssues } from "@/lib/issues";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";

const KIND = "regulatory";

export default function NewsletterPage() {
  return (
    // the label is read out before the role is known, so it names nothing a viewer may not learn
    <Suspense fallback={<RowsSkeleton rows={4} label="page" />}>
      <Issues />
    </Suspense>
  );
}

async function Issues() {
  const supabase = await createClient();
  const role = await roleAnswer(supabase);
  if (role.error || role.data !== "owner") notFound();
  const issues = await loadIssues(supabase, KIND);
  return (
    <main className="flex flex-col gap-[var(--card-gap)]">
      <PageTitle title={ISSUE_PLACES[KIND].title} />
      <GenerateNewsletter />
      <IssueList kind={KIND} issues={issues} />
    </main>
  );
}
