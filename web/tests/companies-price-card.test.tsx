// The small card "Valuation" at the bottom of a company's page (the owner's orders D-772 point 1 and D-782 point 3): the newest stored close
// with its currency and day, one button, and no calculation. Invented companies and closes. The page in the browser: e2e/companies-valuation-tab.spec.ts.
import { cleanup, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PriceCard from "@/app/companies/PriceCard";
import type { Stored } from "@/lib/companies/load";
import { cardPrice } from "@/lib/companies/price-card";
import { SAY } from "@/lib/companies/valuation-words";
import { db, supabase } from "./fake-closes";

const close = (series_id: string, observation_date: string, raw_close: string, split_ratio = "1") => ({ series_id, observation_date, raw_close, split_ratio });
const TODAY = "2026-12-31";
/** A company whose last twelve months carry a figure made with the close of an older reading, and a count of shares of 30 October. */
const stored = (ticker: string | null): Stored =>
  ({
    company: { ticker }, documents: [], checks: [], definitions: [], quarters: null, reading: null, industry: null,
    lines: [{ id: "shares", statement: "cover" }],
    figures: [{ id: 1, line_id: "shares", segment: null, period_start: null, period_end: "2026-10-30" }],
    rests: new Map([[7, [1]]]),
    measures: [{ id: 7, measure_id: "market_value", segment: null, basis: "last twelve months", fiscal_year: null, period_end: "2026-09-30", value: 5, close_day: "2026-11-02", close_price: 90 }],
  }) as unknown as Stored;

beforeEach(() => {
  db.reads = [];
  db.tables = {
    "markets.price_basis_latest": [close("ZZA", "2026-11-02", "90.0000"), close("ZZA", "2026-12-30", "1104.2500"), close("ZZS", "2026-12-24", "400.0000"), close("ZZS", "2026-12-28", "100.0000", "4")],
    "core.series": [{ id: "ZZA", currency: "USD" }, { id: "ZZNEW", currency: "USD" }, { id: "ZZEUR", currency: "EUR" }],
  };
});
afterEach(cleanup);

describe("the price of the card", () => {
  it("is the newest stored close with its own day, not the close the figures were made with", async () => {
    expect(await cardPrice(supabase, stored("ZZA"), TODAY)).toEqual({ text: "$1,104.25", day: "Dec 30, 2026" });
  });
  it("after a split since the last count of shares it is the close before it, as in the page's other figures", async () => {
    expect(await cardPrice(supabase, stored("ZZS"), TODAY)).toEqual({ text: "$400.00", day: "Dec 24, 2026" });
  });
  it("none stored yet: the sentence of the repair before it, only where the registry says that one can come", async () => {
    expect(await cardPrice(supabase, stored("ZZNEW"), TODAY)).toBe(SAY.noPriceYet);
    for (const ticker of ["ZZEUR", "ZZNONE", null]) expect(await cardPrice(supabase, stored(ticker), TODAY), String(ticker)).toBe("No usable price is stored.");
    db.tables["core.series"] = null;
    expect(await cardPrice(supabase, stored("ZZNEW"), TODAY)).toBe("No usable price is stored.");
  });
  it("closes in another currency: none is shown and none promised; while the registry does not answer, none is called dollars", async () => {
    db.tables["markets.price_basis_latest"]!.push(close("ZZEUR", "2026-12-30", "50.0000"));
    expect(await cardPrice(supabase, stored("ZZEUR"), TODAY)).toBe("No usable price is stored.");
    const registry = db.tables["core.series"];
    db.tables["core.series"] = null;
    expect(await cardPrice(supabase, stored("ZZEUR"), TODAY)).toBe("The price could not be read now.");
    // the registry fails once, and answers when the card asks: still no euro close in dollars
    let asked = 0;
    Object.defineProperty(db.tables, "core.series", { configurable: true, get: () => (asked++ ? registry : null) });
    expect(await cardPrice(supabase, stored("ZZEUR"), TODAY)).toBe("No usable price is stored.");
    expect(asked).toBe(2);
  });
  it("every stored close lies after a split the count does not know: no promise that the next update mends it", async () => {
    db.tables["core.series"]!.push({ id: "ZZS", currency: "USD" });
    db.tables["markets.price_basis_latest"] = [close("ZZS", "2026-12-28", "100.0000", "4"), close("ZZS", "2026-12-29", "101.0000")];
    expect(await cardPrice(supabase, stored("ZZS"), TODAY)).toBe("No usable price is stored.");
  });
  it("figures that rest on counts of two days: the newest count decides at a split, as in the lab", async () => {
    const two = stored("ZZS");
    two.figures.push({ id: 2, line_id: "shares", segment: null, period_start: null, period_end: "2026-07-30" } as never);
    two.rests.set(7, [1, 2]);
    expect(await cardPrice(supabase, two, TODAY)).toEqual({ text: "$400.00", day: "Dec 24, 2026" });
    // no count at all: the end of the newest fiscal year
    const none = { ...two, figures: [], measures: [{ ...two.measures[0], basis: "fiscal year", fiscal_year: 2026, period_end: "2026-09-30" }] } as unknown as Stored;
    expect(await cardPrice(supabase, none, TODAY)).toEqual({ text: "$400.00", day: "Dec 24, 2026" });
  });
  it("only the database is read, and the page takes nothing but the switch from the calculation's own file", async () => {
    const outside = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("nothing is asked outside"));
    await cardPrice(supabase, stored("ZZA"), TODAY);
    expect(outside).not.toHaveBeenCalled();
    outside.mockRestore();
    expect([...new Set(db.reads)].sort()).toEqual(["core.series", "markets.price_basis_latest"]);
    const page = readFileSync("app/companies/[company]/page.tsx", "utf8");
    expect([...page.matchAll(/import \{([^}]*)\} from "@\/lib\/companies\/valuation[^"]*"/g)].map((m) => m[1].trim())).toEqual(["hasBlock"]);
    expect(page).not.toMatch(/askValuation|storedInputs|valuation_service|api\/companies\/valuation|lazy-valuation/);
  });
  it("closes that cannot be read: the close the stored figures were made with, with its day; without one it says that it could not be read", async () => {
    db.tables["markets.price_basis_latest"] = null;
    expect(await cardPrice(supabase, stored("ZZA"), TODAY)).toEqual({ text: "$90.00", day: "Nov 2, 2026" });
    expect(await cardPrice(supabase, { ...stored("ZZA"), measures: [] }, TODAY)).toBe("The price could not be read now.");
  });
});

describe("the card", () => {
  it("the price, its currency and day, and one button to the lab; no value, no place kept for one", () => {
    render(<PriceCard price={{ text: "$104.25", day: "Dec 30, 2026" }} href="/companies/ZZA/valuation" />);
    const card = screen.getByRole("region", { name: "Valuation" });
    expect(card.textContent).toContain("$104.25");
    expect(card.textContent).toContain("Stored close of Dec 30, 2026, in US dollars");
    expect(screen.getByRole("link", { name: "Generate valuation" }).getAttribute("href")).toBe("/companies/ZZA/valuation");
    expect(card.querySelectorAll("a, button, input")).toHaveLength(1);
    expect(card.textContent).not.toMatch(/Bear|Base|Bull/);
  });
  it("without a price the sentence stands in its place, and the button stays", () => {
    render(<PriceCard price={SAY.noPriceYet} href="/companies/ZZA/valuation" />);
    expect(screen.getByTestId("price-card").textContent).toContain("The price is not here yet; it comes with the next update, at 02:30 Tbilisi time after a US trading day.");
    expect(screen.getByTestId("price-card").textContent).not.toMatch(/\$|Stored close/);
    expect(screen.getByRole("link", { name: "Generate valuation" })).toBeTruthy();
  });
});
