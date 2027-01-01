// The cash river (SPEC-0028 REQ-2849, REQ-2850; AC-2845; the owner's orders D-774 point 3 and D-779): at every point what flows in equals
// what flows out, exactly; signs, new debt and a loss are drawn as what they are; the widths are the amounts; the table holds the
// picture's figures. The companies are the INVENTED ones of tests/fixtures/companies-sample.json and years made up here.
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import CashRiver from "@/app/companies/CashRiver";
import { companiesTables, withCompared, withRiver } from "@/e2e/companies-sample";
import { BAR, COSTS_SAID, decimal, drawRiver, ENGINE_DIGITS, forecastRiver, forecastYears, HAIRLINE, INSIDE_OTHER, NAMES, NOT_GIVEN, NOT_REPORTED, OLDER, POOL_SAID, POOL_TEXT, REST_SAID, reportedRiver, reportedYears, toUnits, unbalanced, type EngineYear, type Reported, type River } from "@/lib/companies/cash-river";
import type { Stored } from "@/lib/companies/load";
import { buildPage } from "@/lib/companies/view";
import { oneUnit, shortMoney } from "@/lib/companies/words";

const line = (label: string, value: number | string | null) => ({ label, value });
/** A year by its stored signs: a minus is cash that went out. "Everything else" is what the job would store. */
function year(v: { revenue: number; operating: number; investing?: number | null; equipment?: number | null; raised?: number | null; repaid?: number | null; shortTerm?: number | null; dividends?: number | null; buybacks?: number | null; other?: number; change?: number }): Reported {
  const named = [v.investing, v.raised, v.repaid, v.shortTerm, v.dividends, v.buybacks].reduce<number>((s, n) => s + (n ?? 0), 0);
  const other = v.other ?? 0;
  return {
    revenue: line("Revenue", v.revenue), operating: line("Operating cash flow", v.operating), investing: line("Investment", v.investing ?? null), ...(v.equipment === undefined ? {} : { equipment: line("Capital expenditure", v.equipment) }),
    raised: line("Debt raised", v.raised ?? null), repaid: line("Debt repaid", v.repaid ?? null), shortTerm: line("Short-term borrowing", v.shortTerm ?? null), dividends: line("Dividends", v.dividends ?? null),
    buybacks: line("Buybacks", v.buybacks ?? null), everythingElse: line("Everything else", other), change: line("Change in cash", v.change ?? v.operating + named + other),
  };
}
const river = (lines: Reported): River => {
  const made = reportedRiver(lines);
  if (made.is === "none") throw new Error(made.reason);
  return made.river;
};
const amount = (r: River, id: string) => { const node = r.nodes.find((n) => n.id === id); return node ? Number(decimal(node.amount, r.places)) : null; };
const sumOf = (r: River, some: (id: string) => boolean, end: "from" | "to") => r.links.filter((l) => some(l[end])).reduce((s, l) => s + l.amount, BigInt(0));
/** Every point by hand, apart from `unbalanced`: what comes in is the point, and what goes out is the point. */
function holds(r: River) {
  expect(unbalanced(r)).toEqual([]);
  for (const node of r.nodes) {
    const [into, out] = [r.links.filter((l) => l.to === node.id), r.links.filter((l) => l.from === node.id)];
    if (into.length) expect(into.reduce((s, l) => s + l.amount, BigInt(0)), `${node.label}: in`).toBe(node.amount);
    if (out.length) expect(out.reduce((s, l) => s + l.amount, BigInt(0)), `${node.label}: out`).toBe(node.amount);
    expect(into.length + out.length, node.label).toBeGreaterThan(0);
  }
}

const CASES: Record<string, Reported> = {
  "an ordinary year, cash fell": year({ revenue: 331_839, operating: 182_935, investing: -140_000, equipment: 115_948, raised: 9_000, repaid: -18_000, dividends: -26_445, buybacks: -22_271, other: -2_941 }),
  "a year with a loss and operating cash flow below nought": year({ revenue: 5_400, operating: -310, investing: -420, raised: 1_500, repaid: -200, dividends: null, buybacks: 0, other: 12 }),
  "new debt above what was repaid, cash grew": year({ revenue: 90_000, operating: 12_000, investing: -9_000, raised: 20_000, repaid: -4_000, dividends: -1_000, buybacks: -2_000, other: 0 }),
  "a business was sold: investing brought cash in": year({ revenue: 40_000, operating: 6_000, investing: 3_500, equipment: 1_200, repaid: -5_000, dividends: -900, buybacks: 0, other: -75.5 }),
  "amounts with cents": year({ revenue: 1000.1, operating: 200.2, investing: -0.3, raised: 0.1, dividends: -100.07, other: 0.01 }),
  "operating cash flow above revenue": year({ revenue: 100, operating: 130, investing: -50, dividends: -30 }),
  "nothing but the business and its cash pile": year({ revenue: 100, operating: 30 }),
  "a very small flow beside a very large one": year({ revenue: 500_000, operating: 200_000, investing: -150_000, dividends: -3, buybacks: -49_000 }),
  "a row of very small flows at one point": year({ revenue: 900_000, operating: 2, investing: -1, repaid: -1, dividends: -1, buybacks: -1, raised: 1, shortTerm: 1, other: 1 }),
};

