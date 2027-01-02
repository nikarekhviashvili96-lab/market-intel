// Kept valuations in the database (SPEC-0028 REQ-2846, REQ-2856, section 4j; ADR-0121 point 11; PLAN-0019 T9b): the one row a valuation
// makes, its fingerprint, and its name. Server only, in the owner's own session: reads through `ownerOnly()`, and the tables' own rules
// refuse anybody else's row. Every value of a row comes from what was stored and from the calculation this server asked for. A row is only
// ever added; nothing here changes or deletes one. That the figures are calculated is held here and by the route; the table checks their form alone.
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import settings from "@/api/_engine/valuation_inputs/settings.json";
import { ownerOnly } from "@/lib/cached";
import { DGS10 } from "@/lib/registry";
import type { Method } from "./lab-words";
import { every, schema } from "./load";
import { FORM_VERSION, hasReader, type Beside, type Named, type Report } from "./saved-valuations";
import type { LabValuation } from "./lab-ask";
import type { Num } from "./valuation";
import type { Calculated, StoredInputs } from "./valuation-service";

/** The version of the rules' held tables, as the calculation beside the site holds them. */
export const rulesVersion: number = settings.version;
/** The site's code; null: not known, as on a computer of ours. */
export const siteVersion = (): string | null => /^[0-9a-f]{7,40}$/.exec(process.env.VERCEL_GIT_COMMIT_SHA ?? "")?.[0] ?? null;
/** The one clock of "the same day": the table's own (`kept_on`), in which the site prints its dates. */
const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tbilisi" });
export const dayOfPress = (at: Date = new Date()): string => DAY.format(at);

/** The most bytes of one row's long values (kept_valuations_size_check). */
export const MOST_BYTES = 5_000_000;

// ------------------------------------------------------------------------------------------------ "the same"
type Plain = null | boolean | number | string | Plain[] | { [key: string]: Plain };
/** The same values in the order of their names, at every depth. A list keeps its order. */
const inOrder = (raw: unknown): Plain =>
  Array.isArray(raw) ? raw.map(inOrder)
  : typeof raw === "object" && raw !== null ? Object.fromEntries(Object.entries(raw).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([key, one]) => [key, inOrder(one)]))
  : ((raw ?? null) as Plain);
/** A number of the owner's without the noughts that say nothing: 8.10 and 8.1 are one input. */
const plainNumbers = (raw: unknown): unknown =>
  typeof raw === "string" ? (/^-?\d+\.\d+$/.test(raw) ? raw.replace(/\.?0+$/, "") : raw)
  : typeof raw === "object" && raw !== null ? Object.fromEntries(Object.entries(raw).map(([key, one]) => [key, plainNumbers(one)])) : raw;

/** One print of a valuation (section 4j, "the same"): the company; everything the calculation was given, the price with its day among it;
 *  the version of the rules; the methods and the depth; and the day of the press, in one fixed order of the fields.
 *  Two things are left out on purpose. `market.today` is the day by another clock (UTC): the day of the press stands in its place. And the
 *  engine's version. Both count where they make a difference, and only there: the answer itself is part of the print. So one Tbilisi day or a
 *  change of the code alone makes no second row while the answer is the same, and an answer that differs is never taken for the kept one. */
export function fingerprintOf({ company, request, answer, methods, day, rules = rulesVersion }: { company: string; request: Record<string, unknown>; answer: unknown; methods: readonly Method[]; day: string; rules?: number }): string {
  const { market, values = {}, ...rest } = request;
  const given = { ...rest, values: plainNumbers(values), market: { ...(market as object), today: null } };
  return createHash("sha256").update(JSON.stringify(["kept valuation 1", company, day, rules, [...methods].sort(), "calculation", inOrder(given), inOrder(plainNumbers(answer))])).digest("hex");
}

// ------------------------------------------------------------------------------------------------ the row
/** A printed figure as the database takes it: the engine's own rounding, the sign and the commas of print taken off. */
const amount = (one: Num | null): string | null => (one ? one.text.replaceAll(",", "").replace("\u2212", "-").replace(/^\+/, "") : null);

type Made = { company: string; methods: readonly Method[]; day: string; inputs: StoredInputs; done: Extract<Calculated, { ok: true }>; valuation: LabValuation; named: { name: string; ticker: string | null }; report: Report };
export type Row = Record<string, unknown> & { fingerprint: string; request: object; result: object; beside: Beside };

