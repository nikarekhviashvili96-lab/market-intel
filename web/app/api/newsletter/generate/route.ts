// "Generate newsletter" (SPEC-0022 REQ-2205 to REQ-2208; SPEC-0019 REQ-1904, REQ-1914), the owner's alone: the session's
// role is asked of the database before anything else is read, and anyone else gets 401 or 403.
//   GET                                       the button's state: runs left today, when the next may start, the step a
//                                             run is on — GitHub's run list, as the digest's Regenerate reads it
//   GET ?choice=since|range|month&skip=1|0…   what a choice holds, in the form's words — the database only
//   POST {choice, from, to, month, skip}      one start: the choice checked again, a choice with nothing to write from
//                                             refused before anything is stored or started, then the limits
import { NextResponse } from "next/server";
import { generateState, readChoice, startNewsletter, storeRequest } from "@/lib/newsletter-generate";
import { dispatchToken } from "@/lib/regenerate";
import { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

const no = (status: number, error: string, more: object = {}) => NextResponse.json({ ...more, error }, { status });

async function notTheOwner(supabase: Supabase): Promise<NextResponse | null> {
  const answer = await supabase.schema("core").rpc("app_role");
  if (answer.error) return no(503, "Could not check who you are.");
  if (answer.data === null) return no(401, "Log in first.");
  return answer.data === "owner" ? null : no(403, "Only the site's owner can generate a newsletter.");
}

const NOT_SET_UP = "Generate is not set up on this site.";
const NO_GITHUB = "GitHub could not be reached.";
const NO_COUNT = "The Radar items could not be counted.";

export async function GET(request: Request) {
  const supabase = await createClient();
  const refused = await notTheOwner(supabase);
  if (refused) return refused;
  const query = new URL(request.url).searchParams;
  if (query.has("choice")) {
    const skip = query.get("skip");
    try {
      const choice = await readChoice(supabase, { ...Object.fromEntries(query), skip: skip === "1" ? true : skip === "0" ? false : null }, new Date());
      return "error" in choice ? no(400, choice.error) : NextResponse.json(choice);
    } catch {
      return no(502, NO_COUNT);
    }
  }
  const token = dispatchToken();
  if (!token) return no(503, NOT_SET_UP);
  try {
    return NextResponse.json(await generateState(token, new Date()));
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
    choice = await readChoice(supabase, asked, new Date());
  } catch {
    return no(502, NO_COUNT);
  }
  if ("error" in choice) return no(400, choice.error);
  if (choice.refusal) return no(409, choice.refusal);

  const token = dispatchToken();
  if (!token) return no(503, NOT_SET_UP);
  let state;
  try {
    state = await generateState(token, new Date());
  } catch {
    return no(502, NO_GITHUB);
  }
  if (state.reason !== "ok") {
    const why = { running: "A run is still going.", limit: "No runs left today.", cooldown: "Wait 30 minutes after the last run." }[state.reason];
    return no(429, why, state);
  }
  const owner = (await supabase.auth.getUser()).data.user?.id;
  if (!owner) return no(401, "Log in first.");
  let id;
  try {
    id = await storeRequest(supabase, owner, choice);
  } catch {
    return no(502, "The request could not be stored.");
  }
  if (id === null) return no(429, "Generate was pressed a moment ago. Wait a minute, then look again.");
  try {
    if (!(await startNewsletter(token, id))) return no(502, "GitHub refused the run.");
  } catch {
    return no(502, NO_GITHUB);
  }
  return NextResponse.json({ ...state, remaining: state.remaining - 1 }, { status: 202 });
}
