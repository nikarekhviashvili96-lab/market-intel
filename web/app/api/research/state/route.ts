// What stands on top of Research and whether a report can start now (SPEC-0025 REQ-2501, REQ-2508; PLAN-0016, deviations of
// 2026-12-29), the owner's alone: the page asks it when it opens and every some seconds while a run goes. It only reads —
// the stored requests and GitHub's list of runs — and names nothing of a request outside.
import { NextResponse } from "next/server";
import { dispatchToken } from "@/lib/regenerate";
import { researchState } from "@/lib/research-live";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";

const no = (status: number, error: string) => NextResponse.json({ error }, { status });
const notFound = () => no(404, "Not found.");

// The framework's own answer to another method (405, with the list of methods) would tell a stranger that the route is here.
export { notFound as DELETE, notFound as HEAD, notFound as OPTIONS, notFound as PATCH, notFound as POST, notFound as PUT };

export async function GET() {
  const supabase = await createClient();
  const role = await roleAnswer(supabase);
  if (role.error || role.data !== "owner") return notFound();
  try {
    return NextResponse.json(await researchState(supabase, dispatchToken(), new Date()));
  } catch {
    return no(502, "The stored requests could not be read.");
  }
}
