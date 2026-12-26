// SPEC-0023 AC-2317 (PLAN-0008 T15): what the block "Policy rates and inflation" draws from the stored series. Every
// line names its exact measure; the Federal Reserve's 2 % goal stands beside PCE inflation only.
import { describe, expect, it } from "vitest";
import type { SeriesData } from "@/lib/load-many";
import { policyRates, RATE_IDS, ratesSince } from "@/lib/policy-rates";
import type { SeriesRow } from "@/lib/series-data";

const NOW = new Date("2026-12-23T12:00:00Z");
const months = (from: string, n: number, value: (i: number) => number) =>
  Array.from({ length: n }, (_, i) => {
    const [y, m] = from.split("-").map(Number);
    return { date: new Date(Date.UTC(y, m - 1 + i, 1)).toISOString().slice(0, 10), value: value(i) };
  });
const STORED: Record<string, { date: string; value: number }[]> = {
  NBGPOLICYRATE: [{ date: "2021-03-17", value: 8.5 }, { date: "2022-03-30", value: 11 }, { date: "2022-05-11", value: 11 }, { date: "2026-10-21", value: 8.25 }],
  GEOSTATCPIYOY: months("2020-11-01", 73, (i) => i / 10), // to November 2026: 7.2
  DFEDTARU: [{ date: "2021-12-01", value: 0.25 }, { date: "2022-03-16", value: 0.25 }, { date: "2022-03-17", value: 0.5 }, { date: "2022-03-18", value: 0.5 }, { date: "2026-12-22", value: 4.25 }],
  DFF: [{ date: "2021-12-01", value: 0.08 }, { date: "2026-12-21", value: 4.12 }],
  PCEPI: months("2020-11-01", 73, (i) => 100 * 1.03 ** (i / 12)), // 3 % a year
  CPIAUCSL: months("2020-11-01", 73, (i) => 200 * 1.04 ** (i / 12)), // 4 % a year
};
// the sources as the registry names them (supabase/migrations: the two FRED sources, the shared one and the third-party one)
const SOURCE: Record<string, string> = { NBGPOLICYRATE: "nbg", GEOSTATCPIYOY: "geostat", DFEDTARU: "fred-third-party", PCEPI: "fred-third-party", DFF: "fred", CPIAUCSL: "fred" };
function stored(ids: readonly string[], stale = 9999): Map<string, SeriesData> {
  return new Map(ids.map((id) => [id, {
    row: { id, credit_line: `credit ${id}`, stale_after_business_days: stale, source_id: SOURCE[id] } as unknown as SeriesRow, shareable: true, points: STORED[id], lastUpdate: null,
  }]));
}
const names = (chart: { lines: { name: string }[] } | null | undefined) => chart?.lines.map((l) => l.name);
const chart = (view: ReturnType<typeof policyRates>, id: string) => view.charts.find((c) => c.id === id);

