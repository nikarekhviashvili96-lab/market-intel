// SPEC-0008 REQ-810, REQ-813: the digest's Regenerate. GET — the state for the button (runs left today, when the next
// may start, the latest run and the step it is on); POST — start one. Both only for the owner: the session's role is asked of the database
// (`core.app_role()`), and anyone else gets 401 (not logged in) or 403. The limits come from lib/regenerate.ts.
import { NextResponse } from "next/server";
import { allowance, dispatchToken, listRuns, runPhase, startRegenerate, type RegenState } from "@/lib/regenerate";
import { createClient } from "@/lib/supabase/server";

async function ownerOnly(): Promise<NextResponse | null> {
  const supabase = await createClient();
  const answer = await supabase.schema("core").rpc("app_role");
  if (answer.error) return NextResponse.json({ error: "Could not check who you are." }, { status: 503 });
  if (answer.data === null) return NextResponse.json({ error: "Log in first." }, { status: 401 });
  if (answer.data !== "owner") return NextResponse.json({ error: "Only the site's owner can regenerate the digest." }, { status: 403 });
  return null;
}

async function state(token: string): Promise<RegenState> {
  const runs = await listRuns(token);
  const latest = runs[0] ?? null;
  // a run still going: which step it is on (Fetching news → Writing → Checking), for the button
  const phase = latest && latest.status !== "completed" ? await runPhase(token, latest.id) : null;
  return { ...allowance(runs, new Date()), latest, phase };
}

export async function GET() {
  const refused = await ownerOnly();
  if (refused) return refused;
  const token = dispatchToken();
  if (!token) return NextResponse.json({ error: "Regenerate is not set up on this site." }, { status: 503 });
  try {
    return NextResponse.json(await state(token));
  } catch {
    return NextResponse.json({ error: "GitHub could not be reached." }, { status: 502 });
  }
}

export async function POST() {
  const refused = await ownerOnly();
  if (refused) return refused;
  const token = dispatchToken();
  if (!token) return NextResponse.json({ error: "Regenerate is not set up on this site." }, { status: 503 });
  try {
    const now = await state(token);
    if (now.reason !== "ok") {
      const why = { running: "A run is still going.", limit: "No runs left today.", cooldown: "Wait for the cooldown." }[now.reason];
      return NextResponse.json({ ...now, error: why }, { status: 429 });
    }
    if (!(await startRegenerate(token))) return NextResponse.json({ error: "GitHub refused the run." }, { status: 502 });
    return NextResponse.json({ ...now, remaining: now.remaining - 1, startedAt: new Date().toISOString() }, { status: 202 });
  } catch {
    return NextResponse.json({ error: "GitHub could not be reached." }, { status: 502 });
  }
}
