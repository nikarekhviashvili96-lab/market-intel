// Logos at Add (owner, 2026-12-12): the ticker's profile straight from Yahoo's quoteSummary — a cookie, a crumb, then
// the modules; a refused crumb renews the session once; an index, an unknown ticker or an outage give none. No
// network: a stand-in answers like Yahoo did on 2026-12-12 (docs/domain/logos.md).
import { beforeEach, describe, expect, it } from "vitest";
import { fetchLogoProfile, parseLogoProfile, quoteSummary, resetYahooSession } from "@/lib/yahoo-summary";

const SUMMARY: Record<string, unknown> = {
  "VWRA.L": { fundProfile: { family: "Vanguard Group (Ireland) Limited" } },
  "BGEO.L": { assetProfile: { website: "https://lionfinancegroup.uk" } },
  "ASML.AS": { assetProfile: { website: "https://www.asml.com" } },
};

/** A stand-in for Yahoo: fc.yahoo.com sets a cookie, getcrumb answers crumb N, quoteSummary wants the newest crumb. */
function fakeYahoo(opts: { staleFirst?: boolean; noCookie?: boolean } = {}) {
  const calls: string[] = [];
  let crumbs = 0;
  const fetchFn = async (url: string, init?: RequestInit) => {
    calls.push(url.replace(/\?.*$/, ""));
    const cookie = new Headers(init?.headers).get("Cookie");
    const res = (status: number, body: unknown, setCookie: string[] = []) => ({
      status,
      text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
      json: async () => body,
      headers: { getSetCookie: () => setCookie },
    });
    if (url.startsWith("https://fc.yahoo.com")) return res(404, "", opts.noCookie ? [] : ["A3=d=abc; Max-Age=31557600; Domain=.yahoo.com; Path=/; Secure; HttpOnly"]);
    if (url.includes("/v1/test/getcrumb")) return cookie === "A3=d=abc" ? res(200, `crumb${++crumbs}`) : res(403, "no cookie");
    const m = /quoteSummary\/([^?]+)\?.*crumb=([^&]+)/.exec(url);
    if (!m) return res(404, {});
    const wanted = opts.staleFirst ? "crumb2" : "crumb1";
    if (m[2] !== wanted) return res(401, { finance: { error: { code: "Unauthorized", description: "Invalid Crumb" } } });
    const symbol = decodeURIComponent(m[1]);
    const result = SUMMARY[symbol];
    return result
      ? res(200, { quoteSummary: { result: [result], error: null } })
      : res(404, { quoteSummary: { result: null, error: { code: "Not Found", description: `Quote not found for symbol: ${symbol}` } } });
  };
  return { fetchFn, calls };
}

beforeEach(() => resetYahooSession());

describe("parseLogoProfile", () => {
  it("a company's website, a fund's family", () => {
    expect(parseLogoProfile(SUMMARY["BGEO.L"])).toEqual({ website: "https://lionfinancegroup.uk", fundFamily: null });
    expect(parseLogoProfile(SUMMARY["VWRA.L"])).toEqual({ website: null, fundFamily: "Vanguard Group (Ireland) Limited" });
  });

  it("nothing usable: none — never a non-http address or an overlong text", () => {
    expect(parseLogoProfile(null)).toBeNull();
    expect(parseLogoProfile({ assetProfile: { website: "javascript:alert(1)" } })).toBeNull();
    expect(parseLogoProfile({ assetProfile: { website: `https://${"a".repeat(200)}.com` } })).toBeNull();
    expect(parseLogoProfile({ assetProfile: { website: "  " }, fundProfile: { family: 7 } })).toBeNull();
  });
});

describe("fetchLogoProfile", () => {
  it("cookie, crumb, then the modules; the session is kept for the next ticker", async () => {
    const y = fakeYahoo();
    expect(await fetchLogoProfile("VWRA.L", y.fetchFn)).toEqual({ website: null, fundFamily: "Vanguard Group (Ireland) Limited" });
    expect(await fetchLogoProfile("ASML.AS", y.fetchFn)).toEqual({ website: "https://www.asml.com", fundFamily: null });
    expect(y.calls.filter((c) => c.includes("getcrumb"))).toHaveLength(1);
    expect(y.calls.filter((c) => c.includes("quoteSummary"))).toHaveLength(2);
  });

  it("a crumb Yahoo refuses: one new session, then the answer", async () => {
    const y = fakeYahoo({ staleFirst: true });
    expect(await fetchLogoProfile("BGEO.L", y.fetchFn)).toEqual({ website: "https://lionfinancegroup.uk", fundFamily: null });
    expect(y.calls.filter((c) => c.includes("getcrumb"))).toHaveLength(2);
  });

  it("an unknown ticker, an index or no session: none, and no throw", async () => {
    const y = fakeYahoo();
    expect(await fetchLogoProfile("NOPE.XX", y.fetchFn)).toBeNull();
    expect(await fetchLogoProfile("^GSPC", y.fetchFn)).toBeNull();
    expect(y.calls.some((c) => c.includes("%5EGSPC") || c.includes("^GSPC"))).toBe(false);
    resetYahooSession();
    const noCookie = fakeYahoo({ noCookie: true });
    expect(await quoteSummary("BGEO.L", ["assetProfile"], noCookie.fetchFn)).toBeNull();
    resetYahooSession();
    const down = async () => {
      throw new Error("network down");
    };
    expect(await fetchLogoProfile("BGEO.L", down)).toBeNull();
  });
});
