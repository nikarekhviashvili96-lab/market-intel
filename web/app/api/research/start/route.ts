// "Start research" and "Try again" (SPEC-0025 REQ-2501, REQ-2502, REQ-2508; PLAN-0016 T8 and its deviations of 2026-12-29),
// the owner's alone: the role is asked of the database before anything else, and anyone else gets "not found", as on the
// pages. One press does it all: the request is checked, the limits are held, and only then is it stored and the run started.
//   {country, topic, focus}   the form
//   {again: <id>}             the same request once more, read from the database, as a new one
// A press that a limit refuses stores nothing. The browser cannot name a mode.
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isRecord } from "@/lib/issues";
import { dispatchToken } from "@/lib/regenerate";
import { loadNewest } from "@/lib/research";
import { heldState, NO_LIST, NOT_SET_UP } from "@/lib/research-live";
import { countryMeant } from "@/lib/research-countries";
import { isTopic, readRequest, TOPICS, type NewRequest } from "@/lib/research-request";
import { deleteSaved, idIn, listRuns, startResearch, startState, storeOnce } from "@/lib/research-start";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";

const no = (status: number, error: string) => NextResponse.json({ error }, { status });
const notFound = () => no(404, "Not found.");

// The framework's own answer to another method (405, with the list of methods) would tell a stranger that the route is here.
export { notFound as DELETE, notFound as GET, notFound as HEAD, notFound as OPTIONS, notFound as PATCH, notFound as PUT };

/** The request a press asks for, or the answer that says what is wrong with it. */
async function askedOf(supabase: SupabaseClient, sent: unknown): Promise<NewRequest | NextResponse> {
  let fields = sent;
  if (isRecord(sent) && Object.hasOwn(sent, "again")) {
    const id = idIn(sent, "again");
    if (!id) return no(400, "The request could not be read.");
    const stored = await supabase.schema("markets").from("research_requests").select("country, topic, own_topic, focus").eq("id", id).limit(1);
    if (stored.error) return no(502, "The earlier request could not be read.");
    const row = stored.data.at(0);
    if (!row) return no(404, "This request is no longer stored.");
    const country = countryMeant(String(row.country)); // stored before the field knew the list, maybe with a mistake in it
    if (!country) return no(400, "The country of this request is not in the list. Start the report from the form.");
    fields = { country: country.name, topic: isTopic(row.topic) ? TOPICS[row.topic] : row.own_topic, focus: row.focus };
  }
  const asked = readRequest(fields);
  return "error" in asked ? no(400, asked.error) : asked;
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const role = await roleAnswer(supabase);
  if (role.error || role.data !== "owner") return notFound();
  const asked = await askedOf(supabase, await request.json().catch(() => null));
  if (asked instanceof NextResponse) return asked;

  const token = dispatchToken();
  if (!token) return no(503, NOT_SET_UP);
  const runs = await listRuns(token, new Date()).catch(() => null);
  if (!runs) return no(502, NO_LIST);
  const now = new Date();
  const { refusal } = startState(runs, now);
  if (refusal) {
    const newest = await loadNewest(supabase).catch(() => null); // only for the words: is it the last run tidying up?
    return no(429, heldState(newest?.entry ?? null, runs, now).refusal ?? refusal);
  }

  let id;
  try {
    const owner = (await supabase.auth.getUser()).data.user?.id;
    if (!owner) return no(401, "Log in first.");
    id = await storeOnce(supabase, owner, asked);
  } catch {
    return no(502, "The request could not be saved, so nothing was started. Try again in a few minutes.");
  }
  if (!id) return no(409, "A report was started a moment ago.");
  let accepted;
  try {
    accepted = await startResearch(token, id);
  } catch {
    // no answer or an error of GitHub's own: it may have started, so the request stays, and the card finds out
    return NextResponse.json({ started: true, unsure: "GitHub did not answer, so it is not yet known whether the work has started. This card will tell in two minutes." }, { status: 202 });
  }
  if (accepted) return NextResponse.json({ started: true }, { status: 202 });
  const gone = async () => (await deleteSaved(supabase, id, false)) === "done";
  const left = (await gone()) || (await gone()) ? "Try again in a few minutes." : "The request is still stored: in two minutes it stands here as an attempt that never started, with Try again and Delete.";
  return no(502, `GitHub did not accept the start, so nothing was started. ${left}`);
}
