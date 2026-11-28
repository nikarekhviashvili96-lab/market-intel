// Supabase client for server pages: the logged-in user's session from cookies (@supabase/ssr), so every query runs
// as that user under row-level security.
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabaseEnv } from "./env";

export async function createClient() {
  const cookieStore = await cookies(); // first: reading cookies keeps the page from being prerendered at build time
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
