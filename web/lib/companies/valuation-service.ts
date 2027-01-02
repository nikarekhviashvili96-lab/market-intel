// The site's server side of the calculation (ADR-0120 point 2; the way of PLAN-0018 T0): it signs each request to the Python
// calculation beside the site (web/api/valuation_service.py) and hands its answer on. Server only: it reads the base value. Neither
// that value, a signature, a body nor an answer is logged or kept here; what the owner keeps is a row of ./saved-load.ts.
//
// SWITCHED OFF: without VALUATION_BASE_KEY (the base value) and VALUATION_COMPANIES (the tickers whose page shows the block, parted by
// commas, or "all") the page is as it was and the route says "not found".
import { createHash, createHmac } from "node:crypto";
import { formatDate } from "@/lib/format";
import { readLab, readValuation, type LabPart, type Mine, type TypedYears } from "./valuation";

export const SERVICE_PATH = "/api/valuation_service";
/** The Excel file of a valuation (web/api/excel_service.py): signed in the same way, with the same base value and a label of its own. */
export const EXCEL_SERVICE_PATH = "/api/excel_service";
/** The base value's name in the hosting account; the same in the Python file. */
export const BASE_NAME = "VALUATION_BASE_KEY";
export const SHOWN_NAME = "VALUATION_COMPANIES";
const LABEL = "valuation-service/request-signature/v1";
/** The Excel file's service has a label of its own: a request signed for one of the two is refused by the other. The same in its Python file. */
export const EXCEL_LABEL = "excel-service/request-signature/v1";
const LEAST_BASE = 43; // characters: 32 random bytes in base64
const TIMEOUT_MS = 10_000;
/** The longest request the calculation reads (web/api/valuation_service.py, LONGEST_BODY), in bytes. */
export const LONGEST_BODY = 600_000;

function baseValue(): string | null {
  const base = process.env[BASE_NAME]?.trim() ?? "";
  return base.length >= LEAST_BASE ? base : null;
}
const shown = (): string[] => (process.env[SHOWN_NAME] ?? "").split(",").map((one) => one.trim().toUpperCase()).filter(Boolean);

/** Is the calculation set up at all? */
export const isSetUp = (): boolean => baseValue() !== null && shown().length > 0;
/** Does this company's page show the block? */
export const hasBlock = (ticker: string | null): boolean => isSetUp() && (shown().includes("ALL") || (ticker !== null && shown().includes(ticker.toUpperCase())));
/** The calculation has no session to show: it refuses by itself every request the site's server did not sign (proxy.ts). */
export const isCalculation = (pathname: string): boolean => (pathname === SERVICE_PATH || pathname === EXCEL_SERVICE_PATH) && isSetUp();

export function sign(base: string, time: string, body: string, label: string = LABEL): string {
  const key = createHmac("sha256", base).update(label).digest();
  return createHmac("sha256", key).update(`${time}.${body}`).digest("hex");
}

/** The reader's cookies without the site's own session: the host's sign-in wall on previews needs its cookie passed on; the
 *  calculation must not get a person's session. */
export const otherCookies = (header: string): string => header.split(";").map((c) => c.trim()).filter((c) => c && !c.startsWith("sb-")).join("; ");

/** This deployment's own address, or null: a signed request goes to no address a caller names, and by https; plain http only on this machine. */
export function ownOrigin(address: string): string | null {
  const { origin, host, hostname } = new URL(address);
  const own = [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL];
  if (!own.includes(host)) return null;
  return hostname === "127.0.0.1" || hostname === "localhost" ? origin : `https://${host}`;
}

/** What the calculation needs of a company (ingest/valuation_inputs/document.py, `answer`): the stored document of its filings, passed on
 *  as it is, and the day's market, each a text or null. */
export type StoredInputs = { document: unknown; market: Record<"close" | "close_day" | "risk_free" | "risk_free_day" | "today", string | null>; prices: HandedPrices | null; peers: HandedPeers | null; own: HandedOwn | null };
/** The company's own past for its multiples of five fiscal year ends (beside.py, `read_own`): stage 1's yearly measures in dollars, the closes of the week up to each year end, every split since, and its own quarters.
 *  Among the years, from the reports themselves: the diluted average of a year in shares, with `filed`, the filing day of the report it was read from, and the lines stage 1 adds to net debt. */
