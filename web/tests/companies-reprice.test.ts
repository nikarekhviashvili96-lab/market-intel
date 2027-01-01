// @vitest-environment node
// The figures made with a price at the newest stored close (the owner's order of 2027-01-01, D-783), on the INVENTED companies of the
// sample: the newest periods are worked out again by the definition's own stored expression, each figure carries the day of the close it
// was made with, and whatever cannot be proven stays as it is stored. The new figures are checked here by plain arithmetic on the stored
// rows, not by the function that made them.
import { beforeEach, describe, expect, it } from "vitest";
import { companiesTables, withCompared, withQuarters } from "@/e2e/companies-sample";
import { formulasOf } from "@/lib/companies/formula";
import type { MeasureRow, Stored } from "@/lib/companies/load";
import { buildShown } from "@/lib/companies/periods";
import { countDay, repriced, withNewestCloses } from "@/lib/companies/reprice";
import { db, supabase } from "./fake-closes";

const tables = withQuarters(withCompared(companiesTables()));
const names = new Map(tables.measure_names_current.map((n) => [n.measure_id, n]));
function company(ticker: string): Stored {
  const one = tables.company_list.find((c) => c.ticker === ticker) as unknown as Stored["company"];
  const of = <T,>(name: string) => tables[name].filter((row) => row.company_id === one.id) as T[];
  const rests = new Map<number, number[]>();
  for (const link of of<{ measure_id: number; figure_id: number }>("measure_figures")) rests.set(link.measure_id, [...(rests.get(link.measure_id) ?? []), link.figure_id]);
  return structuredClone({
    company: one, rests, reading: null, documents: of("documents"), figures: of("figures_current"), checks: of("checks_current"), measures: of("measures_current"), quarters: of("quarters_current"),
    definitions: tables.measure_definitions.map((d) => ({ ...d, short: names.get(d.id)?.short, tells: names.get(d.id)?.tells })), lines: tables.lines, industry: null,
  }) as unknown as Stored;
}
const NEW = { close: "160.0000", day: "2026-12-30" };
const PRICED = ["market_value", "enterprise_value", "ev_to_ebitda", "ev_to_revenue", "price_to_earnings", "free_cash_flow_yield"];
const newestYear = (stored: Stored) => Math.max(...stored.measures.flatMap((m) => (m.fiscal_year ?? [])));
const row = (stored: Stored, id: string, year: number | "twelve"): MeasureRow => stored.measures.find((m) => m.measure_id === id && m.segment === null && (year === "twelve" ? m.basis === "last twelve months" : m.basis === "fiscal year" && m.fiscal_year === year))!;
const near = (got: number | null, wanted: number) => expect(Math.abs(got! - wanted) / Math.abs(wanted)).toBeLessThan(1e-9);

describe("a stale stored close and a newer one", () => {
  const stored = company("ZZFORG"); // its rows were made with 148.20 of 24 December
  const again = repriced(stored, NEW);
  const year = newestYear(stored);

  it.each([year, "twelve"] as const)("the newest period (%s): every figure made with the price is worked out with the newest close and carries its day", (at) => {
    const [before, after] = [(id: string) => row(stored, id, at), (id: string) => row(again, id, at)];
    for (const id of PRICED) expect([id, after(id).close_day, after(id).close_price]).toEqual([id, "2026-12-30", 160]);
    // by hand: the count of shares the stored value was made with is the stored value over its close, 1,170,000,000
    const shares = before("market_value").value! / 148.2;
    near(shares, 1_170_000_000);
    near(after("market_value").value, 187_200_000_000);
    // enterprise value: only the market value in it moved
    near(after("enterprise_value").value, before("enterprise_value").value! + (187_200_000_000 - before("market_value").value!));
    // the two multiples of enterprise value move with it, over the same EBITDA and revenue
    near(after("ev_to_ebitda").value, before("ev_to_ebitda").value! * (after("enterprise_value").value! / before("enterprise_value").value!));
    near(after("ev_to_revenue").value, before("ev_to_revenue").value! * (after("enterprise_value").value! / before("enterprise_value").value!));
    // the price over earnings rises with the price, the yield of free cash falls with it
    near(after("price_to_earnings").value, (before("price_to_earnings").value! * 160) / 148.2);
    near(after("free_cash_flow_yield").value, (before("free_cash_flow_yield").value! * 148.2) / 160);
  });

  it("an older period is not touched, and nothing that is not made with a price", () => {
    const touched = again.measures.filter((m, i) => m !== stored.measures[i]);
    expect(touched.length).toBe(2 * PRICED.length);
    expect(touched.every((m) => PRICED.includes(m.measure_id) && (m.basis === "last twelve months" || m.fiscal_year === year))).toBe(true);
    expect(row(again, "market_value", year - 1)).toBe(row(stored, "market_value", year - 1));
    expect(row(again, "market_value", year - 1).close_day).toBe("2026-12-24");
  });

  it("the page shows the new figure with the new day, and its formula still gives it: 'Last closing price' is the newest close", () => {
    for (const view of ["year", "twelve"] as const) {
      const shown = buildShown(again, view);
      const formula = formulasOf(again, shown).market_value;
      const filled = Object.values(formula.at).filter((one) => "parts" in one && one.parts.some((part) => part.period === "Dec 30, 2026"));
      expect(filled.length, view).toBe(1);
      expect(filled[0]).toMatchObject({ result: "$187.2 billion" });
      expect(JSON.stringify(formula.at)).not.toContain("do not add up");
      expect(JSON.stringify(shown)).toContain("Dec 30, 2026");
    }
  });

  it("no newer close, none at all, or one that is no price: the stored rows stand, the very same", () => {
    expect(repriced(stored, { close: "150.0000", day: "2026-12-24" })).toBe(stored);
    expect(repriced(stored, { close: "150.0000", day: "2026-12-01" })).toBe(stored);
    expect(repriced(stored, null)).toBe(stored);
    for (const close of ["", "abc", "0", "-5"]) expect(repriced(stored, { close, day: "2026-12-30" })).toBe(stored);
  });
});

