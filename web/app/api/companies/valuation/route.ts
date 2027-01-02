// One calculation for the valuation block (SPEC-0027 REQ-2701 to REQ-2703; ADR-0120), the owner's alone: the role is asked of the
// database before anything else, and anyone else gets "not found", as on the pages. {company, mine} is all the block sends; the lab adds `years` and `lab`. The stored
// inputs are read through `ownerOnly()`, the calculation is asked with a signed request, and nothing is written or kept: a slider's move ends here.
// A valuation is kept by ./kept/route.ts alone.
import { NextResponse } from "next/server";
import { PRINT_HEADER } from "@/lib/companies/lab-ask";
import { canBePriced } from "@/lib/companies/newest-close";
import { storedInputs } from "@/lib/companies/valuation-inputs";
import { askedOf, HEADERS, no, notFound } from "@/lib/companies/valuation-request";
import { calculate, printOf } from "@/lib/companies/valuation-service";

// The framework's own answer to another method would name the methods this route takes. That a route is here can still be told from the
// form of this answer, which is not the page's; nothing behind it can.
export { notFound as DELETE, notFound as GET, notFound as HEAD, notFound as OPTIONS, notFound as PATCH, notFound as PUT };

export async function POST(request: Request) {
  const asked = await askedOf(request);
  if (asked instanceof NextResponse) return asked;
  const { supabase, company, mine, years, lab, origin, cookie } = asked;
  let inputs;
  try {
    inputs = await storedInputs(supabase, company);
  } catch {
    return no(502, "the stored figures could not be read");
  }
  if (!inputs) return no(409, "the inputs of this company are not ready yet");
  const done = await calculate({ origin, cookie, inputs, mine, years, lab, stop: request.signal });
  if (!done.ok) return no(502, done.why);
  // without a price the page says that it comes with the next update (D-783) only where that is true: a ticker whose dollar closes can be stored
  const ticker = (inputs.document as { ticker?: unknown } | null)?.ticker;
  const comes = inputs.market.close === null && (await canBePriced(supabase, typeof ticker === "string" ? ticker : null).catch(() => false));
  return NextResponse.json(comes ? { ...done.answer, price_comes: true } : done.answer, { headers: { ...HEADERS, [PRINT_HEADER]: printOf(done.raw) } });
}
