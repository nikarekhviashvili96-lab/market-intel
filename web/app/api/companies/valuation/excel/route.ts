// The Excel file of a valuation (2027-01-02), the owner's alone, asked by "Save as Excel". Two ways in, and both end in the same file:
//  - what stands on the screen: the browser sends what it sends for any calculation and the print of the answer it shows. The server calculates
//    once more; only where the print is the same is the file made, so it never differs from the screen in silence;
//  - a kept valuation, by its number: the file is made from the kept row alone, its request, its answer and its day. No figure of today is read.
// Nothing is written or kept here.
import { NextResponse } from "next/server";
import { UUID } from "@/lib/companies/load";
import { aboutOf, keptForExcel } from "@/lib/companies/saved-load";
import { storedInputs } from "@/lib/companies/valuation-inputs";
import { askedOf, HEADERS, no, notFound } from "@/lib/companies/valuation-request";
import { calculate, excelOf, printOf } from "@/lib/companies/valuation-service";

export { notFound as DELETE, notFound as GET, notFound as HEAD, notFound as OPTIONS, notFound as PATCH, notFound as PUT };

/** The calculation's ten seconds and the file's thirty, with the reading before them. */
export const maxDuration = 60;

export async function POST(request: Request) {
  const asked = await askedOf(request);
  if (asked instanceof NextResponse) return asked;
  const { supabase, sent, company, mine, years, lab, origin, cookie } = asked;
  const way = { origin, cookie, stop: request.signal };
  let made;
  try {
    if (sent.kept !== undefined) {
      if (typeof sent.kept !== "string" || !UUID.test(sent.kept)) return no(400, "the request names no kept valuation");
      const kept = await keptForExcel(supabase, sent.kept, company);
      if (!kept) return no(404, "this kept valuation is not there");
      made = await excelOf({ ...way, company: kept.name, request: kept.request, kept });
    } else {
      if (typeof sent.print !== "string" || !/^[0-9a-f]{64}$/.test(sent.print)) return no(400, "the request does not say which valuation is on the screen");
      const inputs = await storedInputs(supabase, company);
      const about = inputs && (await aboutOf(supabase, company, inputs));
      if (!inputs || !about) return no(409, "the inputs of this company are not ready yet");
      const done = await calculate({ ...way, inputs, mine, years, lab });
      if (!done.ok) return no(502, done.why);
      if (printOf(done.raw) !== sent.print) return no(409, "this valuation comes out differently now than when it was calculated. \u201cGenerate valuation\u201d makes it anew");
      made = await excelOf({ ...way, company: about.named.name, request: done.request });
    }
  } catch {
    return no(502, "the stored figures could not be read");
  }
  if (!made.ok) return no(502, made.why);
  return new NextResponse(made.file, {
    headers: { ...HEADERS, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${made.name}"`, "X-Content-Type-Options": "nosniff" },
  });
}
