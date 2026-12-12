// SPEC-0011 REQ-1112: the chart's eight ranges and the return on each tab, local and in USD; a range the history does
// not reach has no return. The 15-minute cache (REQ-1110).
import { describe, expect, it } from "vitest";
import { makeCache } from "@/lib/company/cache";
import { buildChart, monthsBefore, RANGE_KEYS, sinceLastGap } from "@/lib/company/ranges";
import type { ChartPoint, ChartSeries } from "@/lib/company/parse";

const at = (date: string, v: number, hour = 16): ChartPoint => ({ t: Date.parse(`${date}T${String(hour).padStart(2, "0")}:00:00Z`), v });
const series = (points: ChartPoint[], previousClose: number | null = null): ChartSeries => ({ points, previousClose, currency: "GBP", divisor: 1 });

/** Business-day closes from `from` to `to`, rising 0.1 a day from 100. */
function daily(from: string, to: string): ChartPoint[] {
  const out: ChartPoint[] = [];
  let v = 100;
  for (let t = Date.parse(`${from}T16:00:00Z`); t <= Date.parse(`${to}T16:00:00Z`); t += 86_400_000) {
    const day = new Date(t).getUTCDay();
    if (day === 0 || day === 6) continue;
    out.push({ t, v });
    v += 0.1;
  }
  return out;
}

describe("monthsBefore", () => {
  it("clamps the day to the month's length", () => {
    expect(monthsBefore("2026-03-31", 1)).toBe("2026-02-28");
    expect(monthsBefore("2026-12-11", 60)).toBe("2021-12-11");
    expect(monthsBefore("2026-01-15", 1)).toBe("2025-12-15");
  });
});

describe("sinceLastGap", () => {
  it("starts the monthly history after its last break of six months or more", () => {
    const pts = [at("2006-12-01", 22.5), at("2007-11-01", 30.5), at("2012-02-01", 1120), at("2012-03-01", 1052.5)];
    expect(sinceLastGap(pts).map((p) => p.v)).toEqual([1120, 1052.5]);
    expect(sinceLastGap(pts.slice(2))).toHaveLength(2);
  });
});

describe("buildChart", () => {
  const d = daily("2021-11-01", "2026-12-11");
  const last = d.at(-1)!.v;
  const input = {
    d1: series([at("2026-12-11", last - 1, 9), at("2026-12-11", last, 15)], d.at(-2)!.v),
    d5: series([at("2026-12-07", 1, 9), at("2026-12-11", last, 15)]),
    daily: series(d),
    monthly: series(
      Array.from({ length: 242 }, (_, i) => at(new Date(Date.UTC(2006, 10 + i, 1)).toISOString().slice(0, 10), i === 0 ? 10 : 50)),
    ),
  };
  const chart = buildChart(input, { currency: "GBP", price: last, previousClose: d.at(-2)!.v }, (date) => (date >= "2020-01-01" ? 1.25 : null), "2026-12-12");
  const r = Object.fromEntries(chart.ranges.map((x) => [x.key, x]));

  it("has the eight ranges in order", () => {
    expect(chart.ranges.map((x) => x.key)).toEqual([...RANGE_KEYS]);
  });
  it("1D is against the previous close; 5D against the close before the five sessions", () => {
    expect(r["1D"].ret).toBeCloseTo(last / d.at(-2)!.v - 1, 10);
    const before = d.filter((p) => p.t < Date.parse("2026-12-07T00:00:00Z")).at(-1)!;
    expect(r["5D"].base).toBe(before.v);
  });
  it("1M, 6M, YTD, 1Y, 5Y take the last close on or before their start", () => {
    const base = (date: string) => d.filter((p) => new Date(p.t).toISOString().slice(0, 10) <= date).at(-1)!.v;
    expect(r["1M"].base).toBe(base("2026-11-11"));
    expect(r["6M"].base).toBe(base("2026-06-11"));
    expect(r.YTD.base).toBe(base("2025-12-31"));
    expect(r["1Y"].base).toBe(base("2025-12-11"));
    expect(r["5Y"].base).toBe(base("2021-12-11"));
    expect(r["5Y"].ret).toBeCloseTo(last / base("2021-12-11") - 1, 10);
  });
  it("All is from the first monthly close", () => {
    expect(r.All.ret).toBeCloseTo(last / 10 - 1, 10);
  });
  it("USD: each close at its date's rate; a base before the first rate has no USD return", () => {
    expect(chart.usdLast).toBeCloseTo(last * 1.25, 10);
    expect(r["1Y"].usdRet).toBeCloseTo(r["1Y"].ret!, 10); // a constant rate: the same return
    expect(r.All.usdRet).toBeNull(); // 2006 has no rate
    expect(chart.series.daily.usd!.length).toBe(d.length);
  });
  it("a history shorter than the range gives no return, never a shorter one", () => {
    const young = buildChart({ ...input, daily: series(daily("2024-03-01", "2026-12-11")) }, { currency: "GBP", price: last, previousClose: null }, null, "2026-12-12");
    const y = Object.fromEntries(young.ranges.map((x) => [x.key, x]));
    expect(y["5Y"].ret).toBeNull();
    expect(y["1Y"].ret).not.toBeNull();
    expect(young.series.daily.usd).toBeNull();
  });
  it("a USD listing needs no rate: USD figures are the local ones", () => {
    const usd = buildChart(input, { currency: "USD", price: last, previousClose: null }, null, "2026-12-12");
    expect(usd.usdLast).toBe(last);
    expect(usd.series.daily.usd).toBeNull();
  });
});

describe("company cache", () => {
  it("keeps an answer for the TTL, then asks again; a failed or empty answer is not kept", async () => {
    let now = 0;
    const cache = makeCache(1000, () => now);
    let calls = 0;
    const load = async () => ++calls;
    expect(await cache.get("A", load)).toBe(1);
    now = 999;
    expect(await cache.get("A", load)).toBe(1);
    now = 1000;
    expect(await cache.get("A", load)).toBe(2);
    expect(await cache.get("B", async () => null)).toBeNull();
    expect(cache.size()).toBe(1);
    await expect(cache.get("C", async () => { throw new Error("down"); })).rejects.toThrow("down");
    expect(cache.size()).toBe(1);
  });
});
