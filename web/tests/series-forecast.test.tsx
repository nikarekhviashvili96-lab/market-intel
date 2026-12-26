// PLAN-0010, the review of 2026-12-25: a series page of IMF forecasts headlines this calendar year's value and says that
// it is a forecast (C1); an exchange rate's decimals are decided on the server and handed to the view (S1).
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SeriesView from "@/app/components/SeriesView";
import { rateDigitsOf } from "@/lib/economy/digits";
import { headlineOf } from "@/lib/headline";
import type { SeriesEntry } from "@/lib/registry";

type ChartProps = { points: { date: string }[]; digits: number; forecast?: boolean };
vi.mock("@/app/components/lazy-charts", () => ({
  SeriesChart: (p: ChartProps) => <div data-testid="chart" data-years={p.points.map((x) => x.date.slice(0, 4)).join(" ")} data-forecast={String(p.forecast === true)} data-digits={p.digits} />,
}));
afterEach(cleanup);

const entry = (id: string, units: string, unitSymbol: string, frequency: string): SeriesEntry => ({
  id, title: "Sample title", shortTitle: "Sample", units, unitSymbol, frequency, description: "Sample.", creditLine: "Source: sample", sourceUrl: "https://example.org",
});
const FORECAST = entry("IMFWEOGDPFKAZ", "Percent change from a year earlier", "%", "Annual");
const YEARS = [2025, 2026, 2027, 2028, 2029, 2030, 2031].map((y) => ({ date: `${y}-01-01`, value: y - 2020 }));
const text = (id: string) => screen.getByTestId(id).textContent;

describe("a series of forecasts (C1)", () => {
  it("headlines this calendar year's value, labelled a forecast, without a change", () => {
    render(<SeriesView entry={FORECAST} points={YEARS} retrievedOn="2026-12-25" forecastYear={2026} />);
    expect(text("latest-value")).toBe("6.0%");
    expect(text("latest-date")).toBe("IMF forecast 2026");
    expect(screen.queryByTestId("change-1d")).toBeNull();
    expect(screen.queryByTestId("change-1y")).toBeNull();
  });

  it("draws every stored year and marks the chart as forecasts", () => {
    render(<SeriesView entry={FORECAST} points={YEARS} retrievedOn="2026-12-25" forecastYear={2026} />);
    const chart = screen.getByTestId("chart");
    expect(chart.dataset.years).toBe("2025 2026 2027 2028 2029 2030 2031");
    expect(chart.dataset.forecast).toBe("true");
    expect(screen.getByText("Every year on this chart, 2025 to 2031, is an IMF forecast.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "5Y" }), "seven yearly values need no range").toBeNull();
  });

  it("without this year's value it names the year it does show", () => {
    render(<SeriesView entry={FORECAST} points={YEARS.slice(2)} retrievedOn="2026-12-25" forecastYear={2026} />);
    expect([text("latest-value"), text("latest-date")]).toEqual(["7.0%", "IMF forecast 2027"]);
    cleanup();
    render(<SeriesView entry={FORECAST} points={YEARS.slice(0, 1)} retrievedOn="2026-12-25" forecastYear={2026} />);
    expect([text("latest-value"), text("latest-date")]).toEqual(["5.0%", "IMF forecast 2025"]);
  });

  it("an actual annual series keeps its newest year and its changes", () => {
    render(<SeriesView entry={{ ...FORECAST, id: "WBGDPGROWTHKAZ" }} points={YEARS.slice(0, 2)} retrievedOn="2026-12-25" />);
    expect(text("latest-date")).toBe("2026");
    expect(text("change-1d")).toBe("vs prior year: +1.0 pp");
    expect(screen.getByTestId("chart").dataset.forecast).toBe("false");
  });
});

describe("an exchange rate's decimals (S1)", () => {
  it("come from the country's entry, on the server", () => {
    expect(["NBKKZTUSD", "CBUUZSUSD", "NBKRKGSUSD", "CBAAMDUSD", "CBARAZNUSD"].map(rateDigitsOf)).toEqual([2, 2, 4, 2, 4]);
    // since the owner's order of 2026-12-26 an entry lists these three in its exchange-rate card: an exchange rate by
    // being listed there, so four decimals whatever its unit's words (review finding C2 of the three-economies figures)
    expect(["NBGGELUSD", "NBGGELEUR", "NBGGELGBP"].map(rateDigitsOf)).toEqual([4, 4, 4]);
    expect(rateDigitsOf("DGS10"), "a series no entry speaks of keeps the site's rule").toBeUndefined();
  });

  it("the view shows the decimals it is handed, and four without", () => {
    const rate = entry("SAMPLERATE", "Sample per US dollar", "", "Daily");
    const points = [{ date: "2026-12-24", value: 459 }, { date: "2026-12-25", value: 459.23 }];
    render(<SeriesView entry={rate} points={points} retrievedOn="2026-12-25" digits={2} />);
    expect([text("latest-value"), text("change-1d"), screen.getByTestId("chart").dataset.digits]).toEqual(["459.23", "1D +0.23", "2"]);
    cleanup();
    render(<SeriesView entry={rate} points={points} retrievedOn="2026-12-25" />);
    expect(text("latest-value")).toBe("459.2300");
    expect(headlineOf("NBKKZTUSD", "Kazakhstani tenge per US dollar", ""), "the shared rule knows no such series").toEqual({ digits: 4, change: "own" });
  });
});
