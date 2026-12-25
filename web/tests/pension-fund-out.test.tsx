// D-096, the owner's decision of 2026-12-25: the Pension Fund of Georgia is taken out. Its rows stay in the database,
// so the checks here give the page and the address everything that is stored and expect nothing of it to be shown.
import { cleanup, render } from "@testing-library/react";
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
  LinesChart: (p: { testId: string }) => <div data-testid={p.testId} />,
  BarsLineChart: (p: { testId: string }) => <div data-testid={p.testId} />,
}));
vi.mock("@/app/components/AppNav", () => ({ AccountLinks: () => null }));

afterEach(cleanup);

const PFG = ["PFGNAV", "PFGUNITCONS", "PFGUNITBAL", "PFGUNITDYN", "PFGPARTICIPANTS", "PFGBENEFICIARIES", "PFGPAIDOUT"];
const stored = (id: string, credit_line: string): [string, SeriesData] => {
  const row = { id, source_id: "sample", title: id, short_title: id, units: "", unit_symbol: "", frequency: "Monthly", stale_after_business_days: 9999, credit_line };
  const points = [{ date: "2025-11-01", value: 10 }, { date: "2026-10-01", value: 11 }, { date: "2026-11-01", value: 12 }];
  return [id, { row, shareable: true, points, lastUpdate: null } as unknown as SeriesData];
};
const GEORGIA = countryOf("georgia")!;
const NO_NEWS: LoadedFeed = { kind: "readable", role: "owner", sources: new Map(), items: [] };

describe("the Georgia page without the Pension Fund", () => {
  it("shows nothing of it, no empty box and no empty heading, although its rows are stored", () => {
    const series = new Map([
      ...PFG.map((id) => stored(id, "Sample: Pension Fund of Georgia")),
      ...["NBGPOLICYRATE", "NBGGELUSD", "NBGGELEUR"].map((id) => stored(id, "Sample: NBG")),
      ...["GEOSTATCPIYOY", "GEOSTATUNEMP", "GEOSTATGDPYOY"].map((id) => stored(id, "Sample: Geostat")),
    ]);
    for (const role of ["owner", "viewer"] as const) {
      const { container } = render(<CountryView entry={GEORGIA} series={series} role={role} news={NO_NEWS} now={new Date("2026-12-25T12:00:00Z")} />);
      expect(container.innerHTML, role).not.toMatch(/pension|PFG|portfolio/i);
      expect(container.querySelectorAll('[data-testid="tile"]').length, `${role}: the six other figures`).toBe(6);
      expect([...container.querySelectorAll("section[aria-label]")].map((s) => s.getAttribute("aria-label")), role).toEqual([
        "Georgia key figures", "Georgia news", "National Bank of Georgia", "Geostat", "Inflation and the policy rate",
      ]);
      expect([...container.querySelectorAll("[data-block]")].map((b) => b.getAttribute("data-block")), role).toEqual(["key", "news", "more-data", "calendar"]);
      expect(container.querySelector("footer")?.textContent, role).toContain("Sample: Geostat");
      cleanup();
    }
  });

  it("its description, its reads and the menu's sources do not name it", () => {
    expect(GEORGIA.description).toMatch(/^The National Bank of Georgia's rates, Geostat's economy figures and the latest Georgia news\. The news here shows four topics only:/);
    expect(windowsOf(GEORGIA, "2026-12-25").flatMap((w) => w.ids).filter((id) => PFG.includes(id))).toEqual([]);
    expect(MENU.flatMap((s) => s.tabs).filter((t) => t.sources.includes("pfg")).map((t) => t.href)).toEqual([]);
  });
});

describe("the old addresses /series/<id>", () => {
  /** What the address answers: the page's own part, below the two frames shown while it loads. */
  const answer = async (id: string) => {
    const params = Promise.resolve({ id });
    type Part = ReactElement<{ children: ReactElement; params: typeof params }>;
    const framed = (SeriesRoute({ params }) as Part).props.children as Part;
    const page = ((await (framed.type as (p: object) => Promise<Part>)(framed.props)) as Part).props.children as Part;
    return (page.type as (p: object) => Promise<unknown>)(page.props);
  };

  it("say not found for every Pension Fund series, before anything is read", async () => {
    for (const id of PFG) {
      read.mockReset();
      await expect(answer(id), id).rejects.toThrow("NOT FOUND");
      expect(read, id).not.toHaveBeenCalled();
    }
  });

  it("the check itself: another series is read, and answers its page", async () => {
    read.mockReset();
    read.mockResolvedValue({ kind: "no-role" });
    await expect(answer("GEOSTATCPIYOY")).resolves.toBeTruthy();
    expect(read).toHaveBeenCalledTimes(1);
  });
});
