// The owner's order of 2026-12-30: a one-off gain must not look like normal profit. The rule on the printed amounts of three companies
// (worked out from the stored lines on 2026-12-30), its edges, the typed reasons, and the page on the INVENTED company of the sample.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import CompanyView from "@/app/companies/CompanyView";
import { companiesTables, withOneOffGains, withPeers } from "@/e2e/companies-sample";
import type { PeerRows, Stored } from "@/lib/companies/load";
import { findIn, isLarge, LARGE, noteOf, REASONS, RULE_MEASURES, sentenceOf, type Basis, type Reason } from "@/lib/companies/not-the-business";
import { PEER_MEASURES } from "@/lib/companies/peer-rules";
import { buildPeers } from "@/lib/companies/peers";
import { annualOnly, buildShown } from "@/lib/companies/periods";
import { buildPage } from "@/lib/companies/view";

const M = 1e6;
type Given = Partial<Record<(typeof RULE_MEASURES)[number], number>>;
const TWELVE = "the twelve months to Sep 30, 2026";
const find = (ticker: string, period: Basis, end: string, given: Given, reasons = REASONS) => findIn((id) => (given[id] === undefined ? null : given[id] * M), { ticker, period, end }, reasons);
const say = (ticker: string, period: Basis, end: string, said: string, given: Given) => find(ticker, period, end, given).map((found) => sentenceOf(found, { said }))[0] ?? null;

const ALPHABET: Given = { operating_income_shown: 156_976, outside_business: 133_737 };
const AMAZON: Given = { operating_income_shown: 104_366, outside_business: 74_283 };
const BOEING: Given = { operating_income_shown: 4_281, outside_business: 1_125, one_off_disposals: 9_672, operating_income_without_disposals: -5_391 };

describe("the three companies the owner named", () => {
  it("Alphabet, the twelve months: how much, why, and what it lifts; the private company is not named", () => {
    expect(say("GOOGL", "last twelve months", "2026-09-30", TWELVE, ALPHABET)).toBe(
      "In the twelve months to Sep 30, 2026, $133.7 billion of income did not come from the business itself: in the first nine months of 2026 it came mainly from unrealized gains on shares that were not publicly traded, largely those of a private company, which the report does not name, and of SpaceX before its stock market listing. It lifts net income and earnings per share, but is not part of the operating income of $157.0 billion.",
    );
  });
  it("Amazon, the twelve months", () => {
    expect(say("AMZN", "last twelve months", "2026-09-30", TWELVE, AMAZON)).toBe(
      "In the twelve months to Sep 30, 2026, $74.28 billion of income did not come from the business itself: in the first half of 2026 it came primarily from gains on the company's investments in Anthropic. It lifts net income and earnings per share, but is not part of the operating income of $104.4 billion.",
    );
  });
  it("Boeing, 2025: the gain stands inside operating income, and what that is without it", () => {
    expect(say("BA", "fiscal year", "2025-12-31", "fiscal 2025", BOEING)).toBe(
      "In fiscal 2025, a gain of $9.67 billion on things the company sold is not income of the business itself: it came mainly from the sale of Digital Aviation Solutions. It stands inside operating income, so it lifts operating income, its margin and EBITDA as well as net income and earnings per share; without it there would be an operating loss of $5.39 billion instead of an operating income of $4.28 billion.",
    );
  });
});

