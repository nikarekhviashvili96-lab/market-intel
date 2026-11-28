// Supabase client for server pages: the logged-in user's session from cookies (@supabase/ssr), so every query runs
// as that user under row-level security.
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { supabaseEnv } from "./env";

export async function createClient() {
  // A per-user client is request-time work: never prerendered, not even in the runtime prefetch that cacheComponents
  // runs with the cookies at hand. Without this, the auth client's session-expiry check (Date.now()) runs inside that
  // prerender and Next.js reports "unstable value Date.now()" on the chart page.
  await connection();
  const cookieStore = await cookies();
  const { url, anonKey } = supabaseEnv();
  return createServerClient(url, anonKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(list) {
        try {
          list.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // A server component cannot set cookies; proxy.ts refreshes the session instead.
        }
      },
    },
  });
}