describe("policy rates and inflation", () => {
  it("reads far enough back for a five-year chart: a year before it for the change on a year, and the rate then in force", () => {
    expect(ratesSince(NOW) <= "2020-12-01").toBe(true);
    expect([...RATE_IDS].sort()).toEqual(Object.keys(STORED).sort());
  });

  it("the rates: steps, five years, opening with the rate then in force; unchanged days are left out", () => {
    const rates = chart(policyRates(stored(RATE_IDS), NOW, "owner"), "rates")!;
    expect(names(rates)).toEqual(["Georgia: National Bank's policy rate", "United States: federal funds target rate, upper limit"]);
    expect(rates.lines.every((l) => l.step)).toBe(true);
    const of = (k: string) => rates.rows.filter((r) => r[k] !== null).map((r) => [r.date, r[k]]);
    // the bank's rate holds until its next decision: it is drawn to the chart's last day
    expect(of("georgia")).toEqual([["2021-12-23", 8.5], ["2022-03-30", 11], ["2026-10-21", 8.25], ["2026-12-22", 8.25]]);
    expect(of("us")).toEqual([["2021-12-23", 0.25], ["2022-03-17", 0.5], ["2026-12-22", 4.25]]);
    expect(rates.latest.map((l) => [l.value, l.date])).toEqual([["8.25%", "2026-10-21"], ["4.25%", "2026-12-22"]]);
  });

  it("without the target rate the effective rate stands under its own name", () => {
    const rates = chart(policyRates(stored(RATE_IDS.filter((id) => id !== "DFEDTARU")), NOW, "owner"), "rates");
    expect(names(rates)).toEqual(["Georgia: National Bank's policy rate", "United States: effective federal funds rate"]);
  });

  it("the United States: PCE against the 2 % goal", () => {
    const us = chart(policyRates(stored(RATE_IDS), NOW, "owner"), "us")!;
    expect(names(us)).toEqual(["PCE price index, year on year", "Federal Reserve's goal, 2 %"]);
    expect(us.latest).toMatchObject([{ value: "3.0%", date: "2026-11-01" }]);
    expect(us.rows.every((r) => r.goal === 2)).toBe(true);
    expect(us.note).toBeNull();
    expect(us.rows[0].date).toBe("2022-01-01");
  });

  it("only CPI stored: it is called CPI, no target line is drawn, and the note says why", () => {
    const us = chart(policyRates(stored(RATE_IDS.filter((id) => id !== "PCEPI")), NOW, "owner"), "us")!;
    expect(names(us)).toEqual(["Consumer prices, all items (CPI), year on year"]);
    expect(us.latest[0].value).toBe("4.0%");
    expect(us.rows.some((r) => "goal" in r)).toBe(false);
    expect(us.note).toMatch(/2 % goal is set on another measure, the PCE price index/);
  });

  it("Georgia: consumer prices against the bank's 3 % target", () => {
    const georgia = chart(policyRates(stored(RATE_IDS), NOW, "owner"), "georgia")!;
    expect(names(georgia)).toEqual(["Consumer prices (CPI), year on year", "NBG's inflation target, 3 %"]);
    expect(georgia.rows.every((r) => r.goal === 3)).toBe(true);
    expect(georgia.latest[0]).toMatchObject({ value: "7.2%", date: "2026-11-01" });
  });

  it("only what is stored is drawn, with only its own credit; nothing stored, no chart", () => {
    const one = policyRates(stored(["GEOSTATCPIYOY"]), NOW, "owner");
    expect(one.charts.map((c) => c.id)).toEqual(["georgia"]);
    expect(one.credits).toEqual(["credit GEOSTATCPIYOY"]);
    expect(policyRates(new Map(), NOW, "owner").charts).toEqual([]);
    // an index one month long has no change on a year before
    expect(policyRates(new Map([["PCEPI", { ...stored(["PCEPI"]).get("PCEPI")!, points: STORED.PCEPI.slice(-1) }]]), NOW, "owner").charts).toEqual([]);
  });

  it("a viewer gets Georgia's inflation only, whatever is stored: no rate, no United States, no credit of theirs", () => {
    const view = policyRates(stored(RATE_IDS), NOW, "viewer");
    expect(view.charts.map((c) => c.id)).toEqual(["georgia"]);
    expect(view.credits).toEqual(["credit GEOSTATCPIYOY"]);
    // the two series of the shared FRED source alone: nothing at all
    expect(policyRates(stored(["DFF", "CPIAUCSL"]), NOW, "viewer")).toEqual({ charts: [], credits: [], fred: false });
  });

  // review C1 of pull request 2 (docs/domain/fred.md: the API notice is a must wherever FRED data is shown)
  it("says whether a series of a FRED source is drawn for this reader: the notice is owed then, and only then", () => {
    expect(policyRates(stored(RATE_IDS), NOW, "owner").fred).toBe(true);
    expect(policyRates(stored(["GEOSTATCPIYOY", "DFF"]), NOW, "owner").fred).toBe(true); // the shared source
    expect(policyRates(stored(["GEOSTATCPIYOY", "PCEPI"]), NOW, "owner").fred).toBe(true); // the third-party one
    expect(policyRates(stored(["NBGPOLICYRATE", "GEOSTATCPIYOY"]), NOW, "owner").fred).toBe(false);
    // a viewer is shown none of it, whatever is stored
    expect(policyRates(stored(RATE_IDS), NOW, "viewer").fred).toBe(false);
    // nothing of FRED's stored: nothing owed
    expect(policyRates(new Map(), NOW, "owner").fred).toBe(false);
  });

  it("a series whose newest value is older than its rule is marked", () => {
    expect(chart(policyRates(stored(RATE_IDS, 3), NOW, "owner"), "rates")!.latest.map((l) => l.stale)).toEqual([true, false]);
  });
});
