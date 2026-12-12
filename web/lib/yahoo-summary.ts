// Yahoo's quoteSummary — a ticker's profile modules (the company's website, a fund's issuer; the company page of the
// next phase reads more modules through the same call). Server-only: the page never calls Yahoo itself. The same
// unofficial Yahoo Finance service as the ticker check and the daily job (docs/domain/logos.md).
//
// Unlike the chart and search calls, quoteSummary answers 401 "Invalid Crumb" without a session (checked 2026-12-12):
// a cookie from fc.yahoo.com, then a crumb from /v1/test/getcrumb with that cookie. The session is kept in memory for
// an hour per server instance and renewed once when Yahoo refuses it. Never logged: the cookie and crumb are
// Yahoo's anonymous session, not a secret of ours, but there is no reason to print them.
import { yahooBase } from "./ticker";
import type { LogoProfile } from "./logos";

const UA = "Mozilla/5.0 (compatible; market-intel)";
const SESSION_MS = 60 * 60 * 1000;
const STEP_MS = 2500;

/** Where the session cookie comes from; the browser checks point it at their stand-in (e2e/fake-supabase.ts). */
const cookieUrl = () => (process.env.E2E_YAHOO_BASE_URL ? `${process.env.E2E_YAHOO_BASE_URL}/fc` : "https://fc.yahoo.com");

type Session = { cookie: string; crumb: string; at: number };
type SessionFetch = (url: string, init?: RequestInit) => Promise<{
  status: number;
  text(): Promise<string>;
  json(): Promise<unknown>;
  headers: { getSetCookie?(): string[] };
}>;

let session: Promise<Session | null> | null = null;
let sessionAt = 0;

async function newSession(fetchFn: SessionFetch): Promise<Session | null> {
  try {
    const first = await fetchFn(cookieUrl(), { headers: { "User-Agent": UA }, redirect: "manual", signal: AbortSignal.timeout(STEP_MS), cache: "no-store" });
    const cookie = (first.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).filter(Boolean).join("; ");
    if (!cookie) return null;
    const res = await fetchFn(`${yahooBase()}/v1/test/getcrumb`, {
      headers: { "User-Agent": UA, Cookie: cookie },
      signal: AbortSignal.timeout(STEP_MS),
      cache: "no-store",
    });
    const crumb = (await res.text()).trim();
    // a crumb is a short token; an error page or JSON is not one
    if (res.status !== 200 || !/^[A-Za-z0-9./_-]{4,64}$/.test(crumb)) return null;
    return { cookie, crumb, at: Date.now() };
  } catch {
    return null;
  }
}

function currentSession(fetchFn: SessionFetch, renew = false): Promise<Session | null> {
  if (renew || !session || Date.now() - sessionAt > SESSION_MS) {
    sessionAt = Date.now();
    const p: Promise<Session | null> = newSession(fetchFn).then((s) => {
      if (!s && session === p) session = null; // a failed session is not kept: the next call tries again
      return s;
    });
    session = p;
    return p;
  }
  return session;
}

/** Start a session without waiting for it (the Add box calls this while the owner types, so Add finds it ready). */
export function warmYahooSession(fetchFn: SessionFetch = fetch as unknown as SessionFetch): void {
  void currentSession(fetchFn);
}

/** For the tests: forget the kept session. */
export function resetYahooSession(): void {
  session = null;
  sessionAt = 0;
}

/** quoteSummary's first result for these modules, or null (unknown ticker, no fundamentals — an index —, an outage).
 *  Never throws. */
export async function quoteSummary(
  symbol: string,
  modules: string[],
  fetchFn: SessionFetch = fetch as unknown as SessionFetch,
): Promise<Record<string, unknown> | null> {
  for (const renew of [false, true]) {
    const s = await currentSession(fetchFn, renew);
    if (!s) return null;
    try {
      const url = `${yahooBase()}/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=${modules.map(encodeURIComponent).join(",")}&crumb=${encodeURIComponent(s.crumb)}`;
      const res = await fetchFn(url, { headers: { "User-Agent": UA, Cookie: s.cookie }, signal: AbortSignal.timeout(STEP_MS), cache: "no-store" });
      if (res.status === 401 || res.status === 403) continue; // the session expired at Yahoo: one new one
      if (res.status !== 200) return null;
      const result = (await res.json() as { quoteSummary?: { result?: unknown } } | null)?.quoteSummary?.result;
      const first = Array.isArray(result) ? result[0] : null;
      return first && typeof first === "object" ? (first as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }
  return null;
}

const text = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t && t.length <= max ? t : null;
};

/** The modules' answer → what ties a logo to the company: `assetProfile.website` (an http(s) address, ≤ 200 characters,
 *  the database's own check) and `fundProfile.family`. null when Yahoo gives neither. */
export function parseLogoProfile(summary: unknown): LogoProfile | null {
  const s = summary as { assetProfile?: { website?: unknown }; fundProfile?: { family?: unknown } } | null;
  const site = text(s?.assetProfile?.website, 200);
  const website = site && /^https?:\/\/\S+$/i.test(site) ? site : null;
  const fundFamily = text(s?.fundProfile?.family, 100);
  return website || fundFamily ? { website, fundFamily } : null;
}

/** A ticker's logo profile straight from Yahoo (at Add), or null. An index has none (Yahoo: "No fundamentals data"). */
export async function fetchLogoProfile(symbol: string, fetchFn?: SessionFetch): Promise<LogoProfile | null> {
  if (symbol.startsWith("^")) return null;
  return parseLogoProfile(await quoteSummary(symbol, ["assetProfile", "fundProfile"], fetchFn));
}