describe("exact amounts", () => {
  it("counts in whole units of the smallest decimal place and writes them back unchanged", () => {
    expect(toUnits([0.1, 0.2, "0.30", -5])).toEqual({ places: 2, units: [BigInt(10), BigInt(20), BigInt(30), BigInt(-500)] });
    expect(toUnits([1e21])).toBeNull();
    expect(toUnits(["1,000"])).toBeNull();
    expect([decimal(BigInt(-500), 2), decimal(BigInt(30), 2), decimal(BigInt(5), 2), decimal(BigInt(0), 2), decimal(BigInt(-7), 0)]).toEqual(["-5", "0.3", "0.05", "0", "-7"]);
    // floating point would say that 0.1 + 0.2 is not 0.3: a year made of such amounts still adds up
    expect(reportedRiver(year({ revenue: 10, operating: 0.3, investing: -0.1, dividends: -0.2, change: 0 })).is).toBe("river");
  });
});

describe("a reported year", () => {
  it.each(Object.entries(CASES))("adds up at every point: %s", (_, lines) => {
    holds(river(lines));
  });

  it("takes each amount from its stored line and keeps the signs", () => {
    const r = river(CASES["an ordinary year, cash fell"]);
    expect(amount(r, "revenue")).toBe(331_839);
    expect(amount(r, "operating")).toBe(182_935);
    expect(amount(r, "costs")).toBe(331_839 - 182_935);
    expect(amount(r, "equipment")).toBe(115_948);
    expect(amount(r, "rest")).toBe(140_000 - 115_948);
    expect(r.nodes.find((n) => n.id === "raised")).toMatchObject({ column: 1, label: "Debt raised" });
    expect(r.nodes.find((n) => n.id === "repaid")).toMatchObject({ column: 3 });
    expect(amount(r, "other")).toBe(2_941);
    expect(r.nodes.find((n) => n.id === "other")).toMatchObject({ column: 3, label: NAMES.otherOut });
    // the change in cash, −17,722: taken from the pile, a source
    expect(r.nodes.find((n) => n.id === "cash")).toMatchObject({ column: 1, label: NAMES.fromCash });
    expect(amount(r, "cash")).toBe(17_722);
    expect(amount(r, "pool")).toBe(182_935 + 9_000 + 17_722);
    expect(sumOf(r, (id) => id === "pool", "from")).toBe(sumOf(r, (id) => id === "pool", "to"));
  });

  it("draws operating cash flow below nought as cash the business used, paid from the other sources", () => {
    const r = river(CASES["a year with a loss and operating cash flow below nought"]);
    expect(r.nodes.find((n) => n.id === "operating")).toBeUndefined();
    expect(amount(r, "costs")).toBe(5_400 + 310);
    expect(r.nodes.find((n) => n.id === "shortfall")).toMatchObject({ column: 0, label: NAMES.shortfall });
    expect(amount(r, "shortfall")).toBe(310);
    expect(r.nodes.find((n) => n.id === "used")).toMatchObject({ column: 3, label: NAMES.used });
    expect(amount(r, "used")).toBe(310);
    expect(r.nodes.find((n) => n.id === "other")).toMatchObject({ column: 1, label: NAMES.otherIn });
    expect(r.nodes.find((n) => n.id === "cash")).toMatchObject({ column: 3, label: NAMES.toCash });
    // a line the company does not report is said, and a nought is said: neither is drawn
    expect(r.absent).toEqual([{ label: "Short-term borrowing", reason: NOT_REPORTED }, { label: "Dividends", reason: NOT_REPORTED }]);
    // the stored reason of a missing line is passed on as it is
    expect(river({ ...CASES["a year with a loss and operating cash flow below nought"], dividends: { label: "Dividends", value: null, reason: "not readable in the company's file" } }).absent[1]).toEqual({ label: "Dividends", reason: "not readable in the company's file" });
    expect(r.nought).toEqual(["Buybacks"]);
    expect(r.nodes.some((n) => n.id === "dividends" || n.id === "buybacks")).toBe(false);
  });

  it("draws new debt as cash that came in, cash that grew as a use, and a sale as cash that came back", () => {
    const debt = river(CASES["new debt above what was repaid, cash grew"]);
    expect(debt.nodes.find((n) => n.id === "raised")).toMatchObject({ column: 1 });
    expect(amount(debt, "raised")).toBe(20_000);
    expect(amount(debt, "repaid")).toBe(4_000);
    expect(debt.nodes.find((n) => n.id === "cash")).toMatchObject({ column: 3, label: NAMES.toCash });
    expect(amount(debt, "cash")).toBe(16_000);
    expect(debt.nodes.some((n) => n.id === "other")).toBe(false);
    const sold = river(CASES["a business was sold: investing brought cash in"]);
    expect(sold.nodes.find((n) => n.id === "rest")).toMatchObject({ column: 1, label: NAMES.restIn });
    expect(amount(sold, "rest")).toBe(4_700);
    expect(amount(sold, "equipment")).toBe(1_200);
    expect(amount(sold, "other")).toBe(75.5);
    const whole = river(year({ revenue: 100, operating: 10, investing: 5 }));
    expect(whole.nodes.find((n) => n.id === "investing")).toMatchObject({ column: 1, label: `Investment, ${NAMES.back}` });
  });

  it("keeps what no line names as a flow of its own, and draws no river when the stored rows are not one set", () => {
    const lines = year({ revenue: 1000, operating: 300, investing: -100, dividends: -50, other: -40 });
    expect(amount(river(lines), "other")).toBe(40);
    // without the stored remainder it is worked out, the same amount
    expect(amount(river({ ...lines, everythingElse: undefined }), "other")).toBe(40);
    const wrong = reportedRiver({ ...lines, everythingElse: line("Everything else", -41) });
    expect(wrong).toEqual({ is: "none", reason: "No river for this year: the stored lines do not add up to the change in cash (they differ by 1)." });
    expect(reportedRiver({ ...lines, operating: line("Operating cash flow", null), revenue: line("Revenue", null) })).toEqual({ is: "none", reason: `No river for this year: revenue: ${NOT_REPORTED}; operating cash flow: ${NOT_REPORTED}.` });
    expect(reportedRiver({ ...lines, change: { label: "Change in cash", value: null, reason: "the report has no cash flow statement" } })).toEqual({ is: "none", reason: "No river for this year: the change in cash: the report has no cash flow statement." });
    expect(reportedRiver({ ...lines, change: undefined })).toMatchObject({ is: "none" });
    expect(reportedRiver({ ...lines, revenue: line("Revenue", 0) })).toMatchObject({ is: "none" });
  });

  it("notices a river that does not add up", () => {
    const r = river(CASES["an ordinary year, cash fell"]);
    const broken = { ...r, links: r.links.map((l) => (l.to === "dividends" ? { ...l, amount: l.amount + BigInt(1) } : l)) };
    expect(unbalanced(broken).join(" ")).toContain("Dividends: comes in");
    expect(unbalanced(broken).join(" ")).toContain(`${NAMES.pool}: goes out`);
    expect(unbalanced({ ...r, nodes: r.nodes.filter((n) => n.id !== "costs") })).toEqual(["revenue to costs: no such point"]);
  });
});

