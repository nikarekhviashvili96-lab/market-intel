// REQ-003, REQ-006 (unit side of T7): the stale badge on the chart, and the title-only view for a viewer of a
// non-shareable source.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import NotShared from "@/app/components/NotShared";
import SeriesView from "@/app/components/SeriesView";
import { DGS10 } from "@/lib/registry";

afterEach(cleanup);

const points = [
  { date: "2026-11-18", value: 4.1 },
  { date: "2026-11-19", value: 4.12 },
];

describe("page states", () => {
  it("shows the stale badge when one is given", () => {
    const badge = "stale — last observation Nov 19, 2026, last successful update Nov 20, 2026";
    render(<SeriesView entry={DGS10} points={points} retrievedOn="2026-11-20" stale={badge} />);
    expect(screen.getByRole("status").textContent).toBe(badge);
  });

  it("shows no badge when the series is fresh", () => {
    render(<SeriesView entry={DGS10} points={points} retrievedOn="2026-11-20" stale={null} />);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("shows a viewer of a non-shareable source the title and the not-available sentence", () => {
    render(<NotShared entry={DGS10} stale="stale" />);
    expect(screen.getByRole("heading", { name: DGS10.shortTitle })).toBeTruthy();
    expect(screen.getByText("This data is not available to viewers yet")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("stale");
    expect(screen.queryByTestId("latest-date")).toBeNull();
  });
});
