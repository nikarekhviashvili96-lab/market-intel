// Generate of a country page's "What is happening" (SPEC-0018 REQ-1810, REQ-1812, REQ-1814; ADR-0115 decision 5), the
// owner's alone: the session's role is asked of the database before anything else is read, and anyone else gets 401 or 403.
//   GET ?country=kz    the button's state: runs left today, when the next may start, the step a run is on; or, alone,
//                      `refusal`: why no analysis can be written for this country today
//   POST {country}     one start: the country matched against the fixed list, the two refusals, then the limits
import { NextResponse } from "next/server";
import { analysisCountry, analysisState, refusalOf, startAnalysis, type AnalysisCountry } from "@/lib/country-generate";
import { dispatchToken } from "@/lib/regenerate";
import { createClient } from "@/lib/supabase/server";

const no = (status: number, error: string, more: object = {}) => NextResponse.json({ ...more, error }, { status });
const NO_GITHUB = "GitHub could not be reached.";

/** Everything both methods ask before GitHub: who, which country, and whether a text can be written at all. */
async function before(asked: () => Promise<unknown>): Promise<NextResponse | { country: AnalysisCountry; refusal: string | null }> {
  const supabase = await createClient();
  const answer = await supabase.schema("core").rpc("app_role");
  if (answer.error) return no(503, "Could not check who you are.");
  if (answer.data === null) return no(401, "Log in first.");
  if (answer.data !== "owner") return no(403, "Only the site's owner can generate an analysis.");
  const country = analysisCountry(await asked());
  if (!country) return no(400, "This country is not on the list.");
  try {
    return { country, refusal: await refusalOf(supabase, country, new Date()) };
  } catch {
    return no(502, "The figures could not be read.");
  }
}

export async function GET(request: Request) {
  const known = await before(async () => new URL(request.url).searchParams.get("country"));
  if (known instanceof NextResponse) return known;
  if (known.refusal) return NextResponse.json({ refusal: known.refusal });
  const token = dispatchToken();
  if (!token) return no(503, "Generate is not set up on this site.");
  try {
    return NextResponse.json(await analysisState(token, new Date()));
  } catch {
    return no(502, NO_GITHUB);
  }
}

export async function POST(request: Request) {
  const known = await before(async () => ((await request.json().catch(() => null)) as { country?: unknown } | null)?.country);
  if (known instanceof NextResponse) return known;
  if (known.refusal) return no(409, known.refusal);
  const token = dispatchToken();
  if (!token) return no(503, "Generate is not set up on this site.");
  try {
    const state = await analysisState(token, new Date());
    if (state.reason !== "ok") {
      const why = { running: "A run is still going.", limit: "No runs left today.", cooldown: "Wait 5 minutes after the last run ended." }[state.reason];
      return no(429, why, state);
    }
    if (!(await startAnalysis(token, known.country))) return no(502, "GitHub refused the run.");
    return NextResponse.json({ ...state, remaining: state.remaining - 1 }, { status: 202 });
  } catch {
    return no(502, NO_GITHUB);
  }
}
