// One Weekly letter, /markets/weekly/<id> (SPEC-0020 REQ-2001, REQ-2002; PLAN-0011 T6). The id is checked first, then the
// role, and only then is the letter read: anything else is the same "not found", as on the regulatory issue's page.
import { notFound } from "next/navigation";
import { Suspense } from "react";
import WeeklyIssueView from "@/app/components/issues/WeeklyIssueView";
import { RowsSkeleton } from "@/app/components/Skeleton";
import { parseIssueId, readIssue } from "@/lib/issues";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";
import { parseWeeklyRow } from "@/lib/weekly-issue";

type Params = Promise<{ id: string }>;

export default function WeeklyLetterPage({ params }: { params: Params }) {
  return (
    // the label is read out before the role is known, so it names nothing a viewer may not learn
    <Suspense fallback={<RowsSkeleton rows={6} label="page" />}>
      <Letter params={params} />
    </Suspense>
  );
}

async function Letter({ params }: { params: Params }) {
  const id = parseIssueId((await params).id);
  if (id === null) notFound();
  const supabase = await createClient();
  const role = await roleAnswer(supabase);
  if (role.error || role.data !== "owner") notFound();
  const letter = await readIssue(supabase, "weekly", id, parseWeeklyRow);
  if (!letter) notFound();
  return (
    <main>
      <WeeklyIssueView issue={letter} />
    </main>
  );
}
