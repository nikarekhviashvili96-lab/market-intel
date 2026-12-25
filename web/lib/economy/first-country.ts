// A group's bare address (/economy/<group>), answered by a route handler as a section's is (lib/first-tab.ts): a
// temporary redirect to the reader's first listed country. Signed out, proxy.ts has already sent the visitor to the login.
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { CountryGroup } from "./countries";
import { listedCountries } from "./listed";

export async function toFirstCountry(group: CountryGroup): Promise<Response> {
  const listed = await listedCountries(await createClient(), group, new Date());
  const first = listed.kind === "readable" ? listed.countries[0] : undefined;
  if (!first) return new Response("This page could not be found.", { status: 404 });
  redirect(`/economy/${first.slug}`); // 307
}
