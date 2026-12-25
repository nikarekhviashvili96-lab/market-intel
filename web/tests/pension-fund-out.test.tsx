// The Pension Fund of Georgia on the Georgia page. It was taken out on 2026-12-25 (D-096) and put back the same day on
// the owner's word: "Put its figures, chart, heading, credit line and series pages back as they were, from the stored
// rows, each with its date, so that I see how old it is." The daily job does not ask the fund (tests/
// test_pension_fund_out.py), so the rows here stop where the stored ones do: 17 December, and 1 November for the
// monthly count. (The file keeps the name it got when it checked the absence.)
import { cleanup, render, screen, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import CountryView, { windowsOf } from "@/app/economy/CountryView";
import SeriesRoute from "@/app/series/[id]/page";
import { countryOf } from "@/lib/economy/countries";
import type { LoadedFeed } from "@/lib/load-feed";
import type { SeriesData } from "@/lib/load-many";
import { MENU } from "@/lib/menu-list";

const read = vi.hoisted(() => vi.fn());
vi.mock("@/lib/cached", () => ({ cachedSeries: read }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT FOUND");
  },
}));
vi.mock("@/app/components/lazy-charts", () => ({
  LinesChart: (p: { testId: string; lines: { name: string }[]; data: unknown[] }) => <div data-testid={p.testId} data-drawn={p.lines.map((l) => l.name).join(" | ")} data-rows={p.data.length} />,
  BarsLineChart: (p: { testId: string }) => <div data-testid={p.testId} />,
}));
vi.mock("@/app/components/AppNav", () => ({ AccountLinks: () => null }));

afterEach(cleanup);

const SHOWN = ["PFGNAV", "PFGUNITCONS", "PFGUNITBAL", "PFGUNITDYN", "PFGPARTICIPANTS"];
const ALL = [...SHOWN, "PFGBENEFICIARIES", "PFGPAIDOUT"];
const stored = (id: string, credit_line: string, frequency: "Daily" | "Monthly", dates: string[], shareable = true): [string, SeriesData] => {
  const row = { id, source_id: "sample", title: id, short_title: id, units: "", unit_symbol: "", frequency, stale_after_business_days: frequency === "Daily" ? 3 : 30, credit_line };
  return [id, { row, shareable, points: dates.map((date, i) => ({ date, value: 10 + i })), lastUpdate: null } as unknown as SeriesData];
};
const DAILY = ["2025-12-17", "2025-12-31", "2026-11-17", "2026-12-17"];
const series = (fund: { shareable?: boolean; rows?: boolean } = {}) =>
  new Map([
    ...SHOWN.map((id) => stored(id, "Sample: Pension Fund of Georgia", id === "PFGPARTICIPANTS" ? "Monthly" : "Daily", fund.rows === false ? [] : id === "PFGPARTICIPANTS" ? ["2025-11-01", "2026-10-01", "2026-11-01"] : DAILY, fund.shareable ?? true)),
    ...["NBGPOLICYRATE", "NBGGELUSD", "NBGGELEUR"].map((id) => stored(id, "Sample: NBG", "Daily", ["2026-12-23", "2026-12-24"])),
    ...["GEOSTATCPIYOY", "GEOSTATUNEMP", "GEOSTATGDPYOY"].map((id) => stored(id, "Sample: Geostat", "Monthly", ["2026-10-01", "2026-11-01"])),
  ]);
const GEORGIA = countryOf("georgia")!;
const NO_NEWS: LoadedFeed = { kind: "readable", role: "owner", sources: new Map(), items: [] };
const draw = (role: "owner" | "viewer", data = series()) => render(<CountryView entry={GEORGIA} series={data} role={role} news={NO_NEWS} now={new Date("2026-12-25T12:00:00Z")} />);

