// Kept valuations (SPEC-0028 REQ-2846, REQ-2856, section 4j; ADR-0121 point 11; PLAN-0019 T9b): what the page and the server both know of
// them — the name, the version of the form and how a kept one is read, the answers of the keeping, and how the page asks for it. What is
// written and read in the database is ./saved-load.ts; nothing here calculates a figure.
import { formatDate } from "@/lib/format";
import { LAB_PARTS, type Mine } from "./valuation";
import type { Method } from "./lab-words";
import { readLabValuation, type LabValuation } from "./lab-ask";

/** The version of the form of a kept row's three long values, `request`, `result` and `beside`. IT RISES BY ONE whenever a field of one of
 *  them is added, renamed or given another meaning; the reader of every earlier form stays (`readKept`), and a kept sample of each form lies
 *  in tests/fixtures/kept-valuation-form-<N>.json. tests/companies-kept-valuations.test.ts is red when the fields change and this does not.
 *
 *  Form 1:
 *   request  what the calculation was sent, as it was sent (valuation-service.ts, `calculate`): document, market, prices, peers, own,
 *            settings, and `values`, the owner's own, where he typed any.
 *   result   the calculation's whole answer, before anything is left out for the browser, with the views of the lab under `lab`.
 *   beside   what the page adds from the database and the calculation does not say (`Beside`).
 *
 *  Form 2: the path of growth that slows every year (SPEC-0027 section 4b). `result` has more: of each case the line on its growth, its reason and
 *   the average of five years; under `implied` the starts, the multiples and the values at the two ends; the line of a company that has grown
 *   steadily. Nothing of form 1 is gone or means another thing. */
export const FORM_VERSION = 2;
/** The forms this site has a reader for: every one that was ever kept. */
export const hasReader = (form: number): boolean => form === 1 || form === 2;

export type Report = { source_id: string; form: string; kind: "annual" | "quarterly"; is_amendment: boolean; period_end: string; filed: string; link: string | null };
export type Beside = {
  company: { name: string; ticker: string | null };
  /** The newest report the valuation read. */
  report: Report;
  /** Where the close and the yield come from, each with its day; null: none was stored. The values are the texts that were handed over. */
  price: { value: string; day: string; source: string } | null;
  risk_free: { value: string; day: string; series: string; source: string } | null;
  /** The peers by their names in the owner's list; their figures with the periods and the closes stand in `request.peers`. null: they could not be read. */
  peers: { confirmed: boolean; names: string[] } | null;
  /** What was read and was too long to be handed over: the calculation has not seen it, and says so in its own words. */
  not_handed: ("peers" | "own" | "prices")[];
};

/** A kept result as the lab shows a valuation: the same strict reading, nothing calculated. `forPage` is the server's (./valuation-service):
 *  it leaves out and writes days as for an answer of today. Throws for a form this site has no reader for. */
export function readKept({ form_version: form, result }: { form_version: number; result: unknown }, forPage: (raw: unknown) => object): LabValuation {
  if (!hasReader(form)) throw new Error(`no reader for form ${form} of a kept valuation`);
  return readLabValuation(forPage(result));
}

export const LONGEST_NAME = 60;
/** A name as it is stored, or null: outside input, the owner's own words, shown as text alone. One line of 1 to 60 characters; no control character, and none
 *  that turns the reading direction. */
export function cleanName(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 1000) return null;
  const name = raw.trim().replace(/ {2,}/g, " ");
  return name && [...name].length <= LONGEST_NAME && !/[\p{Cc}\p{Cs}\u2028\u2029\u200e\u200f\u202a-\u202e\u2066-\u2069]/u.test(name) ? name : null;
}

/** What became of the name, which is a row of its own, written after the result's. "none": no name was asked for. */
export type Named = { is: "none" } | { is: "added"; name: string } | { is: "failed"; why: string };
/** The server's answer to "keep this". */
export type Kept =
  /** The tables are not there: the change of the database has not been made. The lab is then as it was before, and says nothing of keeping. */
  | { is: "off" }
  /** `again`: the same valuation was kept on this day already, and no second row was made. `on`: the day, as year-month-day. */
  | { is: "kept"; id: string; on: string; again: boolean; named: Named }
  | { is: "not kept"; why: string }
  /** No answer came, so the page cannot say which of the two it is. */
  | { is: "unknown" };

export const KEPT_PATH = "/api/companies/valuation/kept";
/** Longer than the calculation's ten seconds with the reading before it and the writing after it. */
const PATIENCE_MS = 30_000;
const isRecord = (raw: unknown): raw is Record<string, unknown> => typeof raw === "object" && raw !== null && !Array.isArray(raw);

function keptOf(raw: unknown): Kept | null {
  if (!isRecord(raw)) return null;
  if (raw.is === "off") return { is: "off" };
  if (raw.is === "not kept" && typeof raw.why === "string") return { is: "not kept", why: raw.why };
  if (raw.is !== "kept" || typeof raw.id !== "string" || typeof raw.on !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raw.on) || !isRecord(raw.named)) return null;
  const { is, name, why } = raw.named;
  const named: Named | null = is === "none" ? { is } : is === "added" && typeof name === "string" ? { is, name } : is === "failed" && typeof why === "string" ? { is, why } : null;
  return named && { is: "kept", id: raw.id, on: raw.on, again: raw.again === true, named };
}

/** Asks the server to keep the valuation on the screen: the owner's inputs, the methods and the print of the answer shown; no figure is
 *  sent. `name`: of "Save my case"; none at "Generate". Never throws. Asked twice it keeps one row. */
export async function keepValuation(company: string, mine: Mine, methods: Method[], print: string | null, name?: string): Promise<Kept> {
  try {
    const answer = await fetch(KEPT_PATH, {
      method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", signal: AbortSignal.timeout(PATIENCE_MS),
      body: JSON.stringify({ company, mine, lab: LAB_PARTS, methods, print, ...(name === undefined ? {} : { name }) }),
    });
    const sent: unknown = await answer.json();
    if (answer.ok) return keptOf(sent) ?? { is: "unknown" };
    return isRecord(sent) && typeof sent.error === "string" ? { is: "not kept", why: sent.error } : { is: "unknown" };
  } catch {
    return { is: "unknown" };
  }
}

const stop = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);
/** What the lab says of the keeping. */
export const KEPT_WORDS = {
  save: "Save my case",
  saving: "Saving\u2026",
  about: "Keeps what is on the screen as a dated valuation under this name.",
  badName: `give it a name of one line, 1 to ${LONGEST_NAME} characters`,
  moved: `Not kept: you changed it. \u201cSave my case\u201d keeps it.`,
  lines(kept: Exclude<Kept, { is: "off" }>): { text: string; bad: boolean }[] {
    if (kept.is === "unknown") return [{ text: "No answer came, so it is not known whether this valuation was kept. \u201cSave my case\u201d asks again; nothing is kept twice.", bad: true }];
    if (kept.is === "not kept") return [{ text: `This valuation could not be kept: ${stop(kept.why)}`, bad: true }];
    const { on, again, named } = kept;
    const as = named.is === "added" ? ` as \u201c${named.name}\u201d` : "";
    return [
      { text: again && !as ? `Already kept on ${formatDate(on)}; no second one was made.` : `Kept on ${formatDate(on)}${as}.`, bad: false },
      ...(named.is === "failed" ? [{ text: `The valuation is kept, but not its name: ${stop(named.why)} \u201cSave my case\u201d tries the name again.`, bad: true }] : []),
    ];
  },
};
