// SPEC-0011 REQ-1110 (owner review of PR #78): each outside call is kept 15 minutes only when it succeeded — a failed
// quoteSummary or chart is asked for again on the next visit, while the calls that answered are not repeated.
// No network: the saved real answers of 2026-12-12 stand in for Yahoo.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { clearCompanyCache, fetchCompany } from "@/lib/company/fetch";

const DIR = join(import.meta.dirname, "fixtures", "yahoo");
const load = (name: string): unknown => JSON.parse(readFileSync(join(DIR, name), "utf8"));
const SUMMARY = (load("quotesummary-MSFT.json") as { quoteSummary: { result: Record<string, unknown>[] } }).quoteSummary.result[0];

function stand() {
  const calls: Record<string, number> = {};
  const fail = new Set<string>();
  const count = (k: string) => (calls[k] = (calls[k] ?? 0) + 1);
  const get = async (url: string) => {
    const kind = url.includes("/chart/") ? `chart:${/range=(\w+)|interval=1d/.exec(url)?.[0]}` : url.includes("timeseries") ? "timeseries" : "search";
    count(kind);
    if (fail.has(kind)) return null;
    if (kind.startsWith("chart:range=1d")) return load("chart-MSFT-1d.json");
    if (kind.startsWith("chart:")) return load("chart-MSFT-5d.json");
    if (kind === "timeseries") return load("timeseries-MSFT.json");
    return load("search-news-MSFT.json");
  };
  const summary = async () => {
    count("summary");
    return fail.has("summary") ? null : SUMMARY;
  };
  return { calls, fail, get, summary };
}

describe("fetchCompany cache", () => {
  beforeEach(() => clearCompanyCache());

  it("a failed quoteSummary is retried on the next load; the answered calls are kept", async () => {
    const s = stand();
    s.fail.add("summary");
    const first = await fetchCompany("MSFT", s.get, new Date(), s.summary);
    expect(first!.summary).toBeNull();
    expect(first!.charts.d1).not.toBeNull();
    s.fail.clear();
    const second = await fetchCompany("MSFT", s.get, new Date(), s.summary);
    expect(second!.summary).not.toBeNull();
    expect(s.calls.summary).toBe(2);
    expect(s.calls["chart:range=1d"]).toBe(1);
    expect(s.calls.timeseries).toBe(1);
    // and now everything is kept
    await fetchCompany("MSFT", s.get, new Date(), s.summary);
    expect(s.calls.summary).toBe(2);
  });

  it("a failed chart is retried; nothing at all → null and nothing kept", async () => {
    const s = stand();
    s.fail.add("chart:range=1d");
    expect((await fetchCompany("MSFT", s.get, new Date(), s.summary))!.charts.d1).toBeNull();
    s.fail.clear();
    expect((await fetchCompany("MSFT", s.get, new Date(), s.summary))!.charts.d1).not.toBeNull();
    expect(s.calls["chart:range=1d"]).toBe(2);

    clearCompanyCache();
    const down = stand();
    ["summary", "chart:range=1d", "chart:range=5d", "chart:interval=1d", "chart:range=max"].forEach((k) => down.fail.add(k));
    expect(await fetchCompany("MSFT", down.get, new Date(), down.summary)).toBeNull();
    down.fail.clear();
    expect(await fetchCompany("MSFT", down.get, new Date(), down.summary)).not.toBeNull();
    expect(down.calls.summary).toBe(2);
  });

  it("MSFT's headlines: only those naming MSFT or Microsoft", async () => {
    const s = stand();
    const c = await fetchCompany("MSFT", s.get, new Date(), s.summary);
    expect(c!.news).toHaveLength(2);
    expect(c!.news.every((h) => /MSFT|Microsoft/.test(h.title))).toBe(true);
  });
});
