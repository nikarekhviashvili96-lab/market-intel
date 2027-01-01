// Keeping a valuation (SPEC-0028 REQ-2846, REQ-2856, section 4j; ADR-0121 point 11; PLAN-0019 T9b), the owner's alone. Asked by the lab after a
// "Generate" that gave a valuation, and by "Save my case", which sends a name; never by a slider. The browser sends what it sends for any
// calculation, the methods, and the print of the answer on its screen; it sends no figure. The server reads the stored inputs and calculates
// once more, compares the prints, and keeps its own answer: one row, and then, in a second write, the name.
//
// Answers: {is: "off"} the tables are not there (asked first, before anything is calculated) · {is: "kept", …} · {is: "not kept", why} ·
// {is: "unknown"} the database did not answer the writing. What the request says
// wrongly is a 400 with its reason, and a calculation that did not come is a 502: nothing was kept then either.
import { NextResponse } from "next/server";
import { readLabValuation } from "@/lib/companies/lab-ask";
import { METHODS } from "@/lib/companies/lab-words";
import { aboutOf, addName, addRow, dayOfPress, rowOf, tablesAre } from "@/lib/companies/saved-load";
import { cleanName, KEPT_WORDS, type Kept } from "@/lib/companies/saved-valuations";
import { LAB_PARTS } from "@/lib/companies/valuation";
import { storedInputs } from "@/lib/companies/valuation-inputs";
import { askedOf, HEADERS, no, notFound } from "@/lib/companies/valuation-request";
import { calculate, printOf } from "@/lib/companies/valuation-service";

export { notFound as DELETE, notFound as GET, notFound as HEAD, notFound as OPTIONS, notFound as PATCH, notFound as PUT };

const say = (kept: Kept) => NextResponse.json(kept, { headers: HEADERS });
const notKept = (why: string) => say({ is: "not kept", why });

export async function POST(request: Request) {
  const asked = await askedOf(request);
  if (asked instanceof NextResponse) return asked;
  const { supabase, sent, company, mine, years, lab, origin, cookie } = asked;
  const methods = METHODS.filter((one) => Array.isArray(sent.methods) && sent.methods.includes(one));
  if (!methods.length || methods.length !== (sent.methods as unknown[]).length) return no(400, "the request names a method that is not one");
  // the whole lab or nothing: a kept valuation opens with every view
  if (lab?.length !== LAB_PARTS.length) return no(400, "the request does not ask for the whole valuation");
  const name = sent.name === undefined ? null : cleanName(sent.name);
  if (sent.name !== undefined && name === null) return no(400, KEPT_WORDS.badName);
  try {
    if ((await tablesAre(supabase)) === "off") return say({ is: "off" });
    if (typeof sent.print !== "string" || !/^[0-9a-f]{64}$/.test(sent.print)) return no(400, "the request does not say which valuation is on the screen");
    const owner = (await supabase.auth.getUser()).data.user?.id;
    if (!owner) return notFound();
    const inputs = await storedInputs(supabase, company);
    if (!inputs) return no(409, "the inputs of this company are not ready yet");
    const about = await aboutOf(supabase, company, inputs.document);
    if (!about?.report) return notKept("no report of this company is stored that it could name");
    // it is not broken off when the page is left: the press was made
    const done = await calculate({ origin, cookie, inputs, mine, years, lab, stop: new AbortController().signal });
    if (!done.ok) return no(502, done.why);
    if (printOf(done.raw) !== sent.print) return notKept("what is stored of this company has changed since it was calculated. \u201cGenerate valuation\u201d makes it anew");
    const row = rowOf({ company, methods, day: dayOfPress(), inputs, done, valuation: readLabValuation(done.answer), named: about.named, report: about.report });
    if ("why" in row) return notKept(row.why as string);
    const added = await addRow(supabase, owner, row);
    if (added === "unknown") return say({ is: "unknown" });
    if ("why" in added) return notKept(added.why);
    // the result stands from here on: whatever happens to the name, the answer says that it is kept
    const named = name === null ? ({ is: "none" } as const) : await addName(supabase, owner, added.row.id, name).catch(() => ({ is: "failed", why: "the database did not answer" }) as const);
    return say({ is: "kept", id: added.row.id, on: added.row.kept_on, again: added.again, otherEngine: added.row.engine_version !== row.engine_version, named });
  } catch {
    return notKept("the database did not answer");
  }
}
