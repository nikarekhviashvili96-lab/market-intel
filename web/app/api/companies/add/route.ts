// "Add" on the list of companies (SPEC-0026 REQ-2602, REQ-2625; PLAN-0017 T9), the owner's alone: the role is asked of the database
// before anything else, and anyone else gets "not found", as on the pages. {ticker} is all a press sends. What refuses it is asked
// first, and only then is the wish stored and the run started; the browser cannot name a mode. No answer of GitHub or of the
// database is ever shown.
import { NextResponse } from "next/server";
import { askedJustNow, dayIsFull, isReading, onTheSite, startReading, storeWish } from "@/lib/companies/add";
import { BAD_TICKER, cleanTicker } from "@/lib/companies/ask";
import { isRecord } from "@/lib/issues";
import { dispatchToken } from "@/lib/regenerate";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";

const no = (status: number, error: string, more: object = {}) => NextResponse.json({ error, ...more }, { status });
const notFound = () => no(404, "Not found.");

// The framework's own answer to another method (405, with the list of methods) would tell a stranger that the route is here.
export { notFound as DELETE, notFound as GET, notFound as HEAD, notFound as OPTIONS, notFound as PATCH, notFound as PUT };

/** A press comes from this site's own page: a page elsewhere cannot send this type unasked, and a browser says where a call comes from. */
const fromOwnPage = ({ headers }: Request) =>
  /^application\/json\s*(;|$)/i.test(headers.get("content-type") ?? "") && ["same-origin", null].includes(headers.get("sec-fetch-site"));

export async function POST(request: Request) {
  const supabase = await createClient();
  const role = await roleAnswer(supabase);
  if (role.error || role.data !== "owner" || !fromOwnPage(request)) return notFound();
  const sent: unknown = await request.json().catch(() => null);
  const ticker = isRecord(sent) && Object.keys(sent).length === 1 ? cleanTicker(sent.ticker) : null;
  if (!ticker) return no(400, BAD_TICKER);

  try {
    const link = await onTheSite(supabase, ticker);
    if (link) return no(409, `${ticker} is already on the site.`, { link });
    if (await dayIsFull(supabase, new Date())) return no(429, "Ten new companies a day is the limit, those added by hand included. Add the next one after midnight in Tbilisi.");
    if (await askedJustNow(supabase)) return no(409, "A company was asked for less than two minutes ago. Add the next one in a moment.");
  } catch {
    return no(502, "The stored companies could not be read, so nothing was started. Try again in a few minutes.");
  }

  const token = dispatchToken();
  if (!token) return no(503, "Adding a company is not set up on this site.");
  try {
    if (await isReading(token)) return no(409, "The last reading is still going on. Add the next company when it has ended, usually within a few minutes.");
  } catch {
    return no(502, "GitHub, where the companies are read, cannot be reached just now, so nothing was started. Try again in a few minutes.");
  }

  let stored;
  try {
    const owner = (await supabase.auth.getUser()).data.user?.id;
    if (!owner) return no(401, "Log in first.");
    stored = await storeWish(supabase, owner, ticker);
  } catch {
    return no(502, `${ticker} could not be saved, so nothing was started. Try again in a few minutes.`);
  }
  if (stored === "joined") return NextResponse.json({ started: true }, { status: 202 });
  try {
    if (await startReading(token)) return NextResponse.json({ started: true }, { status: 202 });
  } catch {
    return NextResponse.json({ started: true, unsure: `GitHub did not answer, so it is not known yet whether the reading of ${ticker} has started. This list will show it.` }, { status: 202 });
  }
  return no(502, `GitHub did not accept the start, so nothing is being read. ${ticker} stays in the list; press Add for it again in two minutes.`, { stored: true });
}
