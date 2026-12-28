// "Generate" at Markets → Weekly (SPEC-0020 REQ-2009; PLAN-0011 T11; SPEC-0019 REQ-1904, REQ-1914), the owner's alone:
// the session's role is asked of the database before anything else is read, and anyone else gets 401 or 403. It is the
// regulatory newsletter's route (app/api/newsletter/generate/route.ts) for the kind "weekly": the kind is this route's
// own word — the place sets it, nothing the browser sends does — and the limits are the Weekly's own count (2026-12-28).
//   GET                   the button's state: runs left today, when the next may start, the step a run is on
//   GET ?week=last|<Friday>   what a week holds, in the form's words, and the list of past weeks — the database only
//   GET ?week=own&from=…&to=…   the same for the owner's own dates (PLAN-0011, 2026-12-28)
//   POST {week: "own", from, to}   a start for them: both dates checked again, then as below
//   POST {week, friday}   one start: the week checked again (and that it is still the Friday the form showed), a week a
//                         run could not write from refused before anything is stored or started, then the
//                         quiet time around each 3rd and the limits
import { NextResponse } from "next/server";
import { storeRequest } from "@/lib/newsletter-generate";
import { dispatchToken } from "@/lib/regenerate";
import { createClient } from "@/lib/supabase/server";
import { readWeeklyChoice, startWeekly, weeklyState } from "@/lib/weekly-generate";

type Supabase = Awaited<ReturnType<typeof createClient>>;

const KIND = "weekly";

const no = (status: number, error: string, more: object = {}) => NextResponse.json({ ...more, error }, { status });

async function notTheOwner(supabase: Supabase): Promise<NextResponse | null> {
  const answer = await supabase.schema("core").rpc("app_role");
  if (answer.error) return no(503, "Could not check who you are.");
  if (answer.data === null) return no(401, "Log in first.");
  return answer.data === "owner" ? null : no(403, "Only the site's owner can generate a letter.");
}

const NOT_SET_UP = "Generate is not set up on this site.";
const NO_GITHUB = "GitHub could not be reached.";
const NO_COUNT = "The week's closes and posts could not be counted.";

export async function GET(request: Request) {
  const supabase = await createClient();
  const refused = await notTheOwner(supabase);
  if (refused) return refused;
  const query = new URL(request.url).searchParams;
  if (query.has("week")) {
    try {
      const choice = await readWeeklyChoice(supabase, { week: query.get("week"), from: query.get("from"), to: query.get("to") }, new Date());
      return "error" in choice ? no(400, choice.error) : NextResponse.json(choice);
    } catch {
      return no(502, NO_COUNT);
    }
  }
  const token = dispatchToken();
  if (!token) return no(503, NOT_SET_UP);
  try {
    return NextResponse.json(await weeklyState(token, new Date()));
  } catch {
    return no(502, NO_GITHUB);
  }
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const refused = await notTheOwner(supabase);
  if (refused) return refused;
  const asked: unknown = await request.json().catch(() => null);
  if (typeof asked !== "object" || asked === null) return no(400, "The request could not be read.");
  let choice;
  try {
    choice = await readWeeklyChoice(supabase, asked, new Date());
  } catch {
    return no(502, NO_COUNT);
  }
  if ("error" in choice) return no(400, choice.error);
  // the form says which Friday it showed: "last" means another week once a Friday has passed. Compared, never stored.
  const shown = (asked as { friday?: unknown }).friday;
  if (shown !== undefined && shown !== choice.friday) return no(409, "The last finished week has changed since the form was opened. Open the form again. No letter was started, and no run was used.");
  if (choice.refusal) return no(409, choice.refusal);

  const token = dispatchToken();
  if (!token) return no(503, NOT_SET_UP);
  let state;
  try {
    state = await weeklyState(token, new Date());
  } catch {
    return no(502, NO_GITHUB);
  }
  if (state.closed) return no(429, state.closed, state);
  if (state.reason !== "ok") {
    const why = { running: "A run is still going.", limit: "No runs left today.", cooldown: "Wait 30 minutes after the last run." }[state.reason];
    return no(429, why, state);
  }
  const owner = (await supabase.auth.getUser()).data.user?.id;
  if (!owner) return no(401, "Log in first.");
  let id;
  try {
    id = await storeRequest(supabase, owner, { start: choice.start, end: choice.end, skip: false }, KIND);
  } catch {
    return no(502, "The request could not be stored.");
  }
  if (id === null) return no(429, "Generate was pressed a moment ago. Wait a minute, then look again.");
  try {
    if (!(await startWeekly(token, id))) return no(502, "GitHub refused the run.");
  } catch {
    return no(502, NO_GITHUB);
  }
  return NextResponse.json({ ...state, remaining: state.remaining - 1 }, { status: 202 });
}
