"use server";

// The owner's choices on a company's page: its playbook (SPEC-0026 REQ-2611; PLAN-0017 T6) and its peers (REQ-2613; T7). New rows of
// companies.industries and companies.peers in his own name; no
// row is ever changed or deleted, and his newest one wins over every proposal. The role is asked here first, and the database
// refuses anyone else by itself (policy insert_owner). Nothing is started and nobody outside is asked. The pages of Companies
// are not in the cross-request cache, so there is no tag to mark.
import { refresh } from "next/cache";
import { putOnList } from "@/lib/companies/add";
import { UUID } from "@/lib/companies/load";
import { MOST_PEERS } from "@/lib/companies/peer-rules";
import { parseChoice } from "@/lib/companies/playbooks";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";

export type Saved = { ok: true } | { ok: false; message: string };

const NOT_YOURS: Saved = { ok: false, message: "Not saved: only the site's owner can do this." };
const NOT_VALID: Saved = { ok: false, message: "Not saved: this choice is not one of the list." };
const SORRY: Saved = { ok: false, message: "Not saved: the database did not answer. Try again in a minute." };

/** The arguments come from a browser, so each is checked, whatever its type says. */
export async function chooseIndustry(company: string, playbook: string, second: string | null): Promise<Saved> {
  try {
    const supabase = await createClient();
    const role = await roleAnswer(supabase);
    if (role.error) return SORRY;
    if (role.data !== "owner") return NOT_YOURS;
    const choice = parseChoice(playbook, second);
    if (!choice || typeof company !== "string" || !UUID.test(company)) return NOT_VALID;
    const owner = (await supabase.auth.getUser()).data.user?.id;
    if (!owner) return NOT_YOURS;
    const db = supabase.schema("companies");
    // a financial company gets none of the five (REQ-2622)
    const known = await db.from("company_list").select("kind").eq("id", company).maybeSingle();
    if (known.error) return SORRY;
    if (known.data?.kind !== "ordinary") return NOT_VALID;
    const { error } = await db.from("industries").insert({ company_id: company, created_by: owner, ...choice });
    if (error) return error.code === "42501" ? NOT_YOURS : SORRY;
  } catch {
    return SORRY;
  }
  refresh();
  return { ok: true };
}

/** Puts a company that was read for a comparison only on his list. It sets a mark, once, and reads nothing again. */
export async function addToList(company: string): Promise<Saved> {
  try {
    const supabase = await createClient();
    const role = await roleAnswer(supabase);
    if (role.error) return SORRY;
    if (role.data !== "owner") return NOT_YOURS;
    if (typeof company !== "string" || !UUID.test(company)) return NOT_VALID;
    const owner = (await supabase.auth.getUser()).data.user?.id;
    if (!owner) return NOT_YOURS;
    if (!(await putOnList(supabase, owner, company))) return SORRY;
  } catch {
    return SORRY;
  }
  refresh();
  return { ok: true };
}

/** The peers in his order, one to six; the whole set is added by one statement, which is what makes it one set (companies.peers_current). */
export async function choosePeers(company: string, peers: string[]): Promise<Saved> {
  try {
    const supabase = await createClient();
    const role = await roleAnswer(supabase);
    if (role.error) return SORRY;
    if (role.data !== "owner") return NOT_YOURS;
    if (!Array.isArray(peers) || peers.length < 1 || peers.length > MOST_PEERS) return NOT_VALID;
    const all = [company, ...peers]; // no company twice, and the company is never its own peer
    if (!all.every((id) => typeof id === "string" && UUID.test(id)) || new Set(all).size !== all.length) return NOT_VALID;
    const owner = (await supabase.auth.getUser()).data.user?.id;
    if (!owner) return NOT_YOURS;
    const db = supabase.schema("companies");
    const known = await db.from("company_list").select("*").in("id", all);
    if (known.error) return SORRY;
    // each one is on the site, and none is a bank or another company the measures do not fit
    const fitting = new Set(known.data.filter((row) => row.kind === "ordinary" && row.accounting_rules === "us_gaap" && !row.for_comparison).map((row) => row.id));
    if (!all.every((id) => fitting.has(id))) return NOT_VALID;
    const { error } = await db.from("peers").insert(peers.map((peer_id, i) => ({ company_id: company, created_by: owner, place: i + 1, peer_id })));
    if (error) return error.code === "42501" ? NOT_YOURS : SORRY;
  } catch {
    return SORRY;
  }
  refresh();
  return { ok: true };
}
