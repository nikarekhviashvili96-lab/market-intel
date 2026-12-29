// One Weekly letter, /markets/weekly/<id> (SPEC-0020 REQ-2001, REQ-2002; PLAN-0011 T6). The id is checked first, then the
// role, and only then is the letter read: anything else is the same "not found", as on the regulatory issue's page.
import { notFound } from "next/navigation";
import { Suspense } from "react";
import WeeklyIssueView from "@/app/components/issues/WeeklyIssueView";
import { RowsSkeleton } from "@/app/components/Skeleton";
import SourcesLine from "@/app/components/SourcesLine";
import { parseIssueId, readIssue } from "@/lib/issues";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";
import { parseWeeklyRow } from "@/lib/weekly-issue";
import { isOwnPeriod, OWN_DATES_SECTION } from "@/lib/weekly-own-dates";
import { loadWeeklyPortfolio } from "@/lib/weekly-portfolio";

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
  // REQ-2004 (PLAN-0011 T8): the week's two figures, computed and saved in this session the first time the week's
  // letter is opened — only here, after the role was found to be the owner's
  const portfolio = isOwnPeriod(letter) ? OWN_DATES_SECTION : await loadWeeklyPortfolio(supabase, letter.periodEnd, new Date());
  return (
    <main className="flex flex-col gap-[var(--card-gap)]">
      <WeeklyIssueView issue={letter} portfolio={portfolio} />
      {/* the letter's writer is given stored FRED series (VIX, Treasury yields, the macro releases —
          ingest/weekly_facts.py): FRED's API notice, the acceptance sentence and the Terms of Use (docs/domain/fred.md) */}
      <SourcesLine credits={[]} fred />
    </main>
  );
}