describe("every stored year of every sample company", () => {
  const tables = withRiver(withCompared(companiesTables()));
  const of = <T,>(name: string, company: string) => tables[name].filter((row) => row.company_id === company) as T[];
  const companies = tables.company_list as unknown as Stored["company"][];
  const pages = companies.map((company) => {
    const rests = new Map<number, number[]>();
    for (const link of of<{ measure_id: number; figure_id: number }>("measure_figures", company.id)) rests.set(link.measure_id, [...(rests.get(link.measure_id) ?? []), link.figure_id]);
    const stored = { company, rests, reading: null, documents: of("documents", company.id), figures: of("figures_current", company.id), checks: of("checks_current", company.id), measures: of("measures_current", company.id), definitions: tables.measure_definitions, lines: tables.lines, industry: of("industries_current", company.id)[0] } as unknown as Stored;
    return { ticker: company.ticker, page: buildPage(stored) };
  });

  it("is a river that adds up, or says in one line why there is none", () => {
    let rivers = 0;
    for (const { ticker, page } of pages) {
      const capex = page.more.statements.flatMap(({ rows }) => rows).find((row) => row.id === "capital_expenditure");
      const rows = [page.charts.revenue, ...page.cash, capex];
      const years = reportedYears(page.years, rows, (amounts) => oneUnit(amounts) ?? shortMoney);
      expect(years.length, ticker ?? "").toBe(page.years.length);
      page.years.forEach((period, i) => {
        const value = (id: string) => rows.find((row) => row?.id === id)?.cells[i].value ?? null;
        const made = reportedRiver({
          revenue: line("Revenue", value("revenue_shown")), operating: line("Operating cash flow", value("cash_from_business")), investing: line("Investment", value("cash_to_investment")), ...(capex ? { equipment: line("Capital expenditure", value("capital_expenditure")) } : {}),
          raised: line("Debt raised", value("cash_from_debt")), repaid: line("Debt repaid", value("cash_to_debt")), shortTerm: line("Short-term borrowing", value("cash_short_term_debt")), dividends: line("Dividends", value("cash_to_dividends")), buybacks: line("Buybacks", value("cash_to_buybacks")),
          everythingElse: line("Everything else", value("cash_everything_else")), change: line("Change in cash", value("cash_change")),
        });
        if (made.is === "none") {
          expect(years[i].picture, `${ticker} ${period.head}`).toBeNull();
          expect(years[i].reason, `${ticker} ${period.head}`).toMatch(/^No river for this year: .+\.$/);
          return;
        }
        rivers += 1;
        holds(made.river);
        // the stored signed lines and the river say the same: what came in less what went out is the change in cash
        const [into, out] = [sumOf(made.river, (id) => id === "pool", "to"), sumOf(made.river, (id) => id === "pool", "from")];
        expect(into).toBe(out);
        expect(years[i].picture!.flows.length).toBe(made.river.links.length);
      });
    }
    expect(rivers).toBeGreaterThan(0);
    expect(pages.map(({ ticker }) => ticker)).toEqual(expect.arrayContaining(["ZZTOOL", "ZZFORG", "ZZMILL", "ZZLOSS", "ZZBURN"]));
  });

  it("ZZBURN, whose business used cash in its newest year: the stored rows give the negative form, with an Other that is not nought", () => {
    const { page } = pages.find(({ ticker }) => ticker === "ZZBURN")!;
    expect(page.currency).toBe("USD");
    const years = reportedYears(page.years, [page.charts.revenue, ...page.cash, page.more.statements.flatMap(({ rows }) => rows).find((row) => row.id === "capital_expenditure")], () => (amount) => String(amount / 1e6));
    const newest = years.at(-1)!.picture!;
    expect(Object.fromEntries(newest.points.map((p) => [p.label, p.text]))).toEqual({
      Revenue: "5400", [NAMES.shortfall]: "310", [NAMES.costs]: "5710", "Debt raised": "1500", [NAMES.otherIn]: "12", [NAMES.pool]: "1512",
      "Capital expenditure": "300", [NAMES.restOut]: "120", "Debt repaid": "200", [NAMES.toCash]: "582", [NAMES.used]: "310",
    });
    // the dividend the company does not name in that year carries the stored reason
    expect(newest.behind.find((said) => said.startsWith("Dividends"))).toBe(`Dividends: ${page.cash.find((row) => row.id === "cash_to_dividends")!.cells.at(-1)!.reason}, so not drawn. Any amount of it is inside \u201cOther\u201d.`);
    expect(newest.notes).toContain(INSIDE_OTHER);
  });
});

