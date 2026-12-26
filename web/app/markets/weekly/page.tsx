// Markets → Weekly, /markets/weekly (SPEC-0020 REQ-2001; PLAN-0011 T6): every good Weekly letter, newest first. Owner only,
// decided on the server before a single letter is read, and read on every request, exactly as the regulatory
// newsletter's list is (app/regulatory/newsletter/page.tsx). "Generate" comes with PLAN-0011 T11.
import { notFound } from "next/navigation";
import { Suspense } from "react";
import IssueList from "@/app/components/issues/IssueList";
import { PageTitle } from "@/app/components/PageTitle";
import { RowsSkeleton } from "@/app/components/Skeleton";
import { ISSUE_PLACES, readIssues } from "@/lib/issues";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";
import { parseWeeklyRow, weeklyCard } from "@/lib/weekly-issue";

const KIND = "weekly";

export default function WeeklyPage() {
  return (
    // the label is read out before the role is known, so it names nothing a viewer may not learn
    <Suspense fallback={<RowsSkeleton rows={4} label="page" />}>
      <Letters />
    </Suspense>
  );
}

async function Letters() {
  const supabase = await createClient();
  const role = await roleAnswer(supabase);
  if (role.error || role.data !== "owner") notFound();
  const letters = await readIssues(supabase, KIND, parseWeeklyRow);
  return (
    <main className="flex flex-col gap-[var(--card-gap)]">
      <PageTitle title={ISSUE_PLACES[KIND].title} />
      <IssueList kind={KIND} issues={letters.map((letter) => ({ ...letter, card: weeklyCard(letter) }))} />
    </main>
  );
}
