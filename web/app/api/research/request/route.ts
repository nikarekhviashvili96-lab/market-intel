// "Save request" on the Research form (SPEC-0025 REQ-2502, AC-2502; PLAN-0016 T6), the owner's alone: the session's role
// is asked of the database before the request is even looked at, and anyone else gets "not found", as on the pages. The
// request is checked again here and stored under the owner's own session; nothing is started and nothing outside is
// asked. Until the table is on the live database (T3) every save ends in the plain sentence below.
import { NextResponse } from "next/server";
import { readRequest } from "@/lib/research-request";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";

const no = (status: number, error: string) => NextResponse.json({ error }, { status });
const NOT_SAVED = "The request could not be saved. Nothing was stored and nothing was started.";

const notFound = () => no(404, "Not found.");

// The framework's own answer to another method (405, with the list of methods) would tell a stranger that the route is here.
export { notFound as DELETE, notFound as GET, notFound as HEAD, notFound as OPTIONS, notFound as PATCH, notFound as PUT };

export async function POST(request: Request) {
  const supabase = await createClient();
  const role = await roleAnswer(supabase);
  if (role.error || role.data !== "owner") return notFound();
  const asked = readRequest(await request.json().catch(() => null));
  if ("error" in asked) return no(400, asked.error);
  try {
    const owner = (await supabase.auth.getUser()).data.user?.id;
    if (!owner) return no(401, "Log in first.");
    const stored = await supabase.schema("markets").from("research_requests").insert({ ...asked, created_by: owner }).select("id").single();
    const id: unknown = stored.data?.id;
    return stored.error || typeof id !== "string" ? no(502, NOT_SAVED) : NextResponse.json({ id }, { status: 201 });
  } catch {
    return no(502, NOT_SAVED);
  }
}
