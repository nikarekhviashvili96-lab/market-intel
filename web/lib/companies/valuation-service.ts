// The site's server side of the calculation (ADR-0120 point 2; the way of PLAN-0018 T0): it signs each request to the Python
// calculation beside the site (web/api/valuation_service.py) and hands its answer on. Server only: it reads the base value. Neither
// that value, a signature, a body nor an answer is logged or kept.
//
// SWITCHED OFF: without VALUATION_BASE_KEY (the base value) and VALUATION_COMPANIES (the tickers whose page shows the block, parted by
// commas, or "all") the page is as it was and the route says "not found".
import { createHmac } from "node:crypto";
import { formatDate } from "@/lib/format";
import { readValuation, type Mine } from "./valuation";

export const SERVICE_PATH = "/api/valuation_service";
/** The base value's name in the hosting account; the same in the Python file. */
export const BASE_NAME = "VALUATION_BASE_KEY";
export const SHOWN_NAME = "VALUATION_COMPANIES";
const LABEL = "valuation-service/request-signature/v1";
const LEAST_BASE = 43; // characters: 32 random bytes in base64
const TIMEOUT_MS = 10_000;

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
export const isCalculation = (pathname: string): boolean => pathname === SERVICE_PATH && isSetUp();

export function sign(base: string, time: string, body: string): string {
  const key = createHmac("sha256", base).update(LABEL).digest();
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
export type StoredInputs = { document: unknown; market: Record<"close" | "close_day" | "risk_free" | "risk_free_day" | "today", string | null> };

/** What of the engine's answer this page does not show: it is not sent to the browser. The last four are of an input: the page has the
 *  owner's value already, and source and day stand with the suggestion. */
const LEFT_OUT = new Set(["years", "bridge", "sensitivity", "effects", "economic_profit", "terminal", "operating", "peer_multiples", "scope", "mine", "source", "date"]);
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
  const { kind, missing, price_day, growth_cut_cases, suggestions, reasons: without, answer } = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  // the values of the suggestions stand in the answer, as the engine's text; their reasons stand here alone, with those of what has none
  const reasons = Array.isArray(suggestions) && Array.isArray(without) ? [...suggestions, ...without].map(({ id, case: of, why, source, date = null }: Record<string, unknown>) => ({ id, case: of, why, source, date })) : null;
  return { kind, missing, price_day, growth_cut_cases, suggestions: withDays(reasons), answer: cut(answer) };
}

export type Calculated = { ok: true; answer: object } | { ok: false; why: string };

export async function calculate({ origin, cookie, inputs, mine, searches = false }: { origin: string; cookie: string; inputs: StoredInputs; mine: Mine; searches?: boolean }): Promise<Calculated> {
  const base = baseValue();
  if (!base) return { ok: false, why: "the calculation is not set up on this site" };
  // `searches`: what alone would give the price, with the implied assumption, which the page does not show yet: 0.5 to 0.9 s, not 0.03 s,
  // so the page asks for it apart, after the values stand
  const body = JSON.stringify({ ...inputs, settings: { searches }, ...(Object.keys(mine).length ? { values: mine } : {}) });
  const time = String(Math.floor(Date.now() / 1000));
  const headers: Record<string, string> = { "content-type": "application/json", "x-valuation-time": time, "x-valuation-signature": sign(base, time, body) };
  if (cookie) headers.cookie = cookie;
  let raw: unknown;
  try {
    const got = await fetch(`${origin}${SERVICE_PATH}`, { method: "POST", headers, body, cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (got.status !== 200) return { ok: false, why: "the calculation did not answer" };
    raw = await got.json();
  } catch {
    return { ok: false, why: "the calculation did not answer" };
  }
  const answer = forPage(raw);
  try {
    readValuation(answer); // the same strict reading as in the browser: a wrong shape stops here
  } catch {
    return { ok: false, why: "the answer was not in the expected form" };
  }
  return { ok: true, answer };
}
