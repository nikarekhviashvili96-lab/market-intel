// Delete on Research (SPEC-0025 REQ-2509, AC-2513; PLAN-0016 T8), the owner's alone: a report with its request, or a saved
// request that has no report. The database's own rules decide again what he may delete.
// A run cannot store its report once its request is gone. GitHub's list does not say which request a run is for, so a
// request without a report stays while any Research run is going. One with a report is no longer needed by its run.
import { NextResponse } from "next/server";
import { dispatchToken } from "@/lib/regenerate";
import { askedId, deleteSaved, listRuns, readSaved } from "@/lib/research-start";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";

const no = (status: number, error: string) => NextResponse.json({ error }, { status });
const notFound = () => no(404, "Not found.");

// The framework's own answer to another method (405, with the list of methods) would tell a stranger that the route is here.
export { notFound as DELETE, notFound as GET, notFound as HEAD, notFound as OPTIONS, notFound as PATCH, notFound as PUT };

export async function POST(request: Request) {
  const supabase = await createClient();
  const role = await roleAnswer(supabase);
  if (role.error || role.data !== "owner") return notFound();
  const id = askedId(await request.json().catch(() => null));
  if (!id) return no(400, "The request could not be read.");
  let saved;
  try {
    saved = await readSaved(supabase, id);
  } catch {
    return no(502, "The saved request could not be read.");
  }
  if (!saved) return no(404, "This request is no longer stored.");
  // without a token the site can start nothing and has no list to ask; the owner can still delete what he saved
  const token = saved.reported ? null : dispatchToken();
  if (token) {
    let runs;
    try {
      runs = await listRuns(token, new Date());
    } catch {
      return no(502, "The list of runs could not be read from GitHub, so nothing was deleted. Try again later.");
    }
    if (runs.some((r) => r.going)) return no(409, "A Research run is going on, and it may be this one. Delete the request when it has ended.");
  }
  const outcome = await deleteSaved(supabase, id, saved.reported);
  if (outcome === "done") return NextResponse.json({ deleted: true });
  return no(502, outcome === "report" ? "The report was deleted, but its request was not. Press Delete again." : "It could not be deleted.");
}