describe("the rule", () => {
  it("a fifth of operating income is large, a dollar less is not; a loss and an operating loss count by their size", () => {
    expect(LARGE).toBe(0.2);
    for (const [amount, operating, large] of [[200, 1000, true], [199, 1000, false], [-200, 1000, true], [-199, 1000, false], [200, -1000, true], [199, -1000, false], [1, 0, true], [0, 0, false], [0, 1000, false]] as const)
      expect(isLarge(amount, operating), `${amount} against ${operating}`).toBe(large);
  });
  it("without operating income or without the amount nothing is said", () => {
    expect(find("ZZ", "fiscal year", "2025-12-31", { outside_business: 500 })).toEqual([]);
    expect(find("ZZ", "fiscal year", "2025-12-31", { operating_income_shown: 1000 })).toEqual([]);
  });
  const plain = (given: Given) => say("ZZ", "fiscal year", "2025-12-31", "fiscal 2025", given);
  it("a loss is said as a loss, and it lowers", () => {
    expect(plain({ operating_income_shown: 1000, outside_business: -300 })).toBe("In fiscal 2025, $300 million was lost outside the business itself (losses on investments count here). It lowers net income and earnings per share, but is not part of the operating income of $1.00 billion.");
    expect(plain({ operating_income_shown: 1000, one_off_disposals: -300, operating_income_without_disposals: 1300 })).toBe("In fiscal 2025, a loss of $300 million on things the company sold is not income of the business itself. It lowers net income and earnings per share. If the company counts it inside operating income, that figure, its margin and EBITDA are lower too, and without it there would be an operating income of $1.30 billion.");
  });
  it("without a line for the interest paid a gain is said as what is left after it, and a loss, which could be that interest, is not", () => {
    expect(plain({ operating_income_shown: 1000, outside_business_after_interest: 300 })).toContain("$300 million of income, after the interest paid, did not come from the business itself");
    expect(plain({ operating_income_shown: 1000, outside_business_after_interest: -300 })).toBeNull();
    expect(plain({ operating_income_shown: 1000, outside_business: 100, outside_business_after_interest: 300 }), "where the interest is known it decides").toBeNull();
  });
  it("a gain on one and a loss on the other are two sales: both are said, each with its own size", () => {
    const found = find("ZZ", "fiscal year", "2025-12-31", { operating_income_shown: 1000, one_off_disposals: 300, one_off_business_sale: -400, operating_income_without_disposals: 700 });
    expect(found.map(({ amount, without }) => [amount, without])).toEqual([[-400 * M, null], [300 * M, 700 * M]]);
    expect(find("ZZ", "fiscal year", "2025-12-31", { operating_income_shown: 1000, one_off_disposals: 300, one_off_business_sale: -150 }).map((f) => f.amount), "the small one is not large").toEqual([300 * M]);
  });
  it("beside an operating loss, and beside zero", () => {
    expect(plain({ operating_income_shown: -1000, outside_business: 300 })).toContain("but is not part of the operating loss of $1.00 billion.");
    expect(plain({ operating_income_shown: 0, outside_business: 300 })).toContain("but is not part of operating income, which was zero.");
  });
  it("a sale that stands in the filing as assets and as a business is one sale: the larger, never the sum", () => {
    const found = find("ZZ", "fiscal year", "2025-12-31", { operating_income_shown: 1000, one_off_disposals: 150, one_off_business_sale: 190, operating_income_without_disposals: 850 });
    expect(found).toEqual([]);
    const [one] = find("ZZ", "fiscal year", "2025-12-31", { operating_income_shown: 1000, one_off_disposals: 150, one_off_business_sale: 400, operating_income_without_disposals: 850 });
    expect([one.amount, one.without]).toEqual([400 * M, null]);
  });
});

