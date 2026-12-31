// "Add" on the list of companies (SPEC-0026 REQ-2602, REQ-2625; PLAN-0017 T9), the owner's alone: the role is asked of the database
// before anything else, and anyone else gets "not found", as on the pages. {ticker} is all a press sends; Compare adds
// {comparison: true}, and then the company is read for comparisons only and must stand in the SEC's stored list. What refuses it is asked
// first, and only then is the wish stored and the run started; the browser cannot name a mode. No answer of GitHub or of the
// database is ever shown.
import { NextResponse } from "next/server";
import { askedJustNow, dayIsFull, isListed, isReading, isWaiting, onTheSite, putOnList, startReading, storeForComparison, storeWish } from "@/lib/companies/add";
import { BAD_TICKER, cleanTicker, DAY_FULL } from "@/lib/companies/ask";
import { linkOf } from "@/lib/companies/list";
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
  const forComparison = isRecord(sent) && sent.comparison === true;
  const ticker = isRecord(sent) && Object.keys(sent).length === (forComparison ? 2 : 1) ? cleanTicker(sent.ticker) : null;
  if (!ticker) return no(400, BAD_TICKER);
  const owner = async () => (await supabase.auth.getUser()).data.user?.id;

  try {
    const there = await onTheSite(supabase, ticker);
    if (there && forComparison) return NextResponse.json({ there: true });
    if (there?.for_comparison) {
      // read for a comparison before: the press puts it on the list, and nothing is read again
      const his = await owner();
      if (!his) return no(401, "Log in first.");
      if (await putOnList(supabase, his, there.id)) return NextResponse.json({ listed: linkOf(there) });
      return no(502, `${ticker} could not be put on the list. Try again in a few minutes.`);
    }
    if (there) return no(409, `${ticker} is already on the site.`, { link: linkOf(there) });
    if (forComparison && !(await isListed(supabase, ticker))) return no(400, `The site’s copy of the SEC’s list has no company with the ticker ${ticker}. Nothing was asked for.`);
    if (await dayIsFull(supabase, new Date(), ticker)) return no(429, `${DAY_FULL} Add the next one after midnight in Tbilisi.`);
    if (!forComparison && (await askedJustNow(supabase))) return no(409, "A company was asked for less than two minutes ago. Add the next one in a moment.");
  } catch {
    return no(502, "The stored companies could not be read, so nothing was started. Try again in a few minutes.");
  }

  const token = dispatchToken();
  if (!token) return no(503, "Adding a company is not set up on this site.");
  try {
    if (forComparison ? await isReading(token).then(() => false) : await isReading(token)) return no(409, "The last reading is still going on. Add the next company when it has ended, usually within a few minutes.");
  } catch {
    return no(502, "GitHub, where the companies are read, cannot be reached just now, so nothing was started. Try again in a few minutes.");
  }

  let stored;
  try {
    const his = await owner();
    if (!his) return no(401, "Log in first.");
    if (forComparison) {
      await storeForComparison(supabase, his, ticker);
      // asked after the wish is stored: a run that waits now will read it; one that goes may have looked already
      stored = (await isWaiting(token).catch(() => false)) ? "joined" : "start";
    } else stored = await storeWish(supabase, his, ticker);
  } catch {
    return no(502, `${ticker} could not be saved, so nothing was started. Try again in a few minutes.`);
  }
  if (stored === "joined") return NextResponse.json({ started: true }, { status: 202 });
  try {
    if (await startReading(token)) return NextResponse.json({ started: true }, { status: 202 });
  } catch {
    return NextResponse.json({ started: true, unsure: `GitHub did not answer, so it is not known yet whether the reading of ${ticker} has started. This list will show it.` }, { status: 202 });
  }
  return no(502, `GitHub did not accept the start, so nothing is being read. ${forComparison ? "Try again" : `${ticker} stays in the list; press Add for it again`} in two minutes.`, { stored: true });
}