export type HandedOwn = { years: { measure: string; fiscal_year: number; period_end: string; value: string | null; filed?: string }[]; closes: HandedClose[]; splits: [day: string, ratio: string][]; quarters: HandedQuarter[] };
/** A stored daily close as the calculation reads it (ingest/valuation_inputs/beside.py): the day, the close as quoted, and the ratio of a split on that day (1 on any other), each a text. */
export type HandedClose = [day: string, close: string, split: string];
/** The company's own stored daily closes, oldest first; null: they could not be read, or the company has no ticker. */
export type HandedPrices = { closes: HandedClose[] };
/** One line or one measure of one quarter, as companies.quarters_current stores it; the value in dollars, a text. */
export type HandedQuarter = { item: string; basis: string; quarter_start: string; quarter_end: string; value: string | null; close_day: string | null; close: string | null; /** Only on a row stage 1 marked "assumes no second change within the year" (SPEC-0027 §4o). */ assumes?: true; /** Only on a depreciation whose report names no amortisation of intangible assets (AC-2734). */ narrow?: true };
/** The owner's confirmed peers with their stored quarters (null: the peer is not on the site) and their closes between their stored close and the day of the price. Never a proposed peer. */
export type HandedPeers = { confirmed: boolean; own: HandedQuarter[]; peers: { name: string; quarters: HandedQuarter[] | null; closes: HandedClose[] }[] };

/** What of the engine's answer this page does not show: it is not sent to the browser. The last four are of an input: the page has the
 *  owner's value already, and source and day stand with the suggestion. */
const LEFT_OUT = new Set(["years", "bridge", "effects", "economic_profit", "terminal", "operating", "peer_multiples", "scope", "mine", "source", "date"]);
const cut = (raw: unknown): unknown => {
  if (Array.isArray(raw)) return raw.map(cut);
  if (typeof raw !== "object" || raw === null) return raw;
  return Object.fromEntries(Object.entries(raw).flatMap(([key, value]) => (LEFT_OUT.has(key) ? [] : [[key, cut(value)]])));
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** A suggestion's day in the page's own words; none where its source names the day already. */
function withDays(raw: unknown): unknown {
  if (Array.isArray(raw)) return raw.map(withDays);
  if (typeof raw !== "object" || raw === null) return raw;
  const one: Record<string, unknown> = Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, withDays(value)]));
  const { date, source } = one;
  if (typeof date !== "string") return one;
  const words = DAY.test(date) ? formatDate(date) : date;
  return { ...one, date: typeof source === "string" && (source.includes(date) || source.includes(words)) ? null : words };
}

/** What the browser gets of the calculation's answer: what the page shows, and no more. */
export function forPage(raw: unknown): object {
  const { kind, missing, price_day, growth_cut_cases, suggestions, reasons: without, answer, weak: marks, premium_line: premium, two_in_three: alike } = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  // the values of the suggestions stand in the answer, as the engine's text; their reasons stand here alone, with those of what has none
  const reasons = Array.isArray(suggestions) && Array.isArray(without) ? [...suggestions, ...without].map(({ id, case: of, why, source, date = null, weak }: Record<string, unknown>) => ({ id, case: of, why, source, date, ...(typeof weak === "string" ? { weak } : {}) })) : null;
  // the lab stands beside the answer, whole: its views show the working that the block on the company's page leaves out
  const { lab } = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  return { kind, missing, price_day, growth_cut_cases, suggestions: withDays(reasons), answer: cut(answer), ...(marks === undefined ? {} : { weak: marks }), ...(typeof premium === "string" ? { premium_line: premium } : {}), ...(alike === undefined ? {} : { two_in_three: alike }), ...(lab === undefined ? {} : { lab }) };
}

/** The owner's values as the calculation takes them (SPEC-0027 §4m): typed years stand under their case, beside its sliders. */
export function valuesOf(mine: Mine, years: TypedYears | null): Record<string, unknown> {
  if (!years || Object.keys(years.years).length === 0) return mine;
  return { ...mine, [years.case]: { ...mine[years.case], years: years.years } };
}

/** The settings of a request. The searches stay on for the lab too: the page's strict reading of the answer refuses one without them
 *  (`readValuation`, "the site always asks for it"). The calculation alone, measured on 2026-12-31 for Microsoft: the answer with the
 *  searches 0.15 s, without 0.03 s; on top of it the views under 0.01 s, one input at a time 0.01 s, growth against margin 0.05 s. */
export const settingsOf = (lab: LabPart[] | null): Record<string, unknown> => (lab ? { searches: true, lab } : { searches: true });

/** `answer`: what the browser gets. `request`, `raw`, `engine`: what was sent, what came back, whole, and the version of the engine's code
 *  that made it (the calculation's own word, code_print of web/api/valuation_service.py). A kept valuation is made of these; they do not go
 *  to the browser. `engine` null: the calculation named no version. */
export type Calculated = { ok: true; answer: object; request: Record<string, unknown>; raw: Record<string, unknown>; engine: string | null } | { ok: false; why: string };

/** One print of a whole answer of the calculation. The page gets it with the answer and hands it back when the valuation is to be kept: so
 *  the server, which calculates once more itself, keeps nothing but what stood on the screen. */
export const printOf = (raw: unknown): string => createHash("sha256").update(JSON.stringify(raw)).digest("hex");

