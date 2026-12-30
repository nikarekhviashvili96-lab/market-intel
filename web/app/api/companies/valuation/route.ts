// One calculation for the valuation block (SPEC-0027 REQ-2701 to REQ-2703; ADR-0120), the owner's alone: the role is asked of the
// database before anything else, and anyone else gets "not found", as on the pages. {company, mine} is all the page sends. The stored
// inputs are read through `ownerOnly()`, the calculation is asked with a signed request, and nothing is written or kept.
import { NextResponse } from "next/server";
import { UUID } from "@/lib/companies/load";
import { readMine } from "@/lib/companies/valuation-address";
import { storedInputs } from "@/lib/companies/valuation-inputs";
import { calculate, isSetUp, otherCookies, ownOrigin } from "@/lib/companies/valuation-service";
import { formatDate } from "@/lib/format";
import { isRecord } from "@/lib/issues";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";

const HEADERS = { "Cache-Control": "no-store" };
const no = (status: number, error: string) => NextResponse.json({ error }, { status, headers: HEADERS });
const notFound = () => no(404, "Not found.");

// The framework's own answer to another method would tell a stranger that the route is here.
export { notFound as DELETE, notFound as GET, notFound as HEAD, notFound as OPTIONS, notFound as PATCH, notFound as PUT };

/** A request comes from this site's own page: a page elsewhere cannot send this type unasked, and a browser says where a call comes from. */
const fromOwnPage = ({ headers }: Request) =>
  /^application\/json\s*(;|$)/i.test(headers.get("content-type") ?? "") && ["same-origin", null].includes(headers.get("sec-fetch-site"));
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export async function POST(request: Request) {
  const supabase = await createClient();
  const role = await roleAnswer(supabase);
  if (role.error || role.data !== "owner" || !fromOwnPage(request) || !isSetUp()) return notFound();
  const sent: unknown = await request.json().catch(() => null);
  if (!isRecord(sent) || typeof sent.company !== "string" || !UUID.test(sent.company)) return no(400, "the request names no company");
  const mine = readMine(sent.mine);
  if (!mine) return no(400, "one of the assumptions is not a number of the list");
  const origin = ownOrigin(request.url);
  if (!origin) return no(400, "this address is not the site's own");
  let inputs;
  try {
    inputs = await storedInputs(supabase, sent.company);
  } catch {
    return no(502, "the stored figures could not be read");
  }
  if (!inputs) return no(409, "the inputs of this company are not ready yet");
  const day = inputs.request.figures.price_day;
  const done = await calculate({ origin, cookie: otherCookies(request.headers.get("cookie") ?? ""), inputs, mine, priceDay: typeof day === "string" && DAY.test(day) ? formatDate(day) : null });
  return done.ok ? NextResponse.json(done.answer, { headers: HEADERS }) : no(502, done.why);
}