describe("the picture", () => {
  const write = (text: string) => shortMoney(Number(text));
  it.each(Object.entries(CASES))("widths follow the amounts to a pixel: %s", (_, lines) => {
    const r = river(lines);
    const picture = drawRiver(r, write);
    expect(picture.perUnit).toBeGreaterThan(0);
    for (const node of r.nodes) {
      const drawn = picture.nodes.find((n) => n.id === node.id)!;
      const exact = Number(decimal(node.amount, r.places)) * picture.perUnit;
      expect(drawn.hairline).toBe(exact < HAIRLINE);
      expect(drawn.h).toBeCloseTo(drawn.hairline ? HAIRLINE : exact, 6);
      expect(drawn.text).toBe(write(decimal(node.amount, r.places)));
      expect(drawn.y).toBeGreaterThanOrEqual(0);
      expect(drawn.y + drawn.h).toBeLessThanOrEqual(picture.height);
    }
    for (const link of r.links) {
      const drawn = picture.links.find((l) => l.id === `${link.from}-${link.to}`)!;
      const exact = Number(decimal(link.amount, r.places)) * picture.perUnit;
      expect(drawn.width).toBeCloseTo(drawn.hairline ? HAIRLINE : exact, 6);
      // it leaves the right edge of its point and arrives at the left edge of the next
      const [, x1, x2] = /^M([\d.]+),[\d.]+ C.* ([\d.]+),[\d.]+$/.exec(drawn.d)!.map(Number);
      expect(x1).toBeCloseTo(picture.nodes.find((n) => n.label === drawn.from)!.x + BAR, 2);
      expect(x2).toBeCloseTo(picture.nodes.find((n) => n.label === drawn.to)!.x, 2);
    }
    // every flow leaves and arrives inside its point: none runs past the point's end, a row of hairlines neither
    for (const link of picture.links) {
      const [from, to] = [picture.nodes.find((n) => n.label === link.from)!, picture.nodes.find((n) => n.label === link.to)!];
      for (const [point, y] of [[from, link.y1], [to, link.y2]] as const) {
        expect(y - link.width / 2, `${link.id} at ${point.label}: above`).toBeGreaterThanOrEqual(point.y - 1e-9);
        expect(y + link.width / 2, `${link.id} at ${point.label}: below`).toBeLessThanOrEqual(point.y + point.h + 1e-9);
      }
    }
    // no point stands on another of its column
    for (const a of picture.nodes) for (const b of picture.nodes) if (a !== b && a.x === b.x && a.y <= b.y) expect(a.y + a.h, `${a.label} over ${b.label}`).toBeLessThanOrEqual(b.y + 1e-9);
    // the upright form and the table hold the same figures
    expect(picture.upright.map((row) => `${row.label} ${row.text}`).sort()).toEqual(picture.nodes.map((n) => `${n.label} ${n.text}`).sort());
    expect(Math.max(...picture.upright.map((row) => row.share))).toBe(1);
    expect(picture.flows).toEqual(picture.links.map((l) => ({ from: l.from, to: l.to, text: l.text })));
  });

  it("keeps a very small flow visible and says so", () => {
    const picture = drawRiver(river(CASES["a very small flow beside a very large one"]), write);
    expect(picture.nodes.find((n) => n.id === "dividends")).toMatchObject({ hairline: true, h: HAIRLINE });
    expect(picture.notes.join(" ")).toContain("hairline");
    // which lines are missing is said with the table: the main view of the page names no missing line
    const ordinary = drawRiver(river(CASES["an ordinary year, cash fell"]), write);
    expect(ordinary.behind).toEqual(["Short-term borrowing: not reported by the company, so not drawn. Any amount of it is inside \u201cOther\u201d.", COSTS_SAID, REST_SAID]);
    // beside the picture too: a missing line's amount is inside "Other"
    expect(ordinary.notes).toEqual([INSIDE_OTHER]);
    const used = drawRiver(river(CASES["a year with a loss and operating cash flow below nought"]), write);
    expect(used.behind).toEqual(["Short-term borrowing: not reported by the company, so not drawn. Any amount of it is inside \u201cOther\u201d.", "Dividends: not reported by the company, so not drawn. Any amount of it is inside \u201cOther\u201d.", "Nought in this year, so not drawn: Buybacks.", COSTS_SAID]);
    expect(used.notes).toEqual([INSIDE_OTHER, "A line that is nought in this year is not drawn; the table names it.", "A very small flow is drawn as a hairline, thicker than its amount, so that it can be seen."]);
    // the table's second half: every point with its total, so that the table is the whole picture
    expect(ordinary.points).toEqual(ordinary.nodes.map((n) => ({ label: n.label, text: n.text })));
    expect(ordinary.points.map((p) => p.label)).toEqual(expect.arrayContaining(["Revenue", "Operating cash flow", NAMES.pool, NAMES.costs, NAMES.restOut]));
    expect([NAMES.costs, NAMES.restOut]).toEqual(["Costs and timing", "Other investment, net"]);
  });

  it("shows the year, the switch, Play and the table with the picture's figures; a year without a river says why", () => {
    const rows = (lines: Reported[]) => (["revenue", "operating", "investing", "raised", "repaid", "shortTerm", "dividends", "buybacks", "everythingElse", "change"] as const).map((id, i) => ({
      id: ["revenue_shown", "cash_from_business", "cash_to_investment", "cash_from_debt", "cash_to_debt", "cash_short_term_debt", "cash_to_dividends", "cash_to_buybacks", "cash_everything_else", "cash_change"][i], label: lines[0][id]!.label, cells: lines.map((one) => ({ value: one[id]!.value as number | null })),
    }));
    const periods = [{ key: "2024", head: "2024", name: "Fiscal year 2024" }, { key: "2025", head: "2025", name: "Fiscal year 2025" }, { key: "2026", head: "2026", name: "Fiscal year 2026" }];
    const years = reportedYears(periods, rows([CASES["new debt above what was repaid, cash grew"], { ...CASES["an ordinary year, cash fell"], change: line("Change in cash", null) }, CASES["a year with a loss and operating cash flow below nought"]]), () => shortMoney);
    expect(years.map((y) => y.picture !== null)).toEqual([true, false, true]);
    const html = renderToStaticMarkup(<CashRiver years={years} what="Year" unit="Amounts in dollars." />);
    const doc = new DOMParser().parseFromString(html, "text/html");
    expect(doc.querySelector('[data-testid="cash-river"]')!.getAttribute("data-year")).toBe("2026");
    expect([...doc.querySelectorAll("[data-river-year]")].map((b) => [b.textContent, b.getAttribute("aria-pressed")])).toEqual([["2024", "false"], ["2025", "false"], ["2026", "true"]]);
    expect(doc.querySelector('[data-testid="river-play"]')!.textContent).toBe("Play");
    expect(doc.querySelector('[data-testid="river-table"]')!.hasAttribute("hidden")).toBe(true);
    const picture = years[2].picture!;
    expect([...doc.querySelectorAll('[data-testid="river-table"] table[aria-label="Cash river, every flow of the year"] tbody tr')].map((tr) => [...tr.children].map((td) => td.textContent))).toEqual(picture.flows.map((f) => [f.from, f.to, f.text]));
    expect([...doc.querySelectorAll('[data-testid="river-wide"] [data-node]')].map((g) => [...g.querySelectorAll("text")].map((t) => t.textContent))).toEqual(picture.nodes.map((n) => [n.label, n.text]));
    expect([...doc.querySelectorAll('[data-testid="river-upright"] li')].length).toBe(picture.nodes.length);
    expect(doc.querySelector('[data-testid="river-caption"]')!.textContent).toContain("Fiscal year 2026");
    expect([...doc.querySelectorAll('[data-testid="river-table"] table[aria-label="Cash river, every point of the year"] tbody tr')].map((tr) => [...tr.children].map((td) => td.textContent))).toEqual(picture.points.map((p) => [p.label, p.text]));
    expect(doc.querySelector(".sr-only")!.textContent).toContain(COSTS_SAID);
    expect([...doc.querySelectorAll('[data-testid="river-table"] [data-testid="river-behind"]')].map((p) => p.textContent)).toEqual(picture.behind);
    expect(picture.behind.length).toBe(4);
    const none = new DOMParser().parseFromString(renderToStaticMarkup(<CashRiver years={years.slice(1, 2)} what="Year" unit="" />), "text/html");
    expect(none.querySelector('[data-testid="river-none"]')!.textContent).toBe(`No river for this year: the change in cash: ${NOT_REPORTED}.`);
    expect(none.querySelector("svg")).toBeNull();
    expect(none.querySelector('[data-testid="river-play"]')).toBeNull();
  });

  it("has no colour of its own, and the drawing does no arithmetic on an amount", () => {
    const code = readFileSync(path.resolve(__dirname, "../app/companies/CashRiver.tsx"), "utf8");
    expect(code.match(/#[0-9a-fA-F]{3,8}\b|rgb\(|hsl\(/g)).toBeNull();
    expect([...new Set(code.match(/var\(--[a-z0-9-]+\)/g))].sort()).toEqual(["var(--ink)", "var(--ink-2)", "var(--line-a)", "var(--line-b)", "var(--line-c)", "var(--panel)"]);
    expect(code).not.toMatch(/\.amount|BigInt|parseFloat|Number\(|toFixed|Math\.round/);
  });
});

describe("a forecast year of the lab", () => {
  const lines = (revenue: string, profit: string, tax: string, reinvestment: string, free: string) => ({ revenue: line("Revenue", revenue), profit: line("Operating profit", profit), tax: line("Tax", tax), reinvestment: line("Reinvestment", reinvestment), free: line("Free cash flow", free) });
  const made = (...v: [string, string, string, string, string]) => { const m = forecastRiver(lines(...v)); if (m.is === "none") throw new Error(m.reason); return m.river; };
  it("adds up at every point with a profit, a loss, no tax, capital released and a free cash flow below nought", () => {
    const plain = made("687117", "306758", "61686", "77183", "167889");
    holds(plain);
    expect(plain.nodes.map((n) => [n.id, n.column])).toEqual([["revenue", 0], ["profit", 1], ["costs", 1], ["free", 2], ["owners", 3], ["reinvestment", 2], ["tax", 2]]);
    expect(amount(plain, "costs")).toBe(687117 - 306758);
    const noTax = made("1000.5", "100.25", "0", "40.25", "60");
    holds(noTax);
    expect(noTax.nought).toEqual(["Tax"]);
    const below = made("1000", "100", "21", "200", "-121");
    holds(below);
    expect(below.nodes.find((n) => n.id === "free")).toMatchObject({ column: 1, label: "Free cash flow, below nought" });
    expect(amount(below, "pool")).toBe(221);
    const loss = made("1000", "-50", "0", "30", "-80");
    holds(loss);
    expect(amount(loss, "costs")).toBe(1050);
    expect(amount(loss, "loss")).toBe(50);
    expect(amount(loss, "free")).toBe(80);
    const released = made("1000", "100", "21", "-10", "89");
    holds(released);
    expect(released.nodes.find((n) => n.id === "reinvestment")).toMatchObject({ column: 1, label: "Reinvestment, below nought" });
    for (const r of [plain, noTax, below, loss, released]) drawRiver(r, (t) => t);
  });
  it("draws nothing when the engine's figures do not add up by themselves", () => {
    expect(forecastRiver(lines("1000", "100", "21", "30", "50"))).toEqual({ is: "none", reason: "No picture for this year: operating profit less tax less reinvestment is not the engine's free cash flow (they differ by 1)." });
    expect(forecastRiver({ ...lines("1000", "100", "21", "30", "49"), tax: line("Tax", null) })).toMatchObject({ is: "none" });
  });
});

describe("every forecast year of the engine's own sample (tests/fixtures/valuation-lab-sample.json)", () => {
  type Sample = { whole: { lab: { views: { cases: Record<string, { forecast: { years: EngineYear[] } }> } } } };
  const sample = JSON.parse(readFileSync(path.resolve(__dirname, "fixtures/valuation-lab-sample.json"), "utf8")) as Sample;
  const cases = Object.entries(sample.whole.lab.views.cases);
  const LAB_NAMES = { revenue: "Revenue", profit: "Operating profit", tax: "Tax", reinvestment: "Reinvestment", free: "Free cash flow" };
  const ask = (year: EngineYear) => forecastRiver({ revenue: line("Revenue", year.revenue.exact), profit: line("Operating profit", year.operating_profit.exact), tax: line("Tax", year.tax.exact), reinvestment: line("Reinvestment", year.reinvestment.exact), free: line("Free cash flow", year.free_cash_flow.exact) });

  it("adds up at every point in each of the three cases, and every text is the engine's own", () => {
    expect(cases.map(([name, one]) => [name, one.forecast.years.length])).toEqual([["bear", 10], ["base", 10], ["bull", 10]]);
    for (const [name, one] of cases) {
      const years = forecastYears(one.forecast.years, LAB_NAMES);
      one.forecast.years.forEach((year, i) => {
        const made = ask(year);
        if (made.is === "none") throw new Error(`${name} ${year.year}: ${made.reason}`);
        holds(made.river);
        // the flows are the engine's own amounts to the last digit; its operating profit stands within its own last digits of their sum
        const exact = toUnits([year.revenue.exact, year.operating_profit.exact, year.tax.exact, year.reinvestment.exact, year.free_cash_flow.exact])!;
        const [revenue, profit, tax, reinvestment, free] = exact.units;
        const of = (id: string) => made.river.nodes.find((n) => n.id === id)!.amount;
        expect(exact.places).toBe(made.river.places);
        expect([of("revenue"), of("tax"), of("reinvestment"), of("free"), of("owners")]).toEqual([revenue, tax, reinvestment, free, free]);
        const apart = of("profit") > profit ? of("profit") - profit : profit - of("profit");
        expect(apart * BigInt(10) ** BigInt(ENGINE_DIGITS) <= revenue, `${name} ${year.year}: ${apart}`).toBe(true);
        const picture = years[i].picture!;
        const text = (id: string) => picture.nodes.find((n) => n.id === id)!.text;
        expect([text("revenue"), text("profit"), text("tax"), text("reinvestment"), text("free"), text("owners")]).toEqual([year.revenue.text, year.operating_profit.text, year.tax.text, year.reinvestment.text, year.free_cash_flow.text, year.free_cash_flow.text]);
        // operating costs are the engine's own line, and nothing says that an amount is missing
        expect(year.operating_costs!.text).toMatch(/^[\d,]+(\.\d+)?$/);
        expect(text("costs")).toBe(year.operating_costs!.text);
        expect(JSON.stringify(picture)).not.toMatch(/no figure|not given/i);
        expect(picture.flows.map((f) => `${f.from} > ${f.to}: ${f.text}`).sort()).toEqual([`Revenue > Operating profit: ${year.operating_profit.text}`, `Revenue > Operating costs: ${year.operating_costs!.text}`, `Operating profit > Free cash flow: ${year.free_cash_flow.text}`, `Operating profit > Reinvestment: ${year.reinvestment.text}`, `Operating profit > Tax: ${year.tax.text}`, `Free cash flow > Lenders and shareholders: ${year.free_cash_flow.text}`].sort());
        expect(years[i]).toMatchObject({ key: `y${year.year}`, head: String(year.year), name: `Forecast year ${year.year}`, reason: null });
      });
    }
  });

  it("draws no year whose operating costs are not its revenue less its operating profit, so that no width carries another amount's text", () => {
    const made = (costs: { exact: string; text: string } | null | undefined): EngineYear => ({ year: 1, revenue: { exact: "1000", text: "1,000" }, operating_profit: { exact: "200", text: "200" }, operating_costs: costs, tax: { exact: "50", text: "50" }, reinvestment: { exact: "60", text: "60" }, free_cash_flow: { exact: "90", text: "90" } });
    expect(forecastYears([made({ exact: "999", text: "999" })], LAB_NAMES)[0]).toEqual({ key: "y1", head: "1", name: "Forecast year 1", picture: null, reason: "No picture for this year: revenue less operating profit is not the engine's operating costs (they differ by 199)." });
    expect(forecastYears([made({ exact: "abc", text: "abc" })], LAB_NAMES)[0]).toMatchObject({ picture: null, reason: "No picture for this year: an amount of the engine is not a plain number." });
    // within the engine's last digits the year is drawn, with the engine's text
    const near = forecastYears([made({ exact: `800.${"0".repeat(ENGINE_DIGITS)}1`, text: "800" })], LAB_NAMES)[0].picture!;
    expect(near.nodes.find((n) => n.id === "costs")!.text).toBe("800");
    expect(forecastYears([made({ exact: `800.${"0".repeat(ENGINE_DIGITS - 5)}1`, text: "800" })], LAB_NAMES)[0].picture).toBeNull();
    // an answer from before the engine wrote the line is drawn as before
    for (const none of [null, undefined]) expect(forecastYears([made(none)], LAB_NAMES)[0].picture!.nodes.find((n) => n.id === "costs")!.text).toBe(NOT_GIVEN);
    // a loss: costs above revenue
    const loss: EngineYear = { year: 3, revenue: { exact: "1000", text: "1,000" }, operating_profit: { exact: "-50", text: "\u221250" }, tax: { exact: "0", text: "0" }, reinvestment: { exact: "30", text: "30" }, free_cash_flow: { exact: "-80", text: "\u221280" }, operating_costs: { exact: "950", text: "950" } };
    expect(forecastYears([loss], LAB_NAMES)[0]).toMatchObject({ picture: null, reason: expect.stringContaining("(they differ by 100)") });
    expect(forecastYears([{ ...loss, operating_costs: { exact: "1050", text: "1,050" } }], LAB_NAMES)[0].picture).not.toBeNull();
  });

  it("draws no year whose figures are apart by more than the engine's last digits, and a year below nought with the engine's own texts", () => {
    const year = structuredClone(cases[1][1].forecast.years[4]);
    const moved = { ...year, tax: { exact: decimal(toUnits([year.tax.exact, "0.000001"])!.units.reduce((a, b) => a + b), toUnits([year.tax.exact, "0.000001"])!.places), text: year.tax.text } };
    expect(forecastYears([moved], LAB_NAMES)[0]).toMatchObject({ picture: null, reason: expect.stringMatching(/^No picture for this year: operating profit less tax less reinvestment is not the engine's free cash flow/) });
    const below: EngineYear = { year: 3, revenue: { exact: "1000", text: "1,000" }, operating_profit: { exact: "-50", text: "\u221250" }, tax: { exact: "0", text: "0" }, reinvestment: { exact: "30", text: "30" }, free_cash_flow: { exact: "-80", text: "\u221280" }, operating_costs: { exact: "1050", text: "1,050" } };
    const picture = forecastYears([below], LAB_NAMES)[0].picture!;
    // a flow the other way shows its sign once: the engine's line name with ", below nought", and the amount without the sign
    const nodes = [["Revenue", "1,000"], ["Operating loss", "50"], ["Operating costs", "1,050"], ["Free cash flow, below nought", "80"], ["Cash handed out", POOL_TEXT], ["Reinvestment", "30"], ["Operating profit, below nought", "50"]];
    const pairs = (some: { label: string; text: string }[]) => some.map((n) => `${n.label}: ${n.text}`).sort();
    expect(pairs(picture.nodes)).toEqual(nodes.map(([label, text]) => `${label}: ${text}`).sort());
    expect(pairs(picture.upright)).toEqual(pairs(picture.nodes));
    expect(pairs(picture.points)).toEqual(pairs(picture.nodes));
    expect(picture.flows.map((f) => `${f.from} > ${f.to}: ${f.text}`).sort()).toEqual(["Revenue > Operating costs: 1,000", "Operating loss > Operating costs: 50", "Free cash flow, below nought > Cash handed out: 80", "Cash handed out > Reinvestment: 30", "Cash handed out > Operating profit, below nought: 50"].sort());
    expect(picture.notes[0]).toBe(POOL_SAID);
    expect(JSON.stringify(picture)).not.toContain("\u2212");
    // an answer from before the engine wrote operating costs: the page still draws, writes no amount of its own and says why
    const older = forecastYears([{ ...cases[1][1].forecast.years[0], operating_costs: undefined }], LAB_NAMES)[0].picture!;
    expect(older.nodes.find((n) => n.id === "costs")!.text).toBe(NOT_GIVEN);
    expect(older.notes).toContain(OLDER);
    expect(picture.behind).toEqual(["Nought in this year, so not drawn: Tax."]);
  });
});

describe("a forecast whose free cash flow is below nought (tests/fixtures/valuation-lab-negative-sample.json)", () => {
  type Sample = { whole: { lab: { views: { cases: Record<string, { forecast: { years: EngineYear[] } }> } } } };
  const sample = JSON.parse(readFileSync(path.resolve(__dirname, "fixtures/valuation-lab-negative-sample.json"), "utf8")) as Sample;
  const names = { revenue: "Revenue", profit: "Operating profit", tax: "Tax", reinvestment: "Reinvestment", free: "Free cash flow" };

  it("draws the money that comes in from outside under the engine's own line name, each amount the engine's text without its sign", () => {
    const engine = sample.whole.lab.views.cases.base.forecast.years;
    const years = forecastYears(engine, names);
    let below = 0;
    engine.forEach((year, i) => {
      const picture = years[i].picture!;
      expect(picture, `year ${year.year}: ${years[i].reason}`).not.toBeNull();
      if (!year.free_cash_flow.exact.startsWith("-")) return;
      below += 1;
      expect(year.free_cash_flow.text.startsWith("\u2212")).toBe(true);
      const points = [["Revenue", year.revenue.text], ["Operating profit", year.operating_profit.text], ["Operating costs", year.operating_costs!.text], ["Cash handed out", POOL_TEXT], ["Free cash flow, below nought", year.free_cash_flow.text.slice(1)], ["Reinvestment", year.reinvestment.text], ["Tax", year.tax.text]].map(([label, text]) => `${label}: ${text}`).sort();
      for (const some of [picture.nodes, picture.upright, picture.points]) expect(some.map((n) => `${n.label}: ${n.text}`).sort()).toEqual(points);
      expect(picture.flows.map((f) => `${f.from} > ${f.to}: ${f.text}`).sort()).toEqual([`Revenue > Operating profit: ${year.operating_profit.text}`, `Revenue > Operating costs: ${year.operating_costs!.text}`, `Operating profit > Cash handed out: ${year.operating_profit.text}`, `Free cash flow, below nought > Cash handed out: ${year.free_cash_flow.text.slice(1)}`, `Cash handed out > Reinvestment: ${year.reinvestment.text}`, `Cash handed out > Tax: ${year.tax.text}`].sort());
      expect(picture.notes[0]).toBe(POOL_SAID);
      expect(JSON.stringify(picture)).not.toMatch(/\u2212|no figure|not given/);
      // every flow lies inside its two points
      for (const link of picture.links) {
        const [from, to] = [picture.nodes.find((n) => n.label === link.from)!, picture.nodes.find((n) => n.label === link.to)!];
        for (const [y, point] of [[link.y1, from], [link.y2, to]] as const) {
          expect(y - link.width / 2, `${link.id} at ${point.label}: above`).toBeGreaterThanOrEqual(point.y - 1e-6);
          expect(y + link.width / 2, `${link.id} at ${point.label}: below`).toBeLessThanOrEqual(point.y + point.h + 1e-6);
        }
      }
    });
    expect(below).toBeGreaterThanOrEqual(5);
  });
});
