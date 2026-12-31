"use server";

// "Save my case" and "Put away" of the valuation lab (SPEC-0027 REQ-2729; D-772 point 2): new rows of companies.saved_valuations in the
// owner's own name; no row is ever changed or deleted. The role is asked here first, and the database refuses anyone else by itself (policy
// insert_owner). From the browser come a company, a name, the inputs as the address carries them and the methods: each is checked. The price
// and the figures are read here, on the server. No result is taken or stored, and nothing of a row is logged. The answer brings the list as it
// then stands. The page is not asked for anew: its address changes with every slider, and an answer for the address of a moment ago makes the
// framework load the whole page again, which would take the valuation off the screen.
import { METHODS } from "@/lib/companies/lab-words";
import { schema, UUID, type Db } from "@/lib/companies/load";
import { basisNow, loadSaved, savedRows } from "@/lib/companies/saved-load";
import { cleanInputs, cleanName, LONGEST_NAME, MOST_NAMES, MOST_VERSIONS, namesOf, SAVED_WORDS, type Saved, type SavedRow } from "@/lib/companies/saved-valuations";
import { hasBlock } from "@/lib/companies/valuation-service";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";

type Refused = { ok: false; message: string };
export type Kept = { ok: true; id: string; saved: Saved } | Refused;
type Added = { ok: true; id: string } | Refused;
const no = (message: string): Refused => ({ ok: false, message });
const NOT_YOURS = no("Not saved: only the site's owner can do this.");
const NOT_VALID = no("Not saved: something of this case is not of the list.");
const SORRY = no("Not saved: the database did not answer. Try again in a minute.");

type Asked = { supabase: Awaited<ReturnType<typeof createClient>>; db: Db; owner: string; rows: SavedRow[] };
async function asOwner(company: unknown, act: (asked: Asked) => Promise<Added>): Promise<Kept> {
  try {
    const supabase = await createClient();
    const role = await roleAnswer(supabase);
    if (role.error) return SORRY;
    if (role.data !== "owner") return NOT_YOURS;
    if (typeof company !== "string" || !UUID.test(company)) return NOT_VALID;
    const owner = (await supabase.auth.getUser()).data.user?.id;
    if (!owner) return NOT_YOURS;
    const db = schema(supabase);
    const known = await db.from("company_list").select("ticker").eq("id", company);
    if (known.error) return SORRY;
    if (!hasBlock((known.data[0] as { ticker: string | null } | undefined)?.ticker ?? null)) return NOT_VALID;
    const rows = await savedRows(supabase, company);
    if (rows === "not yet") return no(`Not saved: ${SAVED_WORDS.notYet}`);
    const done = await act({ supabase, db, owner, rows });
    return done.ok ? { ...done, saved: await loadSaved(supabase, company) } : done;
  } catch {
    return SORRY;
  }
}

async function add(db: Db, row: object): Promise<Added> {
  const { data, error } = await db.from("saved_valuations").insert(row).select("id").single();
  if (error) return error.code === "42501" ? NOT_YOURS : error.code === "23514" ? NOT_VALID : SORRY;
  return { ok: true, id: (data as { id: string }).id };
}

/** One more row under this name, a new one or one of the list. `inputs`: what the address of the page holds of the valuation. */
export async function saveCase(company: string, name: string, inputs: string, methods: string[]): Promise<Kept> {
  return asOwner(company, async ({ supabase, db, owner, rows }) => {
    const [called, held] = [cleanName(name), cleanInputs(inputs)];
    if (called === null) return no(`Not saved: give it a name of one line, ${LONGEST_NAME} characters at most.`);
    const chosen = Array.isArray(methods) ? METHODS.filter((one) => methods.includes(one)) : [];
    if (held === null || !chosen.length || chosen.length !== methods.length) return NOT_VALID;
    const { listed } = namesOf(rows);
    if (rows.filter((row) => row.name === called && row.state === "saved").length >= MOST_VERSIONS) return no(`Not saved: this name has ${MOST_VERSIONS} versions. Save under a new name.`);
    if (listed.length >= MOST_NAMES && !listed.some((one) => one.name === called)) return no(`Not saved: the list holds ${MOST_NAMES} names. Put a case away first.`);
    return add(db, { company_id: company, created_by: owner, name: called, state: "saved", inputs: held, methods: chosen, depth: "calculation", ...(await basisNow(supabase, company)) });
  });
}

/** The list and what is stored today, for a page that may have been open for a day. `loadSaved` refuses anyone but the owner. */
export async function savedNow(company: string): Promise<Saved> {
  try {
    return typeof company === "string" && UUID.test(company) ? await loadSaved(await createClient(), company) : { is: "failed" };
  } catch {
    return { is: "failed" };
  }
}

/** Hides a name from the list, or brings it back: a row of its own. `id`: any saved version of it. */
export async function putAway(company: string, id: string, away: boolean): Promise<Kept> {
  return asOwner(company, async ({ db, owner, rows }) => {
    const its = rows.find((row) => row.id === id && row.state === "saved");
    if (!its || typeof away !== "boolean") return NOT_VALID;
    const { away: hidden } = namesOf(rows);
    if (hidden.some(({ name }) => name === its.name) === away) return { ok: true, id: its.id }; // it is so already
    return add(db, { company_id: company, created_by: owner, name: its.name, state: away ? "put away" : "brought back" });
  });
}
