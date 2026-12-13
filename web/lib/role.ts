// The caller's role (`core.app_role()`, ADR-0101), asked once per request however many loaders need it (SPEC-0016
// REQ-1606: no duplicate reads within one request). React's `cache` keeps the answer for the length of one server
// render only — never across requests, never between users; outside a render (a server action, a test) it simply asks.
import type { SupabaseClient } from "@supabase/supabase-js";
import { cache } from "react";

export type RoleAnswer = { data: unknown; error: { message: string; code?: string } | null };

export const roleAnswer = cache((supabase: SupabaseClient): Promise<RoleAnswer> => Promise.resolve(supabase.schema("core").rpc("app_role")));