/** The row of a calculated valuation, without its owner; or why there is none. */
export function rowOf({ company, methods, day, inputs, done, valuation, named, report }: Made): Row | { why: string } {
  const base = valuation.cases?.base ?? null;
  if (!valuation.cases || !base?.value) return { why: "Base has no value" };
  if (!done.engine) return { why: "the calculation did not name its version" };
  const { close, close_day, risk_free, risk_free_day } = inputs.market;
  const beside: Beside = {
    company: named,
    report,
    price: close !== null && close_day !== null ? { value: close, day: close_day, source: "the newest stored daily close, in US dollars" } : null,
    risk_free: risk_free !== null && risk_free_day !== null ? { value: risk_free, day: risk_free_day, series: DGS10.id, source: DGS10.title } : null,
    peers: inputs.peers && { confirmed: inputs.peers.confirmed, names: inputs.peers.peers.map(({ name }) => name) },
    not_handed: (["peers", "own", "prices"] as const).filter((one) => inputs[one] !== null && done.request[one] === null),
  };
  return {
    company_id: company,
    fingerprint: fingerprintOf({ company, request: done.request, answer: done.raw, methods, day }),
    currency: "USD", // every close the valuation takes is in US dollars (./newest-close)
    price: close, price_day: close_day,
    report_source_id: report.source_id, report_filed: report.filed,
    bear: amount(valuation.cases.bear.value), base: amount(base.value), bull: amount(valuation.cases.bull.value), difference: amount(base.difference),
    methods: [...methods], depth: "calculation",
    form_version: FORM_VERSION, engine_version: done.engine, rules_version: rulesVersion, site_version: siteVersion(),
    request: done.request, result: done.raw, beside,
  };
}
const bytesOf = ({ request, result, beside }: Row): number => [request, result, beside].reduce((sum, one) => sum + Buffer.byteLength(JSON.stringify(one)), 0);

// ------------------------------------------------------------------------------------------------ reading and writing
type Refusal = { code?: string; message?: string };
/** The data API's and the database's own words for a table that is not there. */
const NO_TABLE = ["PGRST205", "42P01"];
const TOO_LARGE = "it is larger than one kept valuation may be (5 million bytes)";
/** A refusal of the database in plain words. Its own text stays here: it can hold what was sent. */
function because({ code = "", message = "" }: Refusal): string {
  if (code === "42501") return "the database lets only the site's owner keep one";
  if (code === "23514" && message.includes("kept_valuations_size_check")) return TOO_LARGE;
  if (code === "53100" || code === "25006") return "the database has no room left or takes nothing new at the moment";
  if (/^2[23]/.test(code)) return "the database did not take one of its values";
  return "the database did not answer";
}
/** Counted in the log: the kind of the fault alone, no figure, no name and no text of the database. */
function fault(what: "valuation" | "name", code: string) {
  console.error(`kept valuations: a ${what} could not be kept (${/^[A-Z0-9]{1,10}$/.test(code) ? code : "no code"})`);
}

const reading = <T>(supabase: SupabaseClient, what: string, params: unknown, read: () => Promise<T>): Promise<T> =>
  ownerOnly(supabase, { what, params: params as string, tags: ["company"], age: "company", keep: () => false }, read);

/** Are the tables there? "off": not yet. Throws when the database does not answer. */
export const tablesAre = (supabase: SupabaseClient): Promise<"there" | "off"> =>
  reading(supabase, "kept-valuations-there", "", async () => {
    const { error } = await schema(supabase).from("kept_valuations").select("id").limit(1);
    if (error && !NO_TABLE.includes(error.code)) throw new Error("the kept valuations could not be read");
    return error ? "off" : "there";
  });

/** The company's name, and the newest report a valuation of it reads: of the stored ones the one filed last, on the same day the one with
 *  the higher number. An annual report of a later year than the document's newest is stored and not read yet: the job writes the document
 *  after the report, so a valuation of the moment between the two does not claim it. Nor does it claim a later quarterly report while nothing it was
 *  given is of that report's time: no year, no quarter, and no count of shares on a report's cover. null: no stored report. */
