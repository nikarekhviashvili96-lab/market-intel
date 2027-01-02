"use server";

// The owner's choices on a company's page: its playbook (SPEC-0026 REQ-2611; PLAN-0017 T6) and its peers (REQ-2613; T7). New rows of
// companies.industries and companies.peers in his own name; no
// row is ever changed or deleted, and his newest one wins over every proposal. The role is asked here first, and the database
// refuses anyone else by itself (policy insert_owner). Nothing is started and nobody outside is asked. The pages of Companies
// are not in the cross-request cache, so there is no tag to mark. His words on the peers of the SEC's whole list (D-761 point 3) are rows of companies.peer_choices.
import { refresh } from "next/cache";
import { putOnList } from "@/lib/companies/add";
import { cleanTicker } from "@/lib/companies/ask";
import { fits, loadPeerSet, sameTicker, schema, UUID, type CompanyRow, type Db } from "@/lib/companies/load";
import { MOST_PEERS } from "@/lib/companies/peer-rules";
import { parseChoice } from "@/lib/companies/playbooks";
import { cleanWord } from "@/lib/companies/traits";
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

/** His word on what a company is (SPEC-0028 REQ-2806): a new row of companies.traits in his own name, for the kind, the two countries and the sector. It
 *  stands before whatever a later run finds. */
export async function sayTrait(company: string, trait: string, value: string): Promise<Saved> {
  try {
    const supabase = await createClient();
    const role = await roleAnswer(supabase);
    if (role.error) return SORRY;
    if (role.data !== "owner") return NOT_YOURS;
    const word = cleanWord(trait, value);
    if (!word || typeof company !== "string" || !UUID.test(company)) return NOT_VALID;
    const owner = (await supabase.auth.getUser()).data.user?.id;
    if (!owner) return NOT_YOURS;
    const { error } = await schema(supabase).from("traits").insert({ company_id: company, created_by: owner, ...word });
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

const CIK = /^[1-9][0-9]{0,9}$/;

/** One press on the peers of a company (D-761 point 3): new rows of companies.peer_choices in his own name. `words` says which, or why not. */
async function sayOfPeers(company: string, words: (db: Db, own: { cik: string }) => Promise<{ peer_cik: string; choice: "confirmed" | "added" | "removed" }[] | Saved>): Promise<Saved> {
  try {
    const supabase = await createClient();
    const role = await roleAnswer(supabase);
    if (role.error) return SORRY;
    if (role.data !== "owner") return NOT_YOURS;
    if (typeof company !== "string" || !UUID.test(company)) return NOT_VALID;
    const owner = (await supabase.auth.getUser()).data.user?.id;
    if (!owner) return NOT_YOURS;
    const db = schema(supabase);
    const known = await db.from("company_list").select("*").eq("id", company);
    if (known.error) return SORRY;
    const own = known.data[0];
    if (own?.kind !== "ordinary" || own.accounting_rules !== "us_gaap" || !own.cik) return NOT_VALID;
    const found = await words(db, own);
    if (!Array.isArray(found)) return found;
    const { error } = await db.from("peer_choices").insert(found.map((word) => ({ company_id: company, created_by: owner, ...word })));
    if (error) return error.code === "42501" ? NOT_YOURS : SORRY;
  } catch {
    return SORRY;
  }
  refresh();
  return { ok: true };
}

/** His set from before the list, by the SEC's numbers: it still counts. */
async function before(db: Db, company: string): Promise<string[]> {
  const old = await db.from("peers_current").select("place, peer_id, created_by").eq("company_id", company);
  if (old.error) throw new Error("his peers could not be read");
  const his = (old.data as { place: number; peer_id: string; created_by: string | null }[]).filter((row) => row.created_by !== null).sort((a, b) => a.place - b.place);
  if (!his.length) return [];
  const known = await db.from("company_list").select("*").in("id", his.map((row) => row.peer_id));
  if (known.error) throw new Error("the companies could not be read");
  // as the page reads them: one that has since become a bank, or files under other rules, is no longer of the set
  const still = (known.data as CompanyRow[]).filter(fits);
  return his.flatMap((row) => still.find(({ id }) => id === row.peer_id)?.cik ?? []);
}

/** Confirms the set he sees: every one of it must be in the set as it stands, so a stale page confirms nothing else. */
export async function confirmPeers(company: string, peers: string[]): Promise<Saved> {
  return sayOfPeers(company, async (db) => {
    if (!Array.isArray(peers) || !peers.length || peers.length > MOST_PEERS || !peers.every((cik) => typeof cik === "string" && CIK.test(cik)) || new Set(peers).size !== peers.length) return NOT_VALID;
    const { set } = await loadPeerSet(db, company, await before(db, company));
    if (!peers.every((cik) => set.peers.some((peer) => peer.cik === cik))) return { ok: false, message: "Not saved: the peers have changed since this page was opened. Open it again." };
    return peers.map((peer_cik) => ({ peer_cik, choice: "confirmed" }));
  });
}

export async function removePeer(company: string, peer: string): Promise<Saved> {
  return sayOfPeers(company, async () => (typeof peer === "string" && CIK.test(peer) ? [{ peer_cik: peer, choice: "removed" }] : NOT_VALID));
}

/** Adds a company of the SEC's stored list by its ticker, whether the site has read it or not. */
export async function addPeer(company: string, ticker: string): Promise<Saved> {
  return sayOfPeers(company, async (db, own) => {
    const wanted = cleanTicker(ticker);
    if (!wanted) return NOT_VALID;
    const listed = await db.from("listings_current").select("cik, ticker, name").eq("ticker", sameTicker(wanted));
    if (listed.error) return SORRY;
    const cik = (listed.data[0] as { cik: string } | undefined)?.cik;
    if (!cik) return { ok: false, message: `Not added: the site’s copy of the SEC’s list has no company with the ticker ${wanted}.` };
    if (cik === own.cik) return { ok: false, message: "Not added: a company is not its own peer." };
    const [bank, code] = await Promise.all([db.from("company_list").select("*").eq("cik", cik), loadPeerSet(db, company, await before(db, company))]);
    if (bank.error) return SORRY;
    if (bank.data[0]?.kind === "financial") return { ok: false, message: "Not added: a bank or an insurer stands only beside its own kind." };
    const his = code.set.peers.filter((peer) => peer.his);
    if (his.some((peer) => peer.cik === cik)) return { ok: false, message: `${wanted} is among the peers already.` };
    if (his.length >= MOST_PEERS) return { ok: false, message: "Not added: six peers are the most. Remove one first." };
    return [{ peer_cik: cik, choice: "added" }];
  });
}
