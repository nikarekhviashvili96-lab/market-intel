// What the two routes of the valuation do before they calculate (SPEC-0027 REQ-2701, REQ-2703; SPEC-0028 REQ-2846): who asks, from where, and
// whether everything the browser sent is of the list. app/api/companies/valuation calculates; app/api/companies/valuation/kept calculates and
// keeps. Both ask the same questions in the same words, here. Server only.
import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { isRecord } from "@/lib/issues";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";
import { UUID } from "./load";
import { readLabParts, type LabPart, type Mine, type TypedYears } from "./valuation";
import { readMine, readYears } from "./valuation-address";
import { isSetUp, otherCookies, ownOrigin } from "./valuation-service";

export const HEADERS = { "Cache-Control": "no-store" };
export const no = (status: number, error: string) => NextResponse.json({ error }, { status, headers: HEADERS });
export const notFound = () => no(404, "Not found.");

/** A request comes from this site's own page: a page elsewhere cannot send this type unasked, and a browser says where a call comes from. */
const fromOwnPage = ({ headers }: Request) =>
  /^application\/json\s*(;|$)/i.test(headers.get("content-type") ?? "") && ["same-origin", null].includes(headers.get("sec-fetch-site"));

export type Asked = { supabase: SupabaseClient; /** Everything that was sent, as it was sent. */ sent: Record<string, unknown>; company: string; mine: Mine; years: TypedYears | null; lab: LabPart[] | null; origin: string; cookie: string };

/** The checked request, or the answer that refuses it. Nothing but the role is read before the request has passed. */
export async function askedOf(request: Request): Promise<Asked | NextResponse> {
  const supabase = await createClient();
  const role = await roleAnswer(supabase);
  if (role.error || role.data !== "owner" || !fromOwnPage(request) || !isSetUp()) return notFound();
  const sent: unknown = await request.json().catch(() => null);
  if (!isRecord(sent) || typeof sent.company !== "string" || !UUID.test(sent.company)) return no(400, "the request names no company");
  const mine = readMine(sent.mine);
  if (!mine) return no(400, "one of the assumptions is not a number of the list");
  // the lab's two additions, each checked as the values above are: years typed for one case, and the parts of the lab wanted
  const years = sent.years === undefined ? null : readYears(sent.years);
  if (sent.years !== undefined && !years) return no(400, "one of the typed years is not a number of the list");
  const lab = sent.lab === undefined ? null : readLabParts(sent.lab);
  if (sent.lab !== undefined && !lab) return no(400, "the request names a part of the lab that is not one");
  const origin = ownOrigin(request.url);
  if (!origin) return no(400, "this address is not the site's own");
  return { supabase, sent, company: sent.company, mine, years, lab, origin, cookie: otherCookies(request.headers.get("cookie") ?? "") };
}