describe("what cannot be proven stays as it is stored", () => {
  it("a stored value its own formula does not give keeps its value and its day, and so does all that rests on it; the rest moves", () => {
    const stored = company("ZZFORG");
    const year = newestYear(stored);
    row(stored, "market_value", year).value! *= 1.01; // not the count of shares times the close
    const again = repriced(stored, NEW);
    for (const id of PRICED) {
      expect(row(again, id, year), id).toBe(row(stored, id, year)); // each rests on the market value: none mixes two closes
      expect(row(again, id, "twelve").close_day, id).toBe("2026-12-30");
    }
  });

  it("a row that is empty for 'no stored price' stays empty with its reason: a count the job refused is not stored, so none is guessed", () => {
    const stored = company("ZZLOSS");
    const empty = stored.measures.filter((m) => m.reason === "no stored price");
    expect(empty.length).toBeGreaterThan(0);
    expect(repriced(stored, NEW)).toBe(stored);
    expect(countDay(stored)).toBeNull();
  });

  it("a newer count of the whole company's shares is stored, up to the day of the newest close: the job would take it, so the rows stay as stored", () => {
    const stored = company("ZZFORG");
    const day = countDay(stored)!;
    const count = stored.figures.find((f) => f.line_id === "shares_outstanding" && f.period_end === day)!;
    stored.figures.push({ ...count, id: 9_999_998, period_end: "2026-12-28", value: count.value * 2 }); // no row rests on it yet
    const again = repriced(stored, NEW);
    expect(again).toBe(stored);
    expect(row(again, "market_value", "twelve").close_day).toBe("2026-12-24");
    // a count dated after the newest close is not one the job could take with it
    const later = company("ZZFORG");
    later.figures.push({ ...count, id: 9_999_997, period_end: "2026-12-31" });
    expect(row(repriced(later, NEW), "market_value", "twelve").close_day).toBe("2026-12-30");
    // nor is the count of one segment, which is no count of the whole company
    const part = company("ZZFORG");
    part.figures.push({ ...count, id: 9_999_996, period_end: "2026-12-28", segment: "a part" });
    expect(row(repriced(part, NEW), "market_value", "twelve").close_day).toBe("2026-12-30");
  });

  it("figures that rest on counts of shares of two days: no single close is safe for all, so nothing moves", () => {
    const stored = company("ZZFORG");
    const day = countDay(stored)!;
    expect(day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const count = stored.figures.find((f) => f.line_id === "shares_outstanding" && f.period_end === day)!;
    const twelve = row(stored, "market_value", "twelve");
    const other = { ...count, id: 9_999_999, period_end: "2020-01-01" };
    stored.figures.push(other);
    stored.rests.set(twelve.id, [...(stored.rests.get(twelve.id) ?? []).filter((id) => id !== count.id), other.id]);
    expect(countDay(stored)).toBeNull();
    expect(repriced(stored, NEW)).toBe(stored);
  });
});

describe("the quarterly view", () => {
  it("the newest quarter's figures are worked out again; an older quarter is not", () => {
    const stored = company("ZZGRID"); // 88.10 of 24 December
    const again = repriced(stored, { close: "100.0000", day: "2026-12-30" });
    const last = stored.quarters!.map((q) => q.quarter_end).sort().at(-1)!;
    const of = (from: Stored, id: string) => from.quarters!.find((q) => q.kind === "measure" && q.item_id === id && q.quarter_end === last)!;
    near(of(again, "market_value").value, (of(stored, "market_value").value! / 88.1) * 100);
    near(of(again, "enterprise_value").value, of(stored, "enterprise_value").value! + of(again, "market_value").value! - of(stored, "market_value").value!);
    expect(of(again, "ev_to_ebitda").close_day).toBe("2026-12-30");
    expect(again.quarters!.filter((q, i) => q !== stored.quarters![i]).every((q) => q.quarter_end === last && q.kind === "measure")).toBe(true);
    expect(JSON.stringify(buildShown(again, "quarter"))).toContain("Dec 30, 2026");
  });
});

describe("the closes of a page are read together (Compare, a company's page)", () => {
  const basis = (series_id: string, observation_date: string, raw_close: string, split_ratio = "1") => ({ series_id, observation_date, raw_close, split_ratio });
  const TODAY = "2026-12-31";
  beforeEach(() => {
    db.reads = [];
    db.tables = { "markets.price_basis_latest": [basis("ZZFORG", "2026-12-24", "148.2000"), basis("ZZFORG", "2026-12-30", "160.0000"), basis("ZZGRID", "2026-12-24", "88.1000"), basis("ZZGRID", "2026-12-29", "90.0000")], "core.series": [] };
  });

  it("two companies: each at its own newest close and day, and the reads do not grow with the companies or the figures", async () => {
    const [forge, grid, loss] = await withNewestCloses(supabase, [company("ZZFORG"), company("ZZGRID"), company("ZZLOSS")], TODAY);
    expect([row(forge, "market_value", "twelve").close_day, row(grid, "market_value", "twelve").close_day]).toEqual(["2026-12-30", "2026-12-29"]);
    near(row(forge, "market_value", "twelve").value, 187_200_000_000);
    expect(loss.measures.every((m) => m.close_day === null)).toBe(true);
    // the closes, the splits and the currencies once each for all three; the one ticker without a close in the last days is looked for once more
    expect(db.reads.sort()).toEqual(["core.series", "markets.price_basis_latest", "markets.price_basis_latest", "markets.price_basis_latest"]);
    db.reads = [];
    await withNewestCloses(supabase, [company("ZZFORG"), company("ZZGRID")], TODAY);
    expect(db.reads.sort()).toEqual(["core.series", "markets.price_basis_latest", "markets.price_basis_latest"]);
  });

  it("a company read before its closes were stored: 'no stored price' is no longer true, so the newest period says what is true; an older period and a company without closes keep the job's words", async () => {
    (db.tables["markets.price_basis_latest"] as object[]).push(basis("ZZLOSS", "2026-12-30", "9.5000"));
    const stored = company("ZZLOSS");
    const year = newestYear(stored);
    const [again] = await withNewestCloses(supabase, [stored], TODAY);
    for (const at of [year, "twelve"] as const) {
      const one = row(again, "market_value", at);
      expect([one.value, one.close_day, one.reason]).toEqual([null, null, "waits for the next reading"]);
      expect(one.detail).toBe("A closing price is stored now, of 2026-12-30, but this figure was made when the company was last read, before that price was there. It is worked out at the company's next reading, if a count of all its shares is stored then");
    }
    expect(row(again, "market_value", year - 1)).toBe(row(stored, "market_value", year - 1)); // an older period is not touched
    expect(JSON.stringify(buildShown(again, "year"))).toContain("waits for the next reading");
    // no close of its ticker: the job's own reason is still the true one
    db.tables["markets.price_basis_latest"] = [];
    expect(await withNewestCloses(supabase, [stored], TODAY)).toEqual([stored]);
    // a close older than the balance sheet: the job itself would give no value with it, and says so
    db.tables["markets.price_basis_latest"] = [basis("ZZLOSS", "2020-01-02", "9.5000")];
    expect(await withNewestCloses(supabase, [stored], TODAY)).toEqual([stored]);
  });

  it("closes that cannot be read: the stored rows stand as they are", async () => {
    db.tables["markets.price_basis_latest"] = null;
    const stored = company("ZZFORG");
    expect(await withNewestCloses(supabase, [stored], TODAY)).toEqual([stored]);
  });

  it("a split between the count of shares and the newest close: the price after it never meets the old count", async () => {
    // two shares for one on 29 December: 80 a share would halve the market value; the last close before the split is the stored one
    db.tables["markets.price_basis_latest"] = [basis("ZZFORG", "2026-12-24", "148.2000"), basis("ZZFORG", "2026-12-28", "150.0000"), basis("ZZFORG", "2026-12-29", "75.0000", "2"), basis("ZZFORG", "2026-12-30", "80.0000")];
    const stored = company("ZZFORG");
    const [again] = await withNewestCloses(supabase, [stored], TODAY);
    expect([row(again, "market_value", "twelve").close_day, row(again, "market_value", "twelve").close_price]).toEqual(["2026-12-28", 150]);
    near(row(again, "market_value", "twelve").value, 1_170_000_000 * 150);
  });
});
