// /companies/valuation-proof (PLAN-0018 T0 (a), ADR-0120 point 5): a trial page for one measurement, not a part of the site.
// In no menu, the owner's alone, and only on a preview deployment; on the live site it is "not found".
// A new preview is built after 31 December 2026, when the trial's key was saved in Vercel: a key reaches only a deployment made after it.
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageTitle } from "@/app/components/PageTitle";
import { RowsSkeleton } from "@/app/components/Skeleton";
import { createClient } from "@/lib/supabase/server";
import { mayRunProof } from "@/lib/valuation-proof-access";
import ProofRun from "./ProofRun";

export default function ValuationProofPage() {
  return (
    <Suspense fallback={<RowsSkeleton rows={4} label="page" />}>
      <Proof />
    </Suspense>
  );
}

async function Proof() {
  if (!(await mayRunProof(await createClient()))) notFound();
  return (
    <main className="flex flex-col gap-[var(--card-gap)]">
      <PageTitle title="Calculation trial" />
      <ProofRun />
    </main>
  );
}
