// Start of a saved Research request (SPEC-0025 REQ-2501, REQ-2508; AC-2501, AC-2510; PLAN-0016 T8), the owner's alone: the
// role is asked of the database before anything else, and anyone else gets "not found", as on the pages.
//   GET ?request=<id>   asked when the owner presses Start: what it uses, what is left today, or why it cannot start
//   POST {request}      asked when he confirms: the same checks again, then one start
// The mode is the saved request's own, read from the database; the browser cannot name one.
import { NextResponse } from "next/server";
import { dispatchToken } from "@/lib/regenerate";
import { askedId, listRuns, readSaved, requestId, startResearch, startState, type StartState } from "@/lib/research-start";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";

const no = (status: number, error: string) => NextResponse.json({ error }, { status });
const notFound = () => no(404, "Not found.");

// The framework's own answer to another method (405, with the list of methods) would tell a stranger that the route is here.
export { notFound as DELETE, notFound as HEAD, notFound as OPTIONS, notFound as PATCH, notFound as PUT };

type Ready = { token: string; mode: "overview" | "comparison"; id: string; state: StartState };

/** Everything that must hold before a start, or the answer that says what does not. */
async function ready(readId: () => string | null | Promise<string | null>): Promise<Ready | NextResponse> {
  const supabase = await createClient();
  const role = await roleAnswer(supabase);
  if (role.error || role.data !== "owner") return notFound();
  const id = await readId();
  if (!id) return no(400, "The request could not be read.");
  let saved;
  try {
    saved = await readSaved(supabase, id);
  } catch {
    return no(502, "The saved request could not be read.");
  }
  if (!saved) return no(404, "This request is no longer stored.");
  if (saved.reported) return no(409, "This request already has its report. Save a new request.");
  const { mode } = saved;
  if (mode !== "overview" && mode !== "comparison") return no(409, "This request is not for a report, so it cannot start.");
  const token = dispatchToken();
  if (!token) return no(503, "Start is not set up on this site.");
  try {
    const now = new Date();
    return { token, mode, id, state: startState(await listRuns(token, now), saved.units, now) };
  } catch {
    return no(502, "The list of runs could not be read from GitHub, so nothing can start.");
  }
}

export async function GET(request: Request) {
  const found = await ready(() => requestId(new URL(request.url).searchParams.get("request")));
  return found instanceof NextResponse ? found : NextResponse.json(found.state);
}

export async function POST(request: Request) {
  const found = await ready(async () => askedId(await request.json().catch(() => null)));
  if (found instanceof NextResponse) return found;
  if (found.state.refusal) return no(429, found.state.refusal);
  try {
    if (!(await startResearch(found.token, found.mode, found.id))) return no(502, "GitHub did not accept the start. Nothing was started.");
  } catch {
    return no(502, "GitHub did not answer, so it is not known whether the run started. Look again in a minute.");
  }
  return NextResponse.json({ started: true }, { status: 202 });
}