describe("the typed reasons", () => {
  it("hold for exactly their company, period, kind and a gain", () => {
    const why = (ticker: string, period: Basis, end: string, given: Given) => find(ticker, period, end, given)[0].reason;
    expect(why("GOOGL", "last twelve months", "2026-09-30", ALPHABET)).not.toBeNull();
    expect(why("GOOGL", "last twelve months", "2026-12-31", ALPHABET), "a later period").toBeNull();
    expect(why("GOOGL", "fiscal year", "2026-09-30", ALPHABET), "another kind of period").toBeNull();
    expect(why("AMZN", "fiscal year", "2024-12-31", ALPHABET), "an earlier year").toBeNull();
    expect(why("ZZTOOL", "last twelve months", "2026-09-30", ALPHABET), "another company").toBeNull();
    expect(why("BA", "fiscal year", "2025-12-31", { operating_income_shown: 4_281, outside_business: 1_125 }), "another kind").toBeNull();
    expect(why("GOOGL", "last twelve months", "2026-09-30", { ...ALPHABET, outside_business: -133_737 }), "a loss").toBeNull();
    expect(say("GOOGL", "last twelve months", "2026-12-31", "the twelve months to Dec 31, 2026", ALPHABET)).toBe("In the twelve months to Dec 31, 2026, $133.7 billion of income did not come from the business itself (interest received and gains on investments count here). It lifts net income and earnings per share, but is not part of the operating income of $157.0 billion.");
  });
  it("say nothing when the rule finds nothing", () => expect(find("GOOGL", "last twelve months", "2026-09-30", { operating_income_shown: 156_976, outside_business: 10_000 })).toEqual([]));
  it("are whole: one for each company, period and kind, a source with address and day, and no typed number of money", () => {
    expect(REASONS.map((r) => `${r.ticker} ${r.period}`)).toEqual(["GOOGL last twelve months", "GOOGL fiscal year", "AMZN last twelve months", "AMZN fiscal year", "BA last twelve months", "BA fiscal year"]);
    expect(new Set(REASONS.map((r) => `${r.ticker} ${r.period} ${r.end} ${r.kind}`)).size).toBe(REASONS.length);
    for (const r of REASONS) {
      expect(r.why, r.ticker).not.toMatch(/[—·$%]|\.$|billion|million/);
      expect(r.sources.length).toBeGreaterThan(0);
      for (const s of r.sources) {
        expect(s.link).toMatch(/^https:\/\/(s2\.q4cdn\.com|s206\.q4cdn\.com|boeing\.mediaroom\.com)\//);
        expect(s.read).toMatch(/^2026-\d\d-\d\d$/);
        expect(s.page === null || s.page > 0).toBe(true);
      }
    }
  });
});

/** ZZTOOL over these tables, as the loader hands it over. */
function stored(tables: ReturnType<typeof companiesTables>, ticker = "ZZTOOL"): Stored {
  const company = tables.company_list.find((c) => c.ticker === ticker)!;
  const of = (name: string) => tables[name].filter((row) => row.company_id === company.id);
  const rests = new Map<number, number[]>();
  for (const link of of("measure_figures") as { measure_id: number; figure_id: number }[]) rests.set(link.measure_id, [...(rests.get(link.measure_id) ?? []), link.figure_id]);
  return structuredClone({ company, rests, reading: null, documents: of("documents"), figures: of("figures_current"), checks: of("checks_current"), measures: of("measures_current"), definitions: tables.measure_definitions, lines: tables.lines, industry: of("industries_current")[0] ?? null }) as unknown as Stored;
}
/** The page in Annual, as the site draws it: the fiscal years alone. */
const annual = (stored: Stored) => buildShown(stored, "year").page;
const draw = (page: ReturnType<typeof buildPage>) => new DOMParser().parseFromString(renderToStaticMarkup(<CompanyView page={page} />), "text/html");
const notes = (page: ReturnType<typeof buildPage>, id: string, period: string) => [...page.more.measures, ...(page.more.priced?.rows ?? []), ...page.more.statements.flatMap((s) => s.rows)].filter((r) => r.id === id).flatMap((r) => r.details.find((d) => d.period.startsWith(period))?.notes ?? []).join(" ");

describe("the page, on an invented company", () => {
  const gains = withOneOffGains(companiesTables());
  const page = buildPage(stored(gains));

  it("without a large amount there is no sentence and no note", () => {
    const quiet = buildPage(stored(companiesTables()));
    expect(quiet.notTheBusiness).toEqual([]);
    expect(draw(annual(stored(companiesTables()))).querySelector('[data-testid="not-the-business"]')).toBeNull();
    expect(JSON.stringify(quiet)).not.toContain("this figure rests on it");
  });
  it("one sentence for the period on the screen, between the large figures and In short; the last twelve months have theirs on their own", () => {
    expect(page.notTheBusiness.map(({ year }) => year)).toEqual([null, 2026]);
    const doc = draw(annual(stored(gains)));
    const box = doc.querySelectorAll('[data-testid="not-the-business"]');
    expect([box.length, box[0].textContent!.match(/Read the profit with care\./g)!.length], "one box, its bold start once").toEqual([1, 1]);
    const said = [...box[0].querySelectorAll('[data-testid="not-the-business-period"]')];
    expect(said.map((el) => el.textContent)).toEqual([
      expect.stringContaining("Read the profit with care. In fiscal 2026, a gain of $860 million on things the company sold is not income of the business itself. It lifts net income and earnings per share. If the company counts it inside operating income, that figure, its margin and EBITDA are higher too, and without it there would be an operating income of $850 million."),
    ]);
    expect(doc.querySelector('[data-testid="tiles"]')!.nextElementSibling).toBe(box[0]);
    expect(said.map((el) => el.querySelectorAll("a").length), "no reason, no source").toEqual([0]);
    const twelve = buildShown(stored(gains), "twelve").sheet;
    expect(typeof twelve === "object" && twelve?.gains.map((one) => one.sentence)).toEqual([
      expect.stringContaining("In the twelve months to Sep 30, 2026, $1.45 billion of income did not come from the business itself (interest received and gains on investments count here)."),
    ]);
    expect(said.map((el) => el.textContent).join()).not.toMatch(/[—·]/);
  });
  it("a typed reason brings its source with page and day", () => {
    const reason: Reason = { ticker: "ZZTOOL", period: "fiscal year", end: "2026-06-30", kind: "disposals", inside_operating_income: true, why: "it came mainly from the sale of an invented mill", sources: [{ name: "Invented, annual report 2026", link: "https://invented.example/report.pdf", page: 7, read: "2026-12-30" }] };
    const [year] = draw(buildPage(annualOnly(stored(gains)), [reason])).querySelectorAll('[data-testid="not-the-business-period"]');
    expect(year.textContent).toContain("it came mainly from the sale of an invented mill. It stands inside operating income");
    expect([year.querySelector("a")!.textContent, year.querySelector("a")!.getAttribute("href")]).toEqual(["Invented, annual report 2026, page 7, read on Dec 30, 2026", "https://invented.example/report.pdf"]);
  });
  it("what rests on the period says so behind its tap, and nothing else does", () => {
    const NET = "Net income of the twelve months to Sep 30, 2026 includes $1.45 billion from outside the business itself, before tax: this figure rests on it.";
    for (const id of ["net_margin", "cash_against_profit"]) expect(notes(page, id, "Last twelve months"), id).toContain(NET);
    expect(notes(page, "operating_margin", "Last twelve months"), "it is not in operating income").not.toContain("rests on it");
    const OPERATING = "Operating income of fiscal 2026 may include a gain of $860 million on things the company sold: this figure rests on it. If it does, without it there would be an operating income of $850 million.";
    for (const id of ["operating_margin", "ebitda", "ebitda_margin", "return_on_operating_assets", "net_debt_to_ebitda", "cover", "operating_income_growth"]) expect(notes(page, id, "Fiscal 2026"), id).toContain(OPERATING);
    for (const id of ["net_income", "net_margin"]) expect(notes(page, id, "Fiscal 2026"), id).toContain("Net income of fiscal 2026 includes a gain of $860 million");
    for (const id of ["gross_margin", "free_cash_flow", "net_debt", "revenue_shown"]) expect(notes(page, id, "Fiscal 2026"), id).not.toContain("rests on it");
    expect(notes(page, "operating_margin", "Fiscal 2025")).not.toContain("rests on it");
    expect(page.tiles.find((t) => t.row.id === "operating_margin")!.row.details[0].notes.join(" "), "one of the four large figures").toContain(OPERATING);
    expect(page.charts.profit!.details[0].notes.join(" "), "the picture of cash against profit").toContain("Net income of fiscal 2026 includes");
  });
  it("a growth that starts from such a year says so in the year after", () => {
    const rows = stored(companiesTables());
    for (const m of rows.measures) if (m.basis === "fiscal year" && m.fiscal_year === 2025 && m.measure_id === "one_off_disposals") Object.assign(m, { value: 900 * M, reason: null });
    const after = buildPage(rows);
    expect(after.notTheBusiness, "not a period of the top").toEqual([]);
    expect(notes(after, "operating_income_growth", "Fiscal 2026")).toContain("Operating income of fiscal 2025 may include a gain of $900 million");
    expect(notes(after, "operating_margin", "Fiscal 2026")).not.toContain("rests on it");
  });
  it("two sales of opposite signs in one year are two paragraphs of the box", () => {
    const rows = stored(companiesTables());
    for (const m of rows.measures) if (m.basis === "fiscal year" && m.fiscal_year === 2026 && (m.measure_id === "one_off_disposals" || m.measure_id === "one_off_business_sale")) Object.assign(m, { value: (m.measure_id === "one_off_disposals" ? 900 : -800) * M, reason: null });
    expect(buildPage(rows).notTheBusiness.map((one) => one.sentence.slice(0, 41))).toEqual(["In fiscal 2026, a gain of $900 million on", "In fiscal 2026, a loss of $800 million on"]);
  });

  describe("the growth over the last twelve months, which starts from the twelve months one year before", () => {
    const growth = (rows: Stored) => notes(buildPage(rows), "operating_income_growth", "Last twelve months");
    /** ZZTOOL's growth over the twelve months with a value and the operating income of all the periods it is worked out from, as the job links them. */
    const withGrowth = () => {
      const rows = stored(companiesTables());
      const m = rows.measures.find((one) => one.measure_id === "operating_income_growth" && one.basis === "last twelve months")!;
      Object.assign(m, { value: 0.2, reason: null });
      const used = rows.figures.filter((f) => f.line_id === "operating_income" && f.segment === null && ["2025-06-30", "2026-06-30", "2025-09-30", "2026-09-30"].includes(f.period_end));
      rows.rests.set(m.id, used.map((f) => f.id));
      return { rows, part: used.find((f) => f.period_end === "2025-09-30")! };
    };
    const sold = (rows: Stored, part: Stored["figures"][number], value: number) => rows.figures.push({ ...part, id: 999_990, line_id: "disposal_gain", value });

    it("nothing sold: no note", () => {
      expect(growth(withGrowth().rows)).not.toContain("starts from");
    });
    it("a large gain in the part of the year before that the reports give by itself", () => {
      const { rows, part } = withGrowth();
      sold(rows, part, part.value * 0.5);
      expect(growth(rows)).toMatch(/This growth starts from the twelve months one year before\. In them, from Jul 1, 2025 to Sep 30, 2025, stands a gain of \$\d+ million on things the company sold\./);
    });
    it("a small one there is not said", () => {
      const { rows, part } = withGrowth();
      sold(rows, part, part.value * 0.1);
      expect(growth(rows)).not.toContain("starts from");
    });
    it("a large one in the fiscal year that ends in them is said as what it is, and a margin does not say it", () => {
      const { rows } = withGrowth();
      for (const m of rows.measures) if (m.basis === "fiscal year" && m.fiscal_year === 2025 && m.measure_id === "one_off_disposals") Object.assign(m, { value: 900 * M, reason: null });
      const page = buildPage(rows);
      expect(growth(rows)).toContain("This growth starts from the twelve months one year before. Part of fiscal 2025, which held a gain of $900 million on things the company sold, lies in them.");
      expect(notes(page, "operating_margin", "Last twelve months")).not.toContain("starts from");
    });
  });
  it("in Peers a peer's figure says it too, from the measures its rows are read with", () => {
    expect(PEER_MEASURES).toEqual(expect.arrayContaining([...RULE_MEASURES]));
    const six = withPeers(companiesTables(), 1);
    const own = stored(six);
    const gear = stored(six, "ZZGEAR");
    for (const m of gear.measures) if (m.measure_id === "one_off_disposals") Object.assign(m, { value: 900 * M, reason: null });
    gear.measures = gear.measures.filter((m) => PEER_MEASURES.includes(m.measure_id));
    const rows: PeerRows = { peers: [gear.company.id], chosen: false, none: null, others: [], stored: [gear], list: null };
    const table = buildPeers(own, buildPage(own), rows);
    const margin = table.rows.find((r) => r.id === "operating_margin")!.cells;
    expect(margin[1].detail.notes.join(" ")).toContain("a gain of $900 million on things the company sold: this figure rests on it.");
    expect(margin[0].detail.notes.join(" ")).not.toContain("rests on it");
  });
  it("a note for a loss reads as one", () => {
    const [loss] = find("ZZ", "fiscal year", "2025-12-31", { operating_income_shown: 1000, outside_business: -300 });
    expect(noteOf(loss, "net_income", { said: "fiscal 2025" })).toBe("Net income of fiscal 2025 includes a loss of $300 million from outside the business itself, before tax: this figure rests on it.");
    expect(noteOf(loss, "operating_income", { said: "fiscal 2025" })).toBeNull();
  });
});