export const aboutOf = (supabase: SupabaseClient, company: string, { document, own }: Pick<StoredInputs, "document" | "own">): Promise<{ named: { name: string; ticker: string | null }; report: Report | null } | null> =>
  reading(supabase, "kept-valuations-about", company, async () => {
    const db = schema(supabase);
    const [[named], reports] = await Promise.all([
      every<{ name: string; ticker: string | null }>(db, "company_list", "name, ticker", ["id"], (query) => query.eq("id", company)),
      every<Report>(db, "documents", "source_id, form, kind, is_amendment, period_end, filed, link", ["-filed", "-source_id"], (query) => query.eq("company_id", company)),
    ]);
    if (!named) return null;
    const { years, counts } = (document ?? {}) as { years?: unknown; counts?: unknown };
    const ends = (Array.isArray(years) ? years : []).flatMap((one: { end?: unknown } | null) => (typeof one?.end === "string" ? [one.end] : [])).sort();
    const newest = ends.at(-1);
    const covers = (Array.isArray(counts) ? counts : []).flatMap((one: { day?: unknown } | null) => (typeof one?.day === "string" ? [one.day] : []));
    const given = [...ends, ...covers, ...(own?.quarters ?? []).map(({ quarter_end }) => quarter_end)].sort().at(-1);
    const read = reports.filter(({ kind, period_end }) => newest === undefined || period_end <= (kind === "annual" ? newest : (given ?? newest)));
    const [report = null] = read.sort((a, b) => b.filed.localeCompare(a.filed) || b.source_id.localeCompare(a.source_id));
    return { named: { name: named.name, ticker: named.ticker }, report };
  });

type Stands = { id: string; kept_on: string };
const STANDS = "id, kept_on";
/** Adds the row, or finds the one that is the same: the database refuses a second one with the same fingerprint, so two presses at one moment make one.
 *  "unknown": no answer came to the writing, so the row may stand; the same press once more finds it. */
export async function addRow(supabase: SupabaseClient, owner: string, row: Row): Promise<{ row: Stands; again: boolean } | { why: string } | "unknown"> {
  if (bytesOf(row) > MOST_BYTES) {
    fault("valuation", "SIZE");
    return { why: TOO_LARGE };
  }
  const added = await schema(supabase).from("kept_valuations").insert({ ...row, created_by: owner }).select(STANDS).single().then((got) => got, () => null);
  if (added && !added.error) return { row: added.data as unknown as Stands, again: false };
  if (added?.error.code === "23505") {
    const found = await reading(supabase, "kept-valuations-same", row.fingerprint, async () => {
      const { data, error } = await schema(supabase).from("kept_valuations").select(STANDS).eq("fingerprint", row.fingerprint).limit(1);
      return error ? null : ((data as unknown as Stands[])[0] ?? null);
    }).catch(() => null);
    return found ? { row: found, again: true } : "unknown";
  }
  fault("valuation", added?.error.code ?? "");
  if (!added?.error.code) return "unknown";
  return { why: because(added.error) };
}

/** Adds a name to a kept valuation, a row of its own; the newest is the name shown. The name that is shown already is not added again. */
export async function addName(supabase: SupabaseClient, owner: string, valuation: string, name: string): Promise<Named> {
  const shown = await reading(supabase, "kept-valuations-name", valuation, async () => {
    const { data, error } = await schema(supabase).from("kept_valuation_names").select("name").eq("valuation_id", valuation).order("id", { ascending: false }).limit(1);
    return error ? null : ((data as { name: string }[])[0]?.name ?? null);
  });
  if (shown === name) return { is: "added", name };
  const { error } = await schema(supabase).from("kept_valuation_names").insert({ valuation_id: valuation, created_by: owner, name });
  if (!error) return { is: "added", name };
  fault("name", error.code);
  return { is: "failed", why: because(error) };
}

/** One kept valuation as its Excel file is made from it: what the calculation was given and what it answered on that day, and nothing of today.
 *  null: there is none of this number and company, or it is of a form this site has no reader for. */
export const keptForExcel = (supabase: SupabaseClient, id: string, company: string): Promise<{ on: string; name: string; request: unknown; result: unknown; versions: { engine: string; rules: number } } | null> =>
  reading(supabase, "kept-valuation-excel", id, async () => {
    const { data, error } = await schema(supabase).from("kept_valuations").select("company_id, form_version, engine_version, rules_version, kept_on, request, result, beside").eq("id", id).limit(1);
    if (error) throw new Error("the kept valuation could not be read");
    const [row] = data as unknown as { company_id: string; form_version: number; engine_version: string; rules_version: number; kept_on: string; request: unknown; result: unknown; beside: Beside }[];
    return row && row.company_id === company && hasReader(row.form_version) ? { on: row.kept_on, name: row.beside.company.name, request: row.request, result: row.result, versions: { engine: row.engine_version, rules: row.rules_version } } : null;
  });
