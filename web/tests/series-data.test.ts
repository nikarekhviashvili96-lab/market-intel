// REQ-002, REQ-003, REQ-004, REQ-006 (unit side of T7): the registry row drives every label; the page state follows
// the role and the sharing flag; the stale badge carries both dates, or only "stale" for a non-shareable source.
import { describe, expect, it } from "vitest";
import { pageState, staleBadge, toEntry, type SeriesRow } from "@/lib/series-data";

const ROW: SeriesRow = {
  id: "DGS10",
  source_id: "fred",
  title: "Market Yield on U.S. Treasury Securities at 10-Year Constant Maturity, Quoted on an Investment Basis",
  short_title: "US 10-Year Treasury Yield",
  definition: "Daily yield, not seasonally adjusted, from the Federal Reserve's H.15 Selected Interest Rates release.",
  units: "Percent",
  unit_symbol: "%",
  frequency: "Daily",
  transformation: "none",
  stale_after_business_days: 2,
  credit_line: "Source: U.S. Treasury via Federal Reserve H.15; retrieved from FRED, Federal Reserve Bank of St. Louis",
  source_url: "https://fred.stlouisfed.org/series/DGS10",
};

describe("registry row → page entry", () => {
  it("maps every field the page shows", () => {
    expect(toEntry(ROW)).toEqual({
      id: "DGS10",
      title: ROW.title,
      shortTitle: ROW.short_title,
      units: "Percent",
      unitSymbol: "%",
      frequency: "Daily",
      description: ROW.definition,
      creditLine: ROW.credit_line,
      sourceUrl: ROW.source_url,
    });
  });
});

describe("page state", () => {
  it("is no-role for an account without a role", () => {
    expect(pageState({ role: null, shareable: true, pointCount: 0 })).toBe("no-role");
  });
  it("is not-shared for a viewer of a non-shareable source", () => {
    expect(pageState({ role: "viewer", shareable: false, pointCount: 0 })).toBe("not-shared");
  });
  it("is chart for a viewer of a shareable source and for the owner of any source", () => {
    expect(pageState({ role: "viewer", shareable: true, pointCount: 3 })).toBe("chart");
    expect(pageState({ role: "owner", shareable: false, pointCount: 3 })).toBe("chart");
  });
  it("is no-data when a readable series has no points yet", () => {
    expect(pageState({ role: "owner", shareable: true, pointCount: 0 })).toBe("no-data");
  });
});

describe("stale badge", () => {
  const now = new Date("2026-11-25T15:00:00Z"); // Wednesday in New York

  it("is absent when the latest point is recent enough", () => {
    expect(staleBadge({ latestDate: "2026-11-24", lastUpdate: "2026-11-25T02:17:00Z", threshold: 2, now })).toBeNull();
  });

  it("names both dates when stale", () => {
    expect(staleBadge({ latestDate: "2026-11-19", lastUpdate: "2026-11-20T02:17:40Z", threshold: 2, now })).toBe(
      "stale — last observation Nov 19, 2026, last successful update Nov 20, 2026",
    );
  });

  it("says only stale for a viewer of a non-shareable source", () => {
    expect(staleBadge({ latestDate: null, lastUpdate: null, threshold: 2, now, lastRunFailed: true })).toBe("stale");
    expect(staleBadge({ latestDate: null, lastUpdate: null, threshold: 2, now, lastRunFailed: false })).toBeNull();
  });
});
