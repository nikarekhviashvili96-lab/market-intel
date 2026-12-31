// The suggestions of the box on the list of companies (SPEC-0026 REQ-2602): GET ?q=<what was typed>. The owner's alone, as the route that
// adds: the role is asked first, and anyone else gets "not found". It reads one stored list; nothing is asked outside, stored or logged.
import { NextResponse, type NextRequest } from "next/server";
import { searchCompanies } from "@/lib/companies/search";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";

const notFound = () => NextResponse.json({ error: "Not found." }, { status: 404 });
export { notFound as DELETE, notFound as HEAD, notFound as OPTIONS, notFound as PATCH, notFound as POST, notFound as PUT };

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const role = await roleAnswer(supabase);
  if (role.error || role.data !== "owner") return notFound();
  return NextResponse.json(await searchCompanies(supabase, new URL(request.url).searchParams.get("q")), { headers: { "Cache-Control": "private, no-store" } });
}