describe("the Pension Fund on the Georgia page, from its stored rows", () => {
  it("shows its heading, five figures, chart and credit line, to the owner and to a viewer (its source is shareable)", () => {
    for (const role of ["owner", "viewer"] as const) {
      const { container } = draw(role);
      const group = within(screen.getByRole("region", { name: "Pension Fund of Georgia" }));
      expect(group.getByRole("heading", { level: 2 }).textContent, role).toBe("Pension Fund of Georgia");
      expect(group.getAllByTestId("tile").map((t) => [t.getAttribute("title"), t.getAttribute("href")]), role).toEqual([
        ["Pension Fund net assets", "/series/PFGNAV"],
        ["Conservative portfolio, YTD", "/series/PFGUNITCONS"],
        ["Balanced portfolio, YTD", "/series/PFGUNITBAL"],
        ["Dynamic portfolio, YTD", "/series/PFGUNITDYN"],
        ["Pension participants", "/series/PFGPARTICIPANTS"],
      ]);
      expect(group.getAllByTestId("tile-value").length, `${role}: each has a value`).toBe(5);
      expect(screen.getByTestId("pension-chart").getAttribute("data-drawn"), role).toBe("Conservative | Balanced | Dynamic");
      expect(Number(screen.getByTestId("pension-chart").getAttribute("data-rows")), role).toBeGreaterThan(1);
      expect(container.querySelector("footer")?.textContent, role).toContain("Sample: Pension Fund of Georgia.");
      cleanup();
    }
  });

  it("each figure and the chart show the date of the newest stored value, and an old one is marked stale", () => {
    draw("owner");
    const tiles = within(screen.getByRole("region", { name: "Pension Fund of Georgia" })).getAllByTestId("tile");
    expect(tiles.map((t) => within(t).getByTestId("tile-date").textContent)).toEqual(["Dec 17, 2026", "Dec 17, 2026", "Dec 17, 2026", "Dec 17, 2026", "Nov 2026"]);
    expect(tiles.map((t) => within(t).queryByText("stale") !== null)).toEqual([true, true, true, true, true]);
    expect(screen.getByRole("region", { name: "The three pension portfolios" }).textContent).toContain("Latest: Dec 17, 2026.");
    // the check itself: the date is the rows' own, not today's or a written one
    cleanup();
    const older = series();
    for (const id of SHOWN) older.get(id)!.points.pop();
    draw("owner", older);
    const now = within(screen.getByRole("region", { name: "Pension Fund of Georgia" })).getAllByTestId("tile");
    expect(now.map((t) => within(t).getByTestId("tile-date").textContent)).toEqual(["Nov 17, 2026", "Nov 17, 2026", "Nov 17, 2026", "Nov 17, 2026", "Oct 2026"]);
    expect(screen.getByRole("region", { name: "The three pension portfolios" }).textContent).toContain("Latest: Nov 17, 2026.");
  });

  it("without rows, or for a viewer when its source is not shareable, a tile says so and shows no value", () => {
    draw("owner", series({ rows: false }));
    const group = () => within(screen.getByRole("region", { name: "Pension Fund of Georgia" }));
    expect(group().queryAllByTestId("tile-value").length).toBe(0);
    expect(group().getAllByText("No data has been loaded yet").length).toBe(5);
    cleanup();
    draw("viewer", series({ shareable: false }));
    expect(group().queryAllByTestId("tile-value").length).toBe(0);
    expect(group().getAllByText("This data is not available to viewers yet").length).toBe(5);
  });

  it("its description, its reads and the menu's sources name it", () => {
    expect(GEORGIA.description).toMatch(/^The National Bank of Georgia's rates, Geostat's economy figures, the Pension Fund of Georgia and the latest Georgia news\. The news here shows four topics only:/);
    expect(windowsOf(GEORGIA, "2026-12-25").flatMap((w) => w.ids).filter((id) => ALL.includes(id))).toEqual(SHOWN);
    expect(MENU.flatMap((s) => s.tabs).filter((t) => t.sources.includes("pfg")).map((t) => t.href)).toEqual(["/economy/georgia"]);
  });
});

describe("the addresses /series/<id>", () => {
  /** What the address answers: the page's own part, below the two frames shown while it loads. */
  const answer = async (id: string) => {
    const params = Promise.resolve({ id });
    type Part = ReactElement<{ children: ReactElement; params: typeof params }>;
    const framed = (SeriesRoute({ params }) as Part).props.children as Part;
    const page = ((await (framed.type as (p: object) => Promise<Part>)(framed.props)) as Part).props.children as Part;
    return (page.type as (p: object) => Promise<unknown>)(page.props);
  };

  it("open again for every Pension Fund series: each is read, and answers its page", async () => {
    for (const id of ALL) {
      read.mockReset();
      read.mockResolvedValue({ kind: "no-role" });
      await expect(answer(id), id).resolves.toBeTruthy();
      expect(read, id).toHaveBeenCalledTimes(1);
      expect(read.mock.calls[0][1], id).toBe(id);
    }
  });

  it("the check itself: a series that is not in the registry is still not found", async () => {
    read.mockReset();
    read.mockResolvedValue({ kind: "not-found" });
    await expect(answer("NOSUCHSERIES")).rejects.toThrow("NOT FOUND");
  });
});
