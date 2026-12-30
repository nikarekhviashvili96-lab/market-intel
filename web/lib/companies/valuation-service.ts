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

/** What the rules made of a company's stored figures (ingest/valuation_inputs): the kind of company, what is missing, whether the
 *  rule's limit cut Base's growth, and the request the engine takes. */
export type StoredInputs = { kind: unknown; missing: unknown; growth_cut: unknown; request: { figures: { price_day?: unknown } & Record<string, unknown> } & Record<string, unknown> };

/** What of the engine's answer this page does not show yet: it is not sent to the browser. */
const LEFT_OUT = new Set(["years", "bridge", "sensitivity", "effects", "economic_profit", "terminal", "operating", "peer_multiples"]);
const cut = (raw: unknown): unknown => {
  if (Array.isArray(raw)) return raw.map(cut);
  if (typeof raw !== "object" || raw === null) return raw;
  return Object.fromEntries(Object.entries(raw).flatMap(([key, value]) => (LEFT_OUT.has(key) ? [] : [[key, cut(value)]])));
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** An input's day in the page's own words; none where its source names the day already. */
function withDays(raw: unknown): unknown {
  if (Array.isArray(raw)) return raw.map(withDays);
  if (typeof raw !== "object" || raw === null) return raw;
  const one = Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, withDays(value)]));
  if (typeof one.date !== "string") return one;
  const named = typeof one.source === "string" && one.source.includes(one.date);
  return { ...one, date: named ? null : DAY.test(one.date) ? formatDate(one.date) : one.date };
}

/** What the browser gets: the rules' words on the company, and of the engine's answer what the page shows. */
export function forPage({ kind, missing, growth_cut, request }: StoredInputs, raw: unknown): object {
  const day = request.figures.price_day;
  return { kind, missing, growth_cut, price_day: typeof day === "string" && DAY.test(day) ? formatDate(day) : null, answer: withDays(cut(raw)) };
}

export type Calculated = { ok: true; answer: object } | { ok: false; why: string };

export async function calculate({ origin, cookie, inputs, mine }: { origin: string; cookie: string; inputs: StoredInputs; mine: Mine }): Promise<Calculated> {
  const base = baseValue();
  if (!base) return { ok: false, why: "the calculation is not set up on this site" };
  // `searches`: the implied assumption and the sensitivity table, which the page does not show yet, are left out (0.03 s, not 0.8 s)
  const body = JSON.stringify({ ...inputs.request, settings: { searches: false }, ...(Object.keys(mine).length ? { document: mine } : {}) });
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
  const answer = forPage(inputs, raw);
  try {
    readValuation(answer); // the same strict reading as in the browser: a wrong shape stops here
  } catch {
    return { ok: false, why: "the answer was not in the expected form" };
  }
  return { ok: true, answer };
}
