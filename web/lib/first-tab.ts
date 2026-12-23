// A section's bare address (/news, /regulatory; SPEC-0018 REQ-1817), answered by a route handler: to the first tab this
// reader sees, for now — the tab depends on who asks and may change — and "not found" for a reader who sees none. The
// role is asked as on every page; signed out, proxy.ts has already sent the visitor to the login.
import { redirect } from "next/navigation";
import { firstTab } from "./menu-list";
import { roleAnswer } from "./role";
import { createClient } from "./supabase/server";

export async function toFirstTab(section: string): Promise<Response> {
  const role = await roleAnswer(await createClient());
  if (role.error) throw new Error(`could not read the role: ${role.error.message}`);
  const tab = firstTab(section, role.data);
  if (tab === null) return new Response("This page could not be found.", { status: 404 });
  redirect(tab); // 307
}