export async function calculate({ origin, cookie, inputs, mine, stop, years = null, lab = null }: { origin: string; cookie: string; inputs: StoredInputs; mine: Mine; /** The page asked again or went away. */ stop: AbortSignal; /** Years typed for one case. */ years?: TypedYears | null; /** The parts of the lab asked for; none: the block's own answer, with the searches. */ lab?: LabPart[] | null }): Promise<Calculated> {
  const base = baseValue();
  if (!base) return { ok: false, why: "the calculation is not set up on this site" };
  // `searches`: with what the price implies (0.3 to 0.9 s, not 0.1 s). All in one request: one change of a slider asks once (the owner, 2026-12-31)
  const values = valuesOf(mine, years);
  const whole = (given: StoredInputs) => JSON.stringify({ ...given, settings: settingsOf(lab), ...(Object.keys(values).length ? { values } : {}) });
  // the valuation itself comes first: a request too long for the calculation goes without the peers, then without the company's own years, then without the closes, and the
  // football field says of each that it was not handed over
  const fitting = [inputs, { ...inputs, peers: null }, { ...inputs, peers: null, own: null }, { ...inputs, peers: null, own: null, prices: null }].map(whole).find((one) => Buffer.byteLength(one) <= LONGEST_BODY);
  const body = fitting ?? whole(inputs);
  const time = String(Math.floor(Date.now() / 1000));
  const headers: Record<string, string> = { "content-type": "application/json", "x-valuation-time": time, "x-valuation-signature": sign(base, time, body) };
  if (cookie) headers.cookie = cookie;
  let raw: unknown;
  let engine: string | null;
  try {
    const got = await fetch(`${origin}${SERVICE_PATH}`, { method: "POST", headers, body, cache: "no-store", redirect: "manual", signal: AbortSignal.any([stop, AbortSignal.timeout(TIMEOUT_MS)]) });
    if (got.status !== 200) return { ok: false, why: "the calculation did not answer" };
    raw = await got.json();
    engine = /^[0-9a-f]{16}$/.exec(got.headers.get("x-valuation-engine") ?? "")?.[0] ?? null;
  } catch {
    return { ok: false, why: "the calculation did not answer" };
  }
  const answer = forPage(raw);
  try {
    readValuation(answer); // the same strict reading as in the browser: a wrong shape stops here
    if ("lab" in answer) readLab(answer.lab);
  } catch {
    return { ok: false, why: "the answer was not in the expected form" };
  }
  // the strict reading above has seen that `raw` is a set of named values
  return { ok: true, answer, request: JSON.parse(body) as Record<string, unknown>, raw: raw as Record<string, unknown>, engine };
}

const EXCEL_TIMEOUT_MS = 30_000; // as the function's own limit (web/vercel.json)
/** What of a kept answer the file shows as the site's figures of that day: the three cases and the rows of the football field. */
function figuresOf(result: unknown): object {
  const { answer, lab } = result as { answer: { cases: Record<string, { per_share_price_day?: unknown }> }; lab: { views: { football_field: unknown } } };
  return {
    answer: { cases: Object.fromEntries(Object.entries(answer.cases).map(([name, one]) => [name, { per_share_price_day: one.per_share_price_day }])) },
    lab: { views: { football_field: lab.views.football_field } },
  };
}

/** The Excel file of one valuation, made from the very request it was calculated from. `kept`: the day, the whole answer and the two versions of a
 *  kept valuation; by the versions the file says why today's calculation gives other figures, where it does. */
export async function excelOf({ origin, cookie, company, request, kept = null, stop }: { origin: string; cookie: string; /** The company's name. */ company: string; request: unknown; kept?: { on: string; result: unknown; versions: { engine: string; rules: number } } | null; stop: AbortSignal }): Promise<{ ok: true; file: ArrayBuffer; name: string } | { ok: false; why: string }> {
  const base = baseValue();
  if (!base) return { ok: false, why: "the calculation is not set up on this site" };
  try {
    const body = JSON.stringify({ company, request, kept: kept && { on: kept.on, result: figuresOf(kept.result), versions: kept.versions } });
    const time = String(Math.floor(Date.now() / 1000));
    const headers: Record<string, string> = { "content-type": "application/json", "x-valuation-time": time, "x-valuation-signature": sign(base, time, body, EXCEL_LABEL) };
    if (cookie) headers.cookie = cookie;
    const got = await fetch(`${origin}${EXCEL_SERVICE_PATH}`, { method: "POST", headers, body, cache: "no-store", redirect: "manual", signal: AbortSignal.any([stop, AbortSignal.timeout(EXCEL_TIMEOUT_MS)]) });
    if (got.status === 422) return { ok: false, why: await got.text() };
    const name = /^[A-Za-z0-9-]{1,100}\.xlsx$/.exec(got.headers.get("x-valuation-file") ?? "")?.[0];
    if (got.status !== 200 || !name) return { ok: false, why: "the part of the site that makes the file did not answer" };
    return { ok: true, file: await got.arrayBuffer(), name };
  } catch {
    return { ok: false, why: "the part of the site that makes the file did not answer" };
  }
}
