// The caller's role (`core.app_role()`, ADR-0101), asked once per request however many loaders need it (SPEC-0016
// REQ-1606: no duplicate reads within one request). React's `cache` keeps the answer for the length of one server
// render only — never across requests, never between users; outside a render (a server action, a test) it simply asks.
import type { SupabaseClient } from "@supabase/supabase-js";
import { cache } from "react";

export type RoleAnswer = { data: unknown; error: { message: string; code?: string } | null };

export const roleAnswer = cache((supabase: SupabaseClient): Promise<RoleAnswer> => Promise.resolve(supabase.schema("core").rpc("app_role")));

type Answer<T> = { data: T[] | null; error: { message: string; code?: string } | null };

/** Every source's name and sharing flag — a small table several loaders of one page need (lib/load-many.ts,
 *  lib/load-feed.ts): read once per request, kept the same way as the role (never across requests). */
export const sourcesAnswer = cache(
  (supabase: SupabaseClient): Promise<Answer<{ id: string; name: string | null; shareable: boolean }>> =>
    Promise.resolve(supabase.schema("core").from("sources").select("id, name, shareable")) as Promise<Answer<{ id: string; name: string | null; shareable: boolean }>>,
);

/** When each source last ran successfully (`core.last_success`, one row per source): once per request as well. */
export const lastSuccessAnswer = cache(
  (supabase: SupabaseClient): Promise<Answer<{ source_id: string; ended_at: string }>> =>
    Promise.resolve(supabase.schema("core").from("last_success").select("source_id, ended_at")) as Promise<Answer<{ source_id: string; ended_at: string }>>,
);
