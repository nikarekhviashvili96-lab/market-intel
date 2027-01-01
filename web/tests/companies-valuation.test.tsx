// PLAN-0018 T4, T5 (SPEC-0027 AC-2702 to AC-2704, AC-2712, AC-2714, AC-2716, AC-2717, AC-2720): the valuation block on INVENTED companies
// whose answers the real engine made (tests/valuation_page_sample.py). What needs a browser is in e2e/companies-valuation.spec.ts.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ValuationBlock from "@/app/companies/Valuation";
import { SAMPLE, sampleAnswer } from "@/e2e/valuation-sample";
import { askValuation, CASES, DRIVERS, readValuation, SHARED, type Field, type Mine, type Num } from "@/lib/companies/valuation";
import { asShown, readAddress, RULES, readMine, typed, writeAddress } from "@/lib/companies/valuation-address";
import { onSlider, places } from "@/lib/companies/valuation-picture";
import { caseToOpen, FIELD_NAMES, GROUPS, lastYear, noValue, OTHER_METHODS, reasonOf, SAY, SLIDER_NAMES, warningLines } from "@/lib/companies/valuation-words";

const WEB = path.resolve(__dirname, "..");
const ALL_FIELDS: Field[] = [...DRIVERS, ...SHARED];
const read = (ticker: string, mine: Mine = {}) => readValuation(sampleAnswer(ticker, mine));

describe("the strict reading of an answer", () => {
  it("reads every answer of the sample", () => {
    for (const [ticker, { answers }] of Object.entries(SAMPLE)) for (const { mine } of answers) expect(() => read(ticker, mine), `${ticker} ${JSON.stringify(mine)}`).not.toThrow();
  });

  /** A loose view of an answer, for spoiling it. */
  type Loose = { [key: string]: Loose } & { kind?: unknown };
  const base = (a: Loose) => a.answer.cases.base;
  const put = (at: Loose, key: string, value: unknown) => ((at as Record<string, unknown>)[key] = value);
  it.each<[string, (a: Loose) => unknown]>([
    ["a number as a number", (a) => put(base(a), "per_share_price_day", 191.5)],
    ["a number without its text", (a) => put(base(a), "per_share_price_day", { exact: "191.5" })],
    ["a text that is no number", (a) => put(a.answer, "price", { exact: "1", text: "about 1" })],
    ["a minus in the text alone", (a) => put(a.answer, "price", { exact: "1", text: "\u22121.00" })],
    ["NaN", (a) => put(a.answer, "price", { exact: "NaN", text: "NaN" })],
    ["a case that is missing", (a) => delete a.answer.cases.bull],
    ["a case more", (a) => put(a.answer.cases, "best", {})],
    ["two cases that changed places", (a) => put(a.answer, "cases", { ...a.answer.cases, bear: a.answer.cases.bull, bull: a.answer.cases.bear })],
    ["a field that is not there", (a) => delete base(a).difference],
    ["no input for a slider", (a) => delete base(a).inputs.margin],
    ["a difference without a price", (a) => put(a.answer, "price", null)],
    ["an unknown origin", (a) => put(base(a).inputs.margin, "origin", "guess")],
    ["no cases and no reason", (a) => put(a.answer, "cases", {})],
    ["warnings that are not a list", (a) => put(a.answer, "warnings", "none")],
    ["no kind", (a) => delete a.kind],
    ["a text of another number", (a) => put(a.answer, "price", { exact: "195.20", text: "195.21" })],
    ["a text that is a tenth of its number", (a) => put(a.answer, "price", { exact: "195.20", text: "19.52" })],
    ["a text rounded the wrong way", (a) => put(a.answer, "price", { exact: "195.2051", text: "195.20" })],
    ["a text without the minus of its number", (a) => put(a.answer, "price", { exact: "-195.20", text: "195.20" })],
    ["no place for the line under the values", (a) => delete a.answer.keeps_return],
    ["a line under the values without its sentence", (a) => put(a.answer.keeps_return, "sentence", null)],
    ["no place for the distance", (a) => delete a.answer.gap],
    ["one case alone without inputs", (a) => put(base(a), "inputs", null)],
  ])("refuses %s", (_, spoil) => {
    const answer = sampleAnswer("ZZFORG");
    spoil(answer as Loose);
    expect(() => readValuation(answer)).toThrow();
  });
  it.each([[null], [[]], ["text"], [4], [{}]])("refuses %j", (raw) => expect(() => readValuation(raw)).toThrow());
});

describe("a text and its exact number are one number (C9)", () => {
  const price = (exact: string, text: string) => {
    const answer = sampleAnswer("ZZFORG") as { answer: { price: unknown } };
    answer.answer.price = { exact, text };
    return readValuation(answer).price;
  };
  it.each([["195.205", "195.21"], ["195.195", "195.20"], ["-0.004", "0.00"], ["-14.25", "\u221214.3"], ["1234567.4", "1,234,567"], ["1E+2", "100"], ["1.5E-3", "0.00"], ["0E-10", "0.0"], ["0.87", "0.8700"], ["8.25", "+8.3"]])("%s is shown as %s", (exact, text) => {
    expect(price(exact, text)).toEqual({ exact, text });
  });
});

describe("a company with nothing to start from (C1)", () => {
  it.each(["NOCAPITAL", "NOREVENUE", "NOYEARS"])("%s: read as an answer without cases, with what is missing", (ticker) => {
    const v = read(ticker);
    expect(v.cases).toBeNull();
    expect(v.noFigures).toBe(true);
    expect(v.missing.length).toBeGreaterThan(0);
  });
  it("without a refusal, or with a value that has no inputs, it is no answer", () => {
    const spoil = (change: (answer: { refusals: object[]; cases: Record<string, Record<string, unknown>> }) => void) => {
      const all = sampleAnswer("NOCAPITAL") as { answer: Parameters<typeof change>[0] };
      change(all.answer);
      return () => readValuation(all);
    };
    expect(spoil(() => {})).not.toThrow();
    expect(spoil((a) => (a.refusals = []))).toThrow();
    expect(spoil((a) => (a.cases.bull.per_share_balance_day = { exact: "1", text: "1.00" }))).toThrow();
    expect(spoil((a) => (a.cases.bull.name = "bear"))).toThrow();
  });
});

describe("the one function that asks", () => {
  afterEach(() => vi.unstubAllGlobals());
  it.each<[string, () => Promise<Response>, string]>([
    ["the network is off", async () => { throw new TypeError("offline"); }, "the site did not answer"],
    ["a page comes instead", async () => new Response("<html>", { status: 200 }), "the site did not answer"],
    ["the site says why", async () => Response.json({ error: "the calculation did not answer" }, { status: 502 }), "the calculation did not answer"],
    ["a wrong shape", async () => Response.json({ answer: { price: 12 } }), "the answer was not in the expected form"],
  ])("%s: words, never a number", async (_, answer, why) => {
    vi.stubGlobal("fetch", vi.fn(answer));
    expect(await askValuation("company", {}, new AbortController().signal)).toEqual({ ok: false, why });
  });
});

describe("the address", () => {
  it("gives back what was written into it, and leaves what is not its own", () => {
    const mine: Mine = { shared: { wacc_direct: "9" }, bear: { margin: "-2.5" }, bull: { growth: "12" } };
    const search = writeAddress("?open=peers&growth_base=3", mine, "bull");
    expect(new URLSearchParams(search).get("open")).toBe("peers");
    expect(readAddress(search)).toEqual({ mine, which: "bull", wrong: [], older: {} });
    expect(writeAddress(search, {}, "base")).toBe("?open=peers");
  });
  it("knows a growth from before the path by the version of the rules, and only until he changes a growth (SPEC-0027 §4m)", () => {
    expect(readAddress("?growth_base=12&margin_bull=20").older).toEqual({ base: "12" });
    expect(readAddress("?growth_base=12&growth_bull=20&rules=4").older).toEqual({ base: "12", bull: "20" });
    for (const old of ["04", "0"]) expect(readAddress(`?growth_base=12&rules=${old}`).older).toEqual({ base: "12" });
    for (const fresh of ["?growth_base=12&rules=5", "?growth_base=12&rules=17", "?growth_base=12&rules=05", "?margin_bull=20", "?wacc_direct=9&rules=3", ""]) expect(readAddress(fresh).older).toEqual({});
    expect(readAddress("?growth_base=12&rules=new")).toMatchObject({ older: { base: "12" }, wrong: ["rules=new is not a number"] });
    const older = { base: "12" };
    expect(writeAddress("", { base: { growth: "12" }, shared: { debt: "4" } }, "base", older)).toBe("?debt=4&growth_base=12"); // still the older growth
    expect(writeAddress("", { base: { growth: "13" } }, "base", older)).toBe("?growth_base=13&rules=5");
    expect(writeAddress("", { base: { growth: "12" }, bear: { growth: "1" } }, "base", older)).toBe("?growth_bear=1&growth_base=12&rules=5");
    expect(writeAddress("?rules=5&open=peers", {}, "base")).toBe("?open=peers");
  });
  it("the version it writes is that of the rules' settings file", () => {
    expect(RULES).toBe(`${(JSON.parse(readFileSync(path.resolve(__dirname, "../../ingest/valuation_inputs/settings.json"), "utf8")) as { version: number }).version}`);
  });
  it("says in words what it does not use, and uses the rest", () => {
    const { mine, which, wrong } = readAddress("?growth_base=lots&margin_bull=20&case=best&risk_free_bull=3&growth_base_year_3=0&margin_bull=21&method=dividend&growth_bear=1e9");
    expect(mine).toEqual({ bull: { margin: "20" } });
    expect(which).toBe("base");
    expect(wrong).toEqual(["growth_base=lots is not a number", "case=best is none of the three cases", "risk_free_bull cannot be set on this page yet", "growth_base_year_3 cannot be set on this page yet", "margin_bull stands there twice", "growth_bear=1e9 is not a number"]);
  });
  it("a long address gets at most five sentences, each short", () => {
    const many = readAddress(`?${Array.from({ length: 9 }, (_, i) => `growth_base_year_${i + 1}=1`).join("&")}&margin_bull=${"x".repeat(500)}`).wrong;
    expect(many).toHaveLength(10);
    const said = SAY.address(many);
    expect(said).toMatch(/^Not used from the address: growth_base_year_1 cannot .*growth_base_year_5 cannot be set on this page yet; and 5 more\.$/);
    expect(said).not.toContain("year_6");
    expect(SAY.address(many.slice(0, 5))).not.toContain("more");
    // a year has at most two digits, so no name of the list can be longer than the longest input's
    expect(readAddress(`?growth_base_year_${"1".repeat(400)}=2&growth_base_year_123=2`).wrong).toEqual([]);
    expect(Math.max(...many.map((one) => one.length))).toBeLessThan(80);
  });
  it("a number as it is typed", () => {
    expect(["7.5", " 7,5 % ", "\u22123", "+4", "12.0%"].map((text) => typed("growth", text))).toEqual(["7.5", "7.5", "-3", "4", "12.0"]);
    for (const text of ["", "abc", "1e5", "1,234,567", "--2", "7.", "Infinity", "0x10"]) expect(typed("growth", text), text).toBeNull();
    // an amount in millions: thousands with commas, up to nine digits
    expect(["19,520", "1,234,567.5", "94565", "\u22125", "7,5"].map((text) => typed("debt", text))).toEqual(["19520", "1234567.5", "94565", "-5", "7.5"]);
    for (const text of ["1,2345", "12,3456,789", "1234567890"]) expect(typed("debt", text), text).toBeNull();
  });
  it("the values of a request are checked one by one", () => {
    expect(readMine({ base: { growth: "12" }, shared: { wacc_direct: "9" } })).toEqual({ base: { growth: "12" }, shared: { wacc_direct: "9" } });
    for (const raw of [null, [], { base: { growth: 12 } }, { base: { wacc_direct: "9" } }, { shared: { growth: "9" } }, { best: {} }, { base: { cash: "1" } }, { shared: { cash: "1234567890" } }, { shared: { timing: "noon" } }, { shared: { cost_of_debt_from: "both", debt_spread: "1", cost_of_debt: "6" } }, { base: { growth: "1; drop" } }]) expect(readMine(raw), JSON.stringify(raw)).toBeNull();
  });
});

describe("the words", () => {
  it("a warning that the rules and the engine both give is one line, a failed check stands first, and one of single cases names them", () => {
    const mill = warningLines(read("ZZMILL"));
    expect(mill[0]).toContain("A check of the stored figures failed");
    expect(mill.filter((one) => /^Pension and other retirement deficits are not taken off/.test(one))).toHaveLength(1);
    const loss = warningLines(read("ZZLOSS"));
    expect(loss.filter((one) => one.includes("below zero"))).toEqual(["The operating margin of year 0 is \u221214.2%: below zero."]);
    expect(loss.filter((one) => /^Base: The terminal value is [\d.]+% of the value of the operating assets\.$/.test(one))).toHaveLength(1);
    for (const ticker of Object.keys(SAMPLE)) expect(new Set(warningLines(read(ticker))).size).toBe(warningLines(read(ticker)).length);
  });

  it("the sentence on an unusual last year, in its forms (AC-2720)", () => {
    const [grew, both] = [read("GREW"), read("ZZMILL")];
    const { growth, base } = grew.asIf;
    expect(lastYear(grew)).toBe(`Last year's revenue growth of 51.1% is far above the 10.2% the rule takes from this company's own years, so the rule brings it back; if 51.1% held for five more years, every other assumption unchanged, the value would be ${growth!.value!.text} dollars a share instead of ${base!.text} \u2014 an \u201cas if\u201d figure, not a forecast.`);
    expect(lastYear(read("FELL"))).toMatch(/^Last year's operating margin of 3\.1% is far below the 12\.0% .* if 3\.1% held in every year from now on, .* not a forecast\.$/);
    expect(lastYear(both)).toMatch(/^Last year's revenue growth of .* and operating margin of .* are both far from .* if both held, the value would be .* not a forecast\.$/);
    for (const one of [both.asIf.both, both.asIf.growth!.value, both.asIf.margin!.value, both.asIf.base]) expect(lastYear(both)).toContain(one!.text);
    expect(lastYear(read("LEAPT"))).toBe("Last year's revenue growth of 180.6% is far above the 10.2% the rule takes from this company's own years, so the rule brings it back; 180.6% is too far from any history to carry forward. This is not a forecast.");
    expect(lastYear(read("ZZFORG"))).toBeNull();
    expect(lastYear({ asIf: { ...grew.asIf, cut: true } })).toContain("(the rule's upper limit)");
    // the limit cut this company's Bear alone: the Base the sentence names is its own history's, so no limit is named beside it
    expect(lastYear(read("ZZLOSS"))).toMatch(/is far below the 3\.4% the rule takes from this company's own years, so/);
    const oneTooFar = { ...both.asIf, both: null, growth: { ...both.asIf.growth!, tooFar: true, value: null } };
    expect(lastYear({ asIf: oneTooFar })).toMatch(/; growth of [\d.]+% is too far from any history to carry forward\. This is not a forecast\.$/);
  });

  it("the press to a missing slider opens a case that lacks the value, never the open case that has its own (D-783)", () => {
    // Bear and Bull lack a margin, Base has its value: with Base open the press leads to Bear's slider, not to Base's. Since every input has
    // a suggestion (the owner's order of 2027-01-01) no sample is in this state, so the cases are named here
    expect(caseToOpen("margin", ["bear", "bull"], "base")).toBe("bear");
    // a case he opened himself that lacks the value stays open
    expect(caseToOpen("margin", ["bear", "bull"], "bull")).toBe("bull");
    // the second press, after Bear was filled: Bull alone is left, and Bear, now open, has its value
    expect(caseToOpen("margin", ["bull"], "bear")).toBe("bull");
    expect(noValue(read("ZZLOSS"))).toEqual([]);
    // the sliders all cases share are the same slider in every case: the open case stays
    const [none] = noValue(read("UNPRICED"));
    expect(none.slider).toBe("wacc_direct");
    expect(caseToOpen("wacc_direct", none.cases, "bull")).toBe("bull");
    expect(caseToOpen("growth_forever", ["bear"], "base")).toBe("base");
    // every case lacks the value: the open one is one of them
    expect(caseToOpen("sales_to_capital", ["bear", "base", "bull"], "base")).toBe("base");
  });

  it("no price yet: one plain sentence with the time of the next update, not the part of the calculation that lacks it (D-783)", () => {
    const comes = (mine: Mine = {}) => readValuation({ ...sampleAnswer("UNPRICED", mine), price_comes: true }); // as the route says it for a ticker with dollar closes
    const said = noValue(comes());
    // a company without a ticker, or with closes in another currency: no update brings a price, so the old reason stands
    expect(read("UNPRICED").priceComes).toBe(false);
    expect(noValue(read("UNPRICED"))[0].why).toBe("No value for Bear, Base and Bull: the weight of debt is missing.");
    expect(said).toHaveLength(1); // once, for all three cases
    expect(said[0].why).toBe("The price is not here yet; it comes with the next update, at 02:30 Tbilisi time after a US trading day. Until then there is no value for Bear, Base and Bull.");
    expect(said[0].why).not.toMatch(/weight of debt|No value for/);
    // what gives a value without a price is still offered, and still gives one
    expect([said[0].slider, said[0].todo]).toEqual(["wacc_direct", "Set \u201cCost of capital\u201d below to see a value."]);
    expect(read("UNPRICED", { shared: { wacc_direct: "9" } }).cases!.base.value).not.toBeNull();
    expect(noValue(comes({ shared: { wacc_direct: "9" } }))).toEqual([]);
    // a company without a confirmed industry, and one in losses, lack no value: the market's beta and the industry's margin stand in
    expect(noValue(read("NOGROUP"))).toEqual([]);
    expect(noValue(read("ZZLOSS"))).toEqual([]);
  });

  it("a value that is missing says which input and what to do", () => {
    const [none] = noValue(read("UNPRICED"));
    expect(none.why).toBe("No value for Bear, Base and Bull: the weight of debt is missing.");
    expect(none.todo).toBe("Set \u201cCost of capital\u201d below to see a value.");
    // the slider that gives the value is named, so that the lab can lead to it by one press
    expect(none.slider).toBe("wacc_direct");
    expect(read("UNPRICED", { shared: { wacc_direct: "9" } }).cases!.base.value).not.toBeNull(); // and that is true
  });

  const BANNED = /\b(cheap|expensive|under-?valued|over-?valued|buy|sell|hold|upside|target|fair value|worth)\b/i;
  it("no word of advice in anything the block writes itself (AC-2717)", () => {
    const one = { exact: "1", text: "1" };
    const own = [
      ...Object.values(SAY).filter((said) => typeof said === "string"),
      SAY.close(one, "a day"), SAY.failed("why"), SAY.refused("Growth", "1", "%"), SAY.notBack("Growth"), SAY.address(["one"]), SAY.behind("base"), SAY.more(2), ...Object.values(SAY.gap),
      ...OTHER_METHODS.flatMap(({ name, why }) => [name, why]), ...GROUPS.map(({ title }) => title), ...Object.values(FIELD_NAMES).map(({ name }) => name), SAY.bridgeDebt("900"),
      ...ALL_FIELDS.map((field) => reasonOf(field, "bear", { ...read("ZZFORG"), reasons: [] }).why), ...Object.values(SLIDER_NAMES).flatMap((said) => Object.values(said)),
      ...Object.keys(SAMPLE).flatMap((ticker) => [lastYear(read(ticker)) ?? "", ...noValue(read(ticker)).flatMap(({ why, todo }) => [why, todo])]),
    ];
    expect(own.length).toBeGreaterThan(60);
    expect(own.filter((text) => BANNED.test(text))).toEqual([]);
    expect(BANNED.test("It is cheap.")).toBe(true);
  });
  it("of the sentences that come with an answer, three of the rules' own hold a banned word, and they are known", () => {
    const said = Object.entries(SAMPLE).flatMap(([ticker, { answers }]) => answers.flatMap(({ mine }) => { const v = read(ticker, mine); return [v.kind.sentence, v.order ?? "", v.keeps?.sentence ?? "", v.keeps?.reason ?? "", v.asIf.sales ?? "", v.implied?.sentence ?? "", ...(v.table?.rows.flat().map((cell) => cell.reason ?? "") ?? []), ...(v.gap ? [v.gap.head, v.gap.how, v.gap.together ?? "", v.gap.overlap, ...v.gap.lines.flatMap(({ name, what }) => [name, what])] : []), v.cost.line ?? "", ...v.missing, ...v.refusals.map((r) => r.sentence), ...v.warnings.map((w) => w.sentence), ...v.reasons.map((one) => one.why)]; }));
    // "The margin target is not from this company's own history": SPEC-0027 §4j fixes this sentence word for word; "shares worth {E} at the close" and
    // "own margins give no target" are §4m's own sentences on the weights and on the margin.
    expect([...new Set(said.filter((text) => BANNED.test(text)))].map((text) => text.split(":")[0].replace(/ [\d,]+ .*/, "")).filter((text, i, all) => all.indexOf(text) === i).sort()).toEqual(["Debt of", "The margin target is not from this company's own history", expect.stringMatching(/^This company's own margins give no target; this is the operating margin of /)]);
  });
});

describe("the page's own code calculates and formats no number (AC-2702)", () => {
  const files = [...readdirSync(path.join(WEB, "app/companies")).filter((f) => /^Valuation.*\.tsx$/.test(f)).map((f) => `app/companies/${f}`), ...["valuation", "valuation-words", "valuation-address", "valuation-picture"].map((f) => `lib/companies/${f}.ts`)];
  it("no formatter is imported or used", () => {
    expect(files).toHaveLength(11);
    for (const file of files) {
      const code = readFileSync(path.join(WEB, file), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
      expect(code, file).not.toMatch(/lib\/format|companies\/words|\.\/words"|NumberFormat|toLocaleString|toPrecision|Math\.round|formatValue/);
      // the places of the picture's marks are the one exception, and none of them is ever shown
      if (!file.endsWith("valuation-picture.ts")) expect(code, file).not.toMatch(/toFixed|parseFloat|parseInt|\bNumber\(/);
    }
  });
  it("the places of the picture: in order, inside, and a value beyond a slider's end at its end", () => {
    const { values, price } = places([{ exact: "10", text: "10" }, null, { exact: "30", text: "30" }], { exact: "20", text: "20" });
    expect([...values, price]).toEqual([6, null, 94, 50]);
    expect(places([{ exact: "5", text: "5" }, null, null], null)).toEqual({ values: [50, null, null], price: null });
    expect([onSlider({ exact: "-40", text: "" }, { min: -20, max: 60 }), onSlider({ exact: "20", text: "" }, { min: -20, max: 60 })]).toEqual([0, 50]);
  });
});

describe("the block", () => {
  let asked: Mine[];
  let ticker: string;
  let gate: Promise<void> | null;
  let down: boolean;
  beforeEach(() => {
    [asked, ticker, gate, down] = [[], "ZZFORG", null, false];
    vi.stubGlobal("fetch", vi.fn(async (_: string, init: RequestInit) => {
      const { mine } = JSON.parse(init.body as string) as { mine: Mine };
      asked.push(mine);
      if (gate) await gate;
      if (init.signal?.aborted) throw new DOMException("stopped", "AbortError");
      return down ? Response.json({ error: "the calculation did not answer" }, { status: 502 }) : Response.json(sampleAnswer(ticker, mine));
    }));
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });
  const settle = (ms = 5) => act(() => new Promise<void>((done) => setTimeout(done, ms)));
  const open = async (of = "ZZFORG", search = "") => {
    ticker = of;
    window.history.replaceState(null, "", `/companies/${of}${search}`);
    const page = render(<ValuationBlock company="00000000-0000-4000-8000-000000000001" />);
    await settle();
    return page;
  };
  const block = () => screen.getByTestId("valuation");
  const shownValues = () => [...block().querySelectorAll("[data-value]")].map((el) => el.textContent);
  const slider = (id: keyof typeof SLIDER_NAMES) => within(block().querySelector<HTMLElement>(`[data-slider=${id}]`)!);
  const field = (id: keyof typeof SLIDER_NAMES) => slider(id).getByRole<HTMLInputElement>("textbox");
  const type = async (id: keyof typeof SLIDER_NAMES, text: string) => {
    fireEvent.change(field(id), { target: { value: text } });
    fireEvent.submit(field(id).closest("form")!);
    await settle();
  };

  it("shows the method, the three values, the differences and the close, each figure the engine's text (AC-2702)", async () => {
    await open();
    const v = read("ZZFORG");
    expect(screen.getByTestId("valuation-method").textContent).toBe(`Recommended: DCF on free cash flow to the firm. ${v.kind.sentence}`);
    expect(shownValues()).toEqual(CASES.map((name) => `$${v.cases![name].value!.text}`));
    expect([...block().querySelectorAll("[data-difference]")].map((el) => el.textContent)).toEqual(CASES.map((name) => `${v.cases![name].difference!.text}%`));
    expect(screen.getByTestId("valuation-close").textContent).toContain(`the stored close, $${v.price!.text}, Feb 27, 2026`);
    expect(asked).toEqual([{}]);
    // no number stands in the block that the answer or a slider's own words do not hold
    const known = `${JSON.stringify(sampleAnswer("ZZFORG"))} ${JSON.stringify(SLIDER_NAMES)}`;
    for (const number of block().textContent!.match(/\d[\d,]*(\.\d+)?/g)!) expect(known, number).toContain(number.replace(/,$/, ""));
  });

  it("three warnings and \"N more\" (AC-2716)", async () => {
    await open("ZZMILL");
    const all = warningLines(read("ZZMILL"));
    expect(all.length).toBeGreaterThan(5);
    const lines = () => screen.getAllByTestId("valuation-warning").map((el) => el.textContent);
    expect(lines()).toEqual(all.slice(0, 3));
    fireEvent.click(screen.getByRole("button", { name: `${all.length - 3} more` }));
    expect(lines()).toEqual(all);
    expect(screen.getByTestId("valuation-last-year").textContent).toBe(lastYear(read("ZZMILL")));
  });

  it("the sentence on an unusual last year stands apart from the values, under its own heading", async () => {
    await open("GREW");
    const said = screen.getByTestId("valuation-last-year");
    expect(within(said.parentElement!).getByRole("heading").textContent).toBe("Last year is far from the rule");
    expect(said.parentElement!.className).toContain("bg-soft");
  });

  it("a note of the rules on an input stands under its row too, and an amount that is not stored is no nought", async () => {
    ticker = "ZZMILL";
    const answer = sampleAnswer("ZZMILL") as { answer: { notes: object[] } };
    const note = "This company is two businesses; the beta of Invented Trade (General) is 0.95, for comparison."; // invented
    answer.answer.notes.push({ id: "beta_unlevered", text: note });
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(answer)));
    await open("ZZMILL");
    fireEvent.click(screen.getByRole("button", { name: SAY.assumptions }));
    const row = (id: string) => screen.getByTestId("valuation-behind").querySelector(`[data-input=${id}]`)!;
    // the rules' own note on this company's two playbooks, and the invented one after it
    expect([...row("beta_unlevered").querySelectorAll("[data-note]")].map((el) => el.textContent)).toEqual([expect.stringMatching(/^The company has two playbooks/), note]);
    expect(row("pension_deficit").querySelector("[data-note]")!.textContent).toMatch(/^Pension and other retirement deficits are not taken off/);
    expect(row("equity_premium").querySelector("[data-note]")).toBeNull();
    expect(warningLines(readValuation(answer))).toContain(note);
    expect(row("pension_deficit").textContent).toContain("Not counted: the line could not be read.");
    expect(row("preferred_shares").querySelector("input")!.value).toBe("0");
  });

  // --------------------------------------------------------------------------------- beside the three values (the owner, 2026-12-30)
  const gapRows = () => [...screen.getByTestId("valuation-gap").querySelectorAll("[data-gap]")].map((el) => [...el.querySelectorAll("[data-part]")].map((part) => part.textContent));
  it("one line under the three values: Base if new capital kept earning what it earns in year 10", async () => {
    await open("ZZFORG");
    expect(screen.getByTestId("valuation-keeps").textContent).toBe("If new capital after year 10 kept earning the 29.3% that year 10 earns on the capital at its start instead of starting at 28.41% and falling to its cost, Base would be $199.62 (+$21.17).");
    expect(screen.queryByTestId("valuation-gap")).toBeNull();
  });
  it("the line says whose the return is; without a figure its reason stands there, and without a Base nothing", async () => {
    await open("FARBELOW", "?return_new_capital=12");
    expect(screen.getByTestId("valuation-keeps").textContent).toBe("If new capital after year 10 kept earning the 29.3% that year 10 earns on the capital at its start instead of the 12.00% you set, Base would be $198.36 (+$20.63).");
    cleanup();
    await open("UNPRICED");
    expect(screen.queryByTestId("valuation-keeps")).toBeNull();
    const all = sampleAnswer("ZZFORG") as { answer: { keeps_return: object } };
    Object.assign(all.answer.keeps_return, { value: null, sentence: null, reason: "Capital earns 2.0% in year 10 of Base: so this figure is not made." });
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(all)));
    cleanup();
    await open("ZZFORG");
    expect(screen.getByTestId("valuation-keeps").textContent).toBe("Capital earns 2.0% in year 10 of Base: so this figure is not made.");
  });
  it("Base far below the price: up to three assumptions, all of them together, and what alone would give the price, all from one request", async () => {
    await open("FARBELOW");
    const gap = screen.getByTestId("valuation-gap");
    expect(within(gap).getByRole("heading").textContent).toBe("Why Base stands 56.7% below the price");
    expect(gapRows()).toEqual([
      // since rule A of SPEC-0027 §4d Base's return on new capital is only a start, and its row says so
      ["The cost of capitalone point lower, set directly", "Base uses 8.30%", "changed to 7.30%", "Value of a share $209.55+$32.01"],
      ["The return on new capital after year 10what capital earns in year 10 of Base, held for ever; Base's 28.41% is only where its return starts, before it falls to its cost", "Base uses 28.41%", "changed to 29.3%", "Value of a share $198.36+$20.82"],
      ["The operating margin reachedthe last fiscal year's own margin, in every year from now on", "Base uses 16.9%", "changed to 17.8%", "Value of a share $186.72+$9.18"],
    ]);
    expect(within(gap).getAllByRole("columnheader").map((el) => el.textContent)).toEqual(["Assumption", "Base uses", "Changed to", "Value of a share"]);
    expect(gap.textContent).toContain("All of these together: $257.98 a share.");
    expect(gap.textContent).toContain("they do not add up.");
    expect(screen.getByTestId("valuation-reach").textContent).toBe("An operating margin reached of about 39.7% alone would give the price of $410.00; Base uses 16.9%.");
    expect(asked).toEqual([{}]);
  });
  it("Base far above the price: one assumption is one row, without a line of all together", async () => {
    await open("FARABOVE");
    expect(screen.getByTestId("valuation-gap").textContent).toContain("Why Base stands 86.9% above the price");
    expect(gapRows()).toEqual([["The cost of capitalone point higher, set directly", "Base uses 8.21%", "changed to 9.21%", "Value of a share $155.41\u2212$24.74"]]);
    expect(screen.getByTestId("valuation-gap").textContent).not.toMatch(/together|overlap/);
  });
  it("a change that passes the price says so at its row, and years he typed are named in one line", async () => {
    const all = sampleAnswer("FARBELOW") as { answer: { gap: { lines: object[]; typed: string | null } } };
    Object.assign(all.answer.gap.lines[1], { past: true });
    all.answer.gap.typed = "Years you typed are left as they are.";
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(all)));
    await open("FARBELOW");
    expect(gapRows().map((parts) => parts[3])).toEqual(["Value of a share $209.55+$32.01", "Value of a share $198.36+$20.82, past the price", "Value of a share $186.72+$9.18"]);
    expect(screen.getByTestId("valuation-gap").textContent).toContain("Years you typed are left as they are.");
  });
  it("no assumption brings Base nearer: the engine's words, and no table", async () => {
    const all = sampleAnswer("FARABOVE") as { answer: { gap: object } };
    Object.assign(all.answer.gap, { lines: [], how: "None of the assumptions measured, changed alone, brings the value nearer the price." });
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(all)));
    await open("FARABOVE");
    expect(screen.getByTestId("valuation-gap").textContent).toContain("None of the assumptions measured");
    expect(screen.getByTestId("valuation-gap").querySelector("table")).toBeNull();
  });
  it("an assumption set: all of it is of the new values, from one more request", async () => {
    await open("FARBELOW");
    await press();
    await put("return_new_capital", "12");
    const now = read("FARBELOW", { shared: { return_new_capital: "12" } });
    expect(screen.getByTestId("valuation-gap").textContent).toContain(now.gap!.head);
    expect(now.gap!.head).toBe("Why Base stands 56.7% below the price");
    expect(gapRows()[0][0]).toContain("The cost of capital");
    expect(screen.getByTestId("valuation-reach").textContent).toBe(now.gap!.reach);
    expect(screen.getByTestId("valuation-implied").textContent).toContain(now.implied!.sentence);
    expect(asked).toEqual([{}, { shared: { return_new_capital: "12" } }]);
  });
  it("while a change is calculated the line and the list are marked as old, and when it fails they go", async () => {
    await open("FARBELOW");
    let free = () => {};
    gate = new Promise((done) => (free = done));
    await press();
    await put("return_new_capital", "12");
    for (const id of ["valuation-keeps", "valuation-gap"]) expect(screen.getByTestId(id).dataset.old, id).toBe("true");
    down = true;
    free();
    await settle();
    for (const id of ["valuation-keeps", "valuation-gap"]) expect(screen.queryByTestId(id), id).toBeNull();
  });
  // --------------------------------------------------------------------- what the price implies, and the sensitivity table (T7)
  type Whole = { answer: { implied: Record<string, unknown>; sensitivity: { rows: Record<string, unknown>[][]; growth_rates: object[] } } };
  const answerOf = (of: string) => sampleAnswer(of) as Whole;
  const give = (all: object) => vi.stubGlobal("fetch", vi.fn(async () => Response.json(all)));
  it("the sentence on what the price implies stands under the three values, in the engine's words (AC-2711)", async () => {
    await open("ZZFORG");
    expect(screen.getByTestId("valuation-implied").textContent).toBe("What the price implies: At 195.20 dollars the price needs revenue to grow 5.4% a year for ten years, to 1.7 times today's, the other assumptions unchanged; Base gives 4.2% a year, 1.5 times.");
    cleanup();
    const all = answerOf("ZZFORG");
    const none = "No growth within the limits explains this price.";
    Object.assign(all.answer.implied, { outcome: "none", solutions: [], sentence: none, value_at_low: { exact: "41.3", text: "41.30" }, value_at_high: null });
    give(all);
    await open("ZZFORG");
    expect(screen.getByTestId("valuation-implied").textContent).toBe(`What the price implies: ${none} At \u22122.3% a year on average the value of a share is $41.30. At 25.0% a year on average there is no value.`);
    cleanup();
    give(sampleAnswer("UNPRICED"));
    await open("UNPRICED"); // the line on the close says that there is no price
    expect(screen.queryByTestId("valuation-implied")).toBeNull();
  });
  it("the table opens with \"Assumptions\": five by five, Base first in the middle row, and the cell nearest the price in a frame (AC-2713)", async () => {
    await open("ZZFORG", "?case=bull");
    expect(screen.queryByTestId("valuation-sensitivity")).toBeNull();
    await press();
    const table = screen.getByTestId("valuation-sensitivity");
    const { table: said, cases } = read("ZZFORG");
    const rows = [...table.querySelectorAll("tbody tr")].map((row) => [row.querySelector("th")!.textContent, ...[...row.querySelectorAll("td")].map((cell) => cell.textContent!.replace(", nearest the price", ""))]);
    expect(rows).toEqual(said!.rows.map((row, at) => [`${said!.costs[at].text}%`, ...row.map((cell) => cell.value!.text)]));
    expect(rows[2][1]).toBe(cases!.base.value!.text); // Base's, whichever case the sliders show
    expect(within(table).getByRole("heading").textContent).toContain("in Base");
    expect(table.querySelectorAll("[data-nearest]")).toHaveLength(1);
    expect(table.textContent).toContain("In a frame: the value nearest the price of $195.20.");
    expect(table.textContent).not.toContain("A dash");
  });
  it("a cell without a value is a dash, and its reason stands under the table once", async () => {
    const all = answerOf("ZZFORG");
    for (const at of [0, 1]) Object.assign(all.answer.sensitivity.rows[0][at], { value: null, reason: "The calculation has no result for these inputs.", nearest_the_price: false });
    give(all);
    await open("ZZFORG");
    await press();
    const table = screen.getByTestId("valuation-sensitivity");
    expect(within(table).getAllByLabelText("No value").map((el) => el.textContent)).toEqual(["\u2013", "\u2013"]);
    expect(table.textContent!.split("The calculation has no result for these inputs.")).toHaveLength(2);
  });
  it("a table or a sentence of another shape is an error in words, never a number", () => {
    const breaks: [string, (all: Whole["answer"]) => unknown][] = [
      ["a row short", (a) => a.sensitivity.rows.pop()],
      ["a cell short", (a) => a.sensitivity.rows[1].pop()],
      ["a rate short", (a) => a.sensitivity.growth_rates.pop()],
      ["no value and no reason", (a) => Object.assign(a.sensitivity.rows[0][0], { value: null })],
      ["two nearest", (a) => a.sensitivity.rows[0].forEach((cell) => Object.assign(cell, { nearest_the_price: true }))],
      ["the search was left out", (a) => Object.assign(a.implied, { outcome: "not asked", sentence: null })],
    ];
    for (const [name, change] of breaks) {
      const all = answerOf("ZZFORG");
      change(all.answer);
      expect(() => readValuation(all), name).toThrow();
    }
  });
  it("a last year's sales to capital far from the median stands in the box of the last year, alone or after the other sentence", async () => {
    const said = "Last year's sales to capital of 1.44 is the lowest of this company's five years, 34.0% below their median of 2.18, which the rule takes; if 1.44 stood in every forecast year, Base would be $165.13 instead of $172.70 \u2014 an \u201cas if\u201d figure, not a forecast.";
    await open("SLOWER");
    expect(screen.getAllByTestId("valuation-last-year").map((el) => el.textContent)).toEqual([said]);
    cleanup();
    const all = sampleAnswer("GREW") as { answer: { as_if: { sales_to_capital: object | null } } };
    all.answer.as_if.sales_to_capital = (sampleAnswer("SLOWER") as typeof all).answer.as_if.sales_to_capital;
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(all)));
    await open("GREW");
    expect(screen.getAllByTestId("valuation-last-year").map((el) => el.textContent)).toEqual([lastYear(read("GREW")), said]);
  });
  it("losses: Bear and Bull have their values too, around the industry's margin, and nothing is said to be missing", async () => {
    await open("ZZLOSS");
    expect(screen.queryByTestId("valuation-no-value")).toBeNull();
    expect(shownValues()).toHaveLength(3);
  });

  it("a company like Boeing: all three have a value, and setting Bear's margin changes Bear's", async () => {
    await open("ZZLOSS");
    expect(shownValues()[1]).toBe(`$${read("ZZLOSS").cases!.base.value!.text}`);
    expect(within(block()).queryAllByText("No value")).toHaveLength(0);
    fireEvent.click(screen.getByRole("radio", { name: "Bear" }));
    await type("margin", "5");
    expect(asked.at(-1)).toEqual({ bear: { margin: "5" } });
    expect(shownValues()[0]).toMatch(/^\u2212\$/); // the sign stands before the dollar
    expect(block().textContent).toContain(SAY.belowZero);
    expect(new URLSearchParams(window.location.search)).toEqual(new URLSearchParams("case=bear&margin_bear=5&rules=5"));
  });

  it("a financial company gets one line and nothing to move", async () => {
    await open("BANK");
    expect(block().textContent).toBe(read("BANK").kind.sentence);
    expect(block().querySelectorAll("input, button")).toHaveLength(0);
  });

  it("without a price that the next update can bring: one plain sentence with its time, not the weight of debt it leaves missing (the owner, 2027-01-01, D-783)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ...sampleAnswer("UNPRICED"), price_comes: true })));
    await open("UNPRICED");
    const said = screen.getByTestId("valuation-no-value").textContent;
    expect(said).toContain("The price is not here yet; it comes with the next update, at 02:30 Tbilisi time after a US trading day.");
    expect(said).not.toContain("weight of debt");
    expect(said).toContain("Set \u201cCost of capital\u201d below to see a value.");
  });

  it("without a price: no weight of debt, so no value until the cost of capital is set; then those of the balance-sheet day, no difference", async () => {
    await open("UNPRICED");
    expect(shownValues()).toEqual([]);
    expect(screen.queryByTestId("valuation-close")).toBeNull();
    expect(screen.getByTestId("valuation-no-value").textContent).toContain("the weight of debt is missing"); // no update can bring this one a price: the answer does not say that one comes
    expect(screen.getByTestId("valuation-no-value").textContent).toContain("Set \u201cCost of capital\u201d below to see a value.");
    await type("wacc_direct", "9");
    expect(shownValues()).toHaveLength(3);
    expect(block().querySelectorAll("[data-difference]")).toHaveLength(0);
    expect(screen.getByTestId("valuation-close").textContent).toBe(SAY.noClose);
  });

  it("a change: one calculation, the old values marked meanwhile, then the new ones, the address, and back (AC-2703, AC-2712)", async () => {
    await open();
    const before = shownValues();
    let free = () => {};
    gate = new Promise((done) => (free = done));
    await type("growth", "12");
    expect(screen.getByTestId("valuation-values").dataset.old).toBe("true");
    expect(screen.getByTestId("valuation-status").textContent).toBe(`${SAY.asking} ${SAY.old}`);
    expect(shownValues()).toEqual(before);
    free();
    gate = null;
    await settle();
    expect(asked).toEqual([{}, { base: { growth: "12" } }]);
    expect(screen.getByTestId("valuation-values").dataset.old).toBe("false");
    expect(shownValues()[1]).toBe(`$${read("ZZFORG", { base: { growth: "12" } }).cases!.base.value!.text}`);
    expect(window.location.search).toBe("?growth_base=12&rules=5");
    expect(block().textContent).toContain(SAY.mine);
    // Base now stands above Bull: said, without the engine's pointer to a forecast that this page does not show before T6
    expect(read("ZZFORG", { base: { growth: "12" } }).order).toContain("the forecast under Assumptions");
    expect(screen.getByTestId("valuation-order").textContent).toBe(SAY.order);
    expect(block().textContent).not.toContain("forecast under Assumptions");
    fireEvent.click(screen.getByRole("button", { name: `${SAY.back}: Revenue growth at the start` }));
    await settle();
    expect(shownValues()).toEqual(before);
    expect(window.location.search).toBe("");
  });

  it("a slider that is dragged asks once, when it is let go", async () => {
    await open();
    const bar = slider("growth").getByRole("slider");
    for (const at of ["9", "10", "11.5", "12"]) fireEvent.input(bar, { target: { value: at } });
    await settle(300);
    expect(asked).toHaveLength(1);
    expect(field("growth").value).toBe("12");
    act(() => void bar.dispatchEvent(new Event("change", { bubbles: true })));
    await settle(300);
    expect(asked).toEqual([{}, { base: { growth: "12" } }]);
  });

  it("a growth from an older address is used as it stands, with one sentence, until he sets a growth himself (AC-2740)", async () => {
    const said = "Your growth of 12% was set when growth stayed level for five years; it is now the start of a path that fades, so this case gives another value than on the day you copied it.";
    await open("ZZFORG", "?growth_base=12");
    expect(screen.getAllByTestId("valuation-older").map((one) => one.textContent)).toEqual([said]);
    expect(window.location.search).toBe("?growth_base=12"); // the page's own writing does not make it a new one
    await type("growth", "8.3");
    expect(screen.queryByTestId("valuation-older")).toBeNull();
    expect(window.location.search).toBe("?growth_base=8.3&rules=5");
    for (const without of ["?growth_base=12&rules=5", "?wacc_direct=9"]) {
      cleanup();
      await open("ZZFORG", without);
      expect(screen.queryByTestId("valuation-older")).toBeNull();
    }
  });
  it("a newer change stops the older one, whose answer is never shown", async () => {
    await open();
    let free = () => {};
    gate = new Promise((done) => (free = done));
    await type("growth", "75");
    gate = null;
    await type("growth", "12");
    free();
    await settle();
    expect(shownValues()[1]).toBe(`$${read("ZZFORG", { base: { growth: "12" } }).cases!.base.value!.text}`);
    expect(block().dataset.phase).toBe("ready");
  });

  it("a calculation that fails leaves no number, says why, and can be tried again (AC-2712)", async () => {
    await open();
    down = true;
    await type("growth", "12");
    expect(shownValues()).toEqual([]);
    expect(screen.getByTestId("valuation-failed").textContent).toContain("Could not calculate: the calculation did not answer. No value is shown.");
    expect(block().textContent).not.toMatch(/\d/);
    down = false;
    fireEvent.click(screen.getByRole("button", { name: SAY.again }));
    await settle();
    expect(asked.at(-1)).toEqual({ base: { growth: "12" } });
    expect(shownValues()).toHaveLength(3);
  });

  it("a value the engine refuses: its words at the slider, the values before it stay, the address is not changed", async () => {
    await open();
    const before = shownValues();
    await type("wacc_direct", "2");
    const said = slider("wacc_direct").getByTestId("valuation-refused").textContent!;
    expect(said).toContain("Cost of capital of 2% is not used. Growth for ever of 3.00% is at or above the cost of capital of 2.00%");
    expect(said).toContain(SAY.kept);
    expect(shownValues()).toEqual(before);
    expect(window.location.search).toBe("");
    await type("growth", "abc");
    expect(asked).toHaveLength(2);
    expect(block().textContent).toContain(SAY.typeNumber);
  });

  it("an address gives the same values again; what is wrong in it is said (AC-2703, AC-2704)", async () => {
    await open("ZZFORG", "?growth_base=12&wacc_direct=9&case=bull&margin_bull=no&method=dividend");
    expect(asked).toEqual([{ base: { growth: "12" }, shared: { wacc_direct: "9" } }]);
    expect(screen.getByRole<HTMLInputElement>("radio", { name: "Bull" }).checked).toBe(true);
    expect(screen.getByTestId("valuation-address").textContent).toBe("Not used from the address: margin_bull=no is not a number.");
    expect(screen.getByTestId("valuation-method").textContent).toContain("Recommended: DCF on free cash flow to the firm.");
  });
  it("a value in the address that the engine refuses is said, and the suggestions are shown", async () => {
    await open("ZZFORG", "?wacc_direct=2");
    expect(asked).toEqual([{ shared: { wacc_direct: "2" } }, {}]);
    expect(screen.getByTestId("valuation-address").textContent).toMatch(/^Not used from the address: wacc_direct=2: Growth for ever of 3\.00% is at or above/);
    expect(shownValues()).toHaveLength(3);
    expect(window.location.search).toBe(""); // the address says what the page shows
  });
  it("an address of which one value is refused: the good one is used, the refused one named, and the address follows (C4)", async () => {
    await open("ZZFORG", "?growth_base=12&wacc_direct=2&margin_bull=no&open=peers");
    expect(asked).toEqual([{ base: { growth: "12" }, shared: { wacc_direct: "2" } }, {}, { base: { growth: "12" } }]);
    expect(shownValues()[1]).toBe(`$${read("ZZFORG", { base: { growth: "12" } }).cases!.base.value!.text}`);
    expect(field("growth").value).toBe("12");
    const said = screen.getByTestId("valuation-address").textContent!;
    expect(said).toMatch(/^Not used from the address: wacc_direct=2: Growth for ever of 3\.00% .*; margin_bull=no is not a number\.$/);
    expect(said).not.toContain("growth_base");
    expect(block().textContent!.match(/Not used from the address/g)).toHaveLength(1);
    expect(window.location.search).toBe("?open=peers&growth_base=12");
  });
  it("after a failure \"Try again\" keeps what was accepted, and a refused slider is not said to stand in the address (C4)", async () => {
    await open("ZZFORG", "?growth_base=12");
    down = true;
    await type("wacc_direct", "2");
    expect(screen.getByTestId("valuation-failed")).toBeTruthy();
    expect(window.location.search).toBe("?growth_base=12");
    down = false;
    fireEvent.click(screen.getByRole("button", { name: SAY.again }));
    await settle();
    expect(shownValues()[1]).toBe(`$${read("ZZFORG", { base: { growth: "12" } }).cases!.base.value!.text}`);
    expect(slider("wacc_direct").getByTestId("valuation-refused").textContent).toContain("Cost of capital of 2% is not used.");
    expect(screen.queryByTestId("valuation-address")).toBeNull();
    expect(window.location.search).toBe("?growth_base=12");
  });
  it("two different sliders in flight: both are used (C3)", async () => {
    await open();
    let free = () => {};
    gate = new Promise((done) => (free = done));
    await type("growth", "12");
    await type("wacc_direct", "9");
    gate = null;
    free();
    await settle();
    const both = { base: { growth: "12" }, shared: { wacc_direct: "9" } };
    expect(asked.at(-1)).toEqual(both);
    expect(shownValues()[1]).toBe(`$${read("ZZFORG", both).cases!.base.value!.text}`);
    expect(window.location.search).toBe("?wacc_direct=9&growth_base=12&rules=5");
  });
  it.each<["growth" | "wacc_direct", string, "growth" | "wacc_direct", string]>([["growth", "12", "wacc_direct", "2"], ["wacc_direct", "2", "growth", "12"], ["wacc_direct", "9", "growth", "-100"]])("%s %s and %s %s in flight, one refused: the valid one is kept, the refused one named (C3)", async (one, first, two, second) => {
    await open();
    gate = new Promise(() => {}); // the first answer never comes
    await type(one, first);
    gate = null;
    await type(two, second);
    const [bad, good] = [first, second].includes("12") ? (["wacc_direct", "growth"] as const) : (["growth", "wacc_direct"] as const);
    expect(asked).toHaveLength(4); // the opening, the first alone, the pair, and one more question
    expect(slider(bad).getByTestId("valuation-refused").textContent).toMatch(/is not used\. .*Your other changes are used\.$/);
    expect(slider(good).queryByTestId("valuation-refused")).toBeNull();
    expect(slider(good).getByText(/changed by me/)).toBeTruthy();
    expect(window.location.search).toBe(good === "growth" ? "?growth_base=12&rules=5" : "?wacc_direct=9&rules=5");
    expect(shownValues()[1]).toBe(`$${read("ZZFORG", asked.at(-1)!).cases!.base.value!.text}`);
  });
  it("two in flight and both refused: both are named, the values are those from before (C3)", async () => {
    await open();
    const before = shownValues();
    gate = new Promise(() => {});
    await type("growth", "-100");
    gate = null;
    await type("wacc_direct", "2");
    expect(slider("growth").getByTestId("valuation-refused").textContent).toBe("Revenue growth at the start of \u2212100% is not used. Revenue cannot fall by 100% or more in a year. The values are those from before.");
    expect(slider("wacc_direct").getByTestId("valuation-refused").textContent).toContain("Cost of capital of 2% is not used. Growth for ever");
    expect(shownValues()).toEqual(before);
    expect(window.location.search).toBe("");
  });
  it("a refusal that names no slider: the newest change is tried without, and when that is refused too every dropped change is named (C3)", async () => {
    vi.stubGlobal("fetch", vi.fn(async (_: string, init: RequestInit) => {
      const { mine } = JSON.parse(init.body as string) as { mine: Mine };
      asked.push(mine);
      if (gate) await gate;
      const all = sampleAnswer("ZZFORG") as { answer: { refusals: object[] } };
      if (Object.keys(mine).length) all.answer.refusals.push({ id: "margin", case: "bull", sentence: "The calculation has no result for these inputs." });
      return Response.json(all);
    }));
    await open();
    gate = new Promise(() => {});
    await type("growth", "12");
    gate = null;
    await type("wacc_direct", "9");
    expect(asked.slice(1)).toEqual([{ base: { growth: "12" } }, { base: { growth: "12" }, shared: { wacc_direct: "9" } }, { base: { growth: "12" } }, { shared: { wacc_direct: "9" } }]);
    for (const id of ["growth", "wacc_direct"] as const) expect(slider(id).getByTestId("valuation-refused").textContent).toMatch(/is not used\. The calculation has no result for these inputs\. The values are those from before\.$/);
  });
  /** The engine's words for a set of changes, in place of the sample's. */
  const answering = (refusals: (mine: Mine) => object[]) =>
    vi.stubGlobal("fetch", vi.fn(async (_: string, init: RequestInit) => {
      const { mine } = JSON.parse(init.body as string) as { mine: Mine };
      asked.push(mine);
      if (gate) await gate;
      const all = sampleAnswer("ZZFORG") as { answer: { refusals: object[] } };
      all.answer.refusals.push(...refusals(mine));
      return Response.json(all);
    }));
  const two = async (first: [keyof typeof SLIDER_NAMES, string], second: [keyof typeof SLIDER_NAMES, string]) => {
    await open();
    gate = new Promise(() => {});
    await type(...first);
    gate = null;
    await type(...second);
  };
  it("a refusal of the number of shares is no change's: the newest is tried without, not the cost of capital (L1)", async () => {
    answering((mine) => (mine.base ? [{ id: "share_count", case: "all three", sentence: "The number of shares must be above zero." }] : []));
    await two(["wacc_direct", "9"], ["growth", "12"]);
    expect(asked.at(-1)).toEqual({ shared: { wacc_direct: "9" } });
    expect(slider("growth").getByTestId("valuation-refused").textContent).toContain("Your other changes are used.");
    expect(slider("wacc_direct").queryByTestId("valuation-refused")).toBeNull();
  });
  it("when the second question is refused too, each change carries the words of the answer that refused it (L3)", async () => {
    answering((mine) => (mine.shared ? [{ id: "wacc_direct", case: "all three", sentence: "First words." }] : mine.base ? [{ id: "growth", case: "base", sentence: "Second words." }] : []));
    await two(["growth", "12"], ["wacc_direct", "9"]);
    expect(slider("wacc_direct").getByTestId("valuation-refused").textContent).toBe("Cost of capital of 9% is not used. First words. The values are those from before.");
    expect(slider("growth").getByTestId("valuation-refused").textContent).toBe("Revenue growth at the start of 12% is not used. Second words. The values are those from before.");
  });
  it("when the second question is refused too, the other half is asked once before all is dropped (L3)", async () => {
    answering((mine) => (mine.base ? [{ id: "share_count", case: "all three", sentence: "The number of shares must be above zero." }] : []));
    await two(["growth", "12"], ["wacc_direct", "9"]);
    expect(asked.slice(-3)).toEqual([{ base: { growth: "12" }, shared: { wacc_direct: "9" } }, { base: { growth: "12" } }, { shared: { wacc_direct: "9" } }]);
    expect(slider("wacc_direct").queryByTestId("valuation-refused")).toBeNull();
    expect(slider("growth").getByTestId("valuation-refused").textContent).toBe("Revenue growth at the start of 12% is not used. The number of shares must be above zero. Your other changes are used.");
    expect(window.location.search).toBe("?wacc_direct=9&rules=5");
  });
  it("a number half typed when another change fails is not handed on (L2)", async () => {
    await open();
    let free = () => {};
    gate = new Promise((done) => (free = done));
    await type("wacc_direct", "9");
    fireEvent.change(field("growth"), { target: { value: "1" } });
    down = true;
    free();
    await settle(50);
    expect(asked).toEqual([{}, { shared: { wacc_direct: "9" } }]);
    expect(screen.getByTestId("valuation-failed")).toBeTruthy();
  });
  it("a refusal the company's own suggestions have is not the change's, whichever case it names (C10)", async () => {
    vi.stubGlobal("fetch", vi.fn(async (_: string, init: RequestInit) => {
      const { mine } = JSON.parse(init.body as string) as { mine: Mine };
      const all = sampleAnswer("ZZFORG", mine) as { answer: { refusals: object[] } };
      all.answer.refusals.push({ id: "result", case: Object.keys(mine).length ? "bull" : "all three", sentence: "The calculation has no result for these inputs." });
      return Response.json(all);
    }));
    await open();
    await type("growth", "12");
    expect(screen.queryByTestId("valuation-refused")).toBeNull();
    expect(window.location.search).toBe("?growth_base=12&rules=5");
  });

  it("the cost of capital stands for all three cases: Bear without a value shows its suggestion too (C5)", async () => {
    await open("ZZLOSS");
    fireEvent.click(screen.getByRole("radio", { name: "Bear" }));
    expect(field("wacc_direct").value).toBe("8.10");
    expect(slider("wacc_direct").getByText("Suggested 8.10%")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: SAY.assumptions }));
    expect(screen.getByTestId("valuation-behind").querySelector("[data-input=wacc_parts]")!.textContent).toContain("8.10%");
    await type("wacc_direct", "9");
    expect(asked.at(-1)).toEqual({ shared: { wacc_direct: "9" } });
    expect(screen.getByTestId("valuation-cost-line").textContent).toBe(read("ZZLOSS", { shared: { wacc_direct: "9" } }).cost.line);
  });
  it("the parts' own cost of capital as it is shown, typed or stopped at, sets nothing: it is Base, and what was set is taken away", async () => {
    await open();
    await type("wacc_direct", "8.27"); // the parts give 8.2662…%, shown as 8.27%
    expect(asked).toEqual([{}]); // nothing of his own: no second calculation
    await type("wacc_direct", "9");
    expect(asked.at(-1)).toEqual({ shared: { wacc_direct: "9" } });
    await type("wacc_direct", "8.270");
    expect(asked.at(-1)).toEqual({});
    expect(asShown("8.3", "8.27")).toBe(false);
    expect(asShown("8.30", "8.3")).toBe(true);
    expect(asShown("9", null)).toBe(false); // a part is missing: there is no cost of the parts
    expect(asShown(undefined, "8.27")).toBe(false);
  });
  // ------------------------------------------------- the same assumptions, the same value: a cost that is the parts' own (night of 2027-01-01)
  /** The sample holds no answer for a cost set directly at the parts' own cost as shown. A real answer of the engine with a cost set
   *  directly (ZZFORG at 9) stands in for it: its values are not Base's, and it names the cost of the parts of the other values asked for,
   *  as every such answer does. */
  const standIn = () =>
    vi.stubGlobal("fetch", vi.fn(async (_: string, init: RequestInit) => {
      const { mine } = JSON.parse(init.body as string) as { mine: Mine };
      asked.push(mine);
      if (gate) await gate;
      if (init.signal?.aborted) throw new DOMException("stopped", "AbortError");
      if (down) return Response.json({ error: "the calculation did not answer" }, { status: 502 });
      const { wacc_direct: direct, ...rest } = mine.shared ?? {};
      const others: Mine = { ...mine, shared: rest };
      if (!Object.keys(rest).length) delete others.shared;
      if (direct === undefined || (direct === "9" && !Object.keys(rest).length)) return Response.json(sampleAnswer(ticker, mine));
      const answer = sampleAnswer("ZZFORG", { shared: { wacc_direct: "9" } }) as { answer: { cases: Record<string, { cost_of_capital: { wacc_parts: object } | null }> } };
      // the cost of the parts is that of the other values, whatever is set directly
      const parts = read(ticker, others).cost.parts;
      for (const one of Object.values(answer.answer.cases)) if (one.cost_of_capital && parts) Object.assign(one.cost_of_capital.wacc_parts, parts);
      return Response.json(answer);
    }));
  /** A gate that the test opens by hand: every request made while it stands waits for it. */
  const hold = () => {
    let open = () => {};
    const mine = (gate = new Promise<void>((done) => (open = done)));
    return async () => {
      if (gate === mine) gate = null;
      open();
      await settle();
    };
  };
  const DIRECT = "187.10"; // Base with a cost set directly at 9: the value of the stand-in, never Base's own 210.02

  it("a link that holds the parts' own cost as shown is Base: the value set directly is never shown, one more question, the address cleaned", async () => {
    standIn();
    const go = hold();
    await open("ZZFORG", "?wacc_direct=8.27");
    expect(asked).toEqual([{ shared: { wacc_direct: "8.27" } }]);
    const second = hold(); // the first answer arrives, the second question waits
    await go();
    expect(asked).toEqual([{ shared: { wacc_direct: "8.27" } }, {}]); // the second and last question
    expect(document.body.textContent).not.toContain(DIRECT);
    expect(shownValues()).toEqual([]);
    await second();
    expect(shownValues()[1]).toBe(`$${read("ZZFORG").cases!.base.value!.text}`);
    expect(window.location.search).toBe("");
    expect(slider("wacc_direct").queryByText(/changed by me/)).toBeNull();
    expect(screen.queryByTestId("valuation-address")).toBeNull(); // nothing was refused: it is the same value
    await settle(50);
    expect(asked).toHaveLength(2); // no loop
  });
  it("the same with other values in the link: a part, a return on new capital of the owner's own, a case shown", async () => {
    standIn();
    const beta = read("ZZFORG", { shared: { beta_unlevered: "1.1" } });
    const its = beta.cost.parts!.text;
    expect(its).not.toBe("8.27");
    // the cost of the changed parts is the one that counts
    await open("ZZFORG", `?beta_unlevered=1.1&wacc_direct=${its}`);
    expect(asked).toEqual([{ shared: { beta_unlevered: "1.1", wacc_direct: its } }, { shared: { beta_unlevered: "1.1" } }]);
    expect(window.location.search).toBe("?beta_unlevered=1.1&rules=5");
    expect(shownValues()[1]).toBe(`$${beta.cases!.base.value!.text}`);
    cleanup();
    asked = [];
    await open("FARBELOW", "?case=bear&return_new_capital=12&wacc_direct=8.30");
    expect(asked.at(-1)).toEqual({ shared: { return_new_capital: "12" } });
    expect(window.location.search).toBe("?case=bear&return_new_capital=12&rules=5");
    expect(shownValues()[1]).toBe(`$${read("FARBELOW", { shared: { return_new_capital: "12" } }).cases!.base.value!.text}`);
  });
  it("a cost typed while a changed part is still calculated is held against the answer of the parts in use, not the old one", async () => {
    standIn();
    const its = read("ZZFORG", { shared: { beta_unlevered: "1.1" } }).cost.parts!.text;
    await open();
    fireEvent.click(screen.getByRole("button", { name: SAY.assumptions }));
    const part = () => screen.getByTestId("valuation-behind").querySelector<HTMLInputElement>("[data-input=beta_unlevered] input")!;
    const setPart = async (text: string) => {
      fireEvent.change(part(), { target: { value: text } });
      fireEvent.submit(part().closest("form")!);
      await settle();
    };
    // the old parts' cost, typed while beta is on its way: it is a value of the owner's and stays
    let go = hold();
    await setPart("1.1");
    fireEvent.change(field("wacc_direct"), { target: { value: "8.2" } }); // the field shows 8.27 already: he types it again
    await type("wacc_direct", "8.27");
    await go();
    expect(asked.at(-1)).toEqual({ shared: { beta_unlevered: "1.1", wacc_direct: "8.27" } });
    expect(readAddress(window.location.search).mine).toEqual({ shared: { beta_unlevered: "1.1", wacc_direct: "8.27" } });
    expect(slider("wacc_direct").getByText(/changed by me/)).toBeTruthy();
    // the opposite: the new parts' cost, typed before their answer is there, is those parts' own and is taken away
    cleanup();
    await open();
    fireEvent.click(screen.getByRole("button", { name: SAY.assumptions }));
    go = hold();
    await setPart("1.1");
    await type("wacc_direct", its);
    expect(field("wacc_direct").value).toBe(its); // what he typed stands there while it is calculated
    await go();
    expect(asked.slice(-2)).toEqual([{ shared: { beta_unlevered: "1.1", wacc_direct: its } }, { shared: { beta_unlevered: "1.1" } }]);
    expect(window.location.search).toBe("?beta_unlevered=1.1&rules=5");
    expect(field("wacc_direct").value).toBe(its);
    expect(slider("wacc_direct").queryByText(/changed by me/)).toBeNull();
  });
  it("a request that fails after the link's first answer: nothing is lost, and \"Try again\" asks the same and ends at Base", async () => {
    standIn();
    const go = hold();
    await open("ZZFORG", "?wacc_direct=8.27");
    const second = hold();
    await go(); // the first answer is there; the second question is on its way and will fail
    expect(asked).toHaveLength(2);
    down = true;
    await second();
    expect(screen.getByTestId("valuation-failed")).toBeTruthy();
    expect(document.body.textContent).not.toContain(DIRECT);
    expect(window.location.search).toBe("?wacc_direct=8.27");
    down = false;
    fireEvent.click(screen.getByRole("button", { name: /again/i }));
    await settle();
    expect(asked.slice(-2)).toEqual([{ shared: { wacc_direct: "8.27" } }, {}]);
    expect(window.location.search).toBe("");
    expect(shownValues()[1]).toBe(`$${read("ZZFORG").cases!.base.value!.text}`);
  });
  it("back to the suggestion while a cost set directly is still calculated: the suggestion it is, and the address is empty", async () => {
    standIn();
    await open();
    await type("wacc_direct", "9");
    const go = hold();
    await type("wacc_direct", "8.5");
    fireEvent.click(slider("wacc_direct").getByRole("button", { name: new RegExp(SAY.back) }));
    await go();
    expect(asked.at(-1)).toEqual({});
    expect(window.location.search).toBe("");
    expect(shownValues()[1]).toBe(`$${read("ZZFORG").cases!.base.value!.text}`);
  });
  it("a cost of capital set directly: the engine's own sentence above the parts (C6)", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: SAY.assumptions }));
    expect(screen.queryByTestId("valuation-cost-line")).toBeNull();
    await type("wacc_direct", "9");
    const line = screen.getByTestId("valuation-cost-line");
    expect(line.textContent).toMatch(/^The cost of capital is set directly at 9\.00%\. The parts below do not make it; they would give 8\.27%\. Their cost of equity, \d+\.\d\d%, still carries the value /);
    expect(line.compareDocumentPosition(screen.getByTestId("valuation-behind").querySelector("[data-input=risk_free]")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  const drag = async (id: keyof typeof SLIDER_NAMES, to: string, wait = 300) => {
    const bar = slider(id).getByRole("slider");
    fireEvent.input(bar, { target: { value: to } });
    act(() => void bar.dispatchEvent(new Event("change", { bubbles: true })));
    if (wait) await settle(wait);
  };
  it("a slider brought back to the suggestion's shown value is the suggestion (C7)", async () => {
    await open();
    await drag("growth", "12");
    await drag("growth", "8.2");
    expect(asked).toEqual([{}, { base: { growth: "12" } }, {}]);
    expect(window.location.search).toBe("");
    expect(block().textContent).not.toContain(SAY.mine);
  });
  it("and so is the 8.1 of a slider whose suggestion is shown as 8.10 (C7)", async () => {
    await open("ZZLOSS");
    await drag("wacc_direct", "9");
    await drag("wacc_direct", "8.1");
    expect(asked).toEqual([{}, { shared: { wacc_direct: "9" } }, {}]);
    expect(field("wacc_direct").value).toBe("8.10");
  });
  it.each(["a slider let go", "a number typed"])("%s just before the switch changes the case: the change is handed on, to its own case (C8)", async (how) => {
    await open();
    if (how === "a number typed") fireEvent.change(field("growth"), { target: { value: "12" } });
    else await drag("growth", "12", 0);
    fireEvent.click(screen.getByRole("radio", { name: "Bull" }));
    await settle(300);
    expect(asked).toEqual([{}, { base: { growth: "12" } }]);
    expect(new URLSearchParams(window.location.search)).toEqual(new URLSearchParams("case=bull&growth_base=12&rules=5"));
    expect(shownValues()[1]).toBe(`$${read("ZZFORG", { base: { growth: "12" } }).cases!.base.value!.text}`);
  });
  it("a refusal of a change of another case than the chosen one is said, with the case's name", async () => {
    await open();
    fireEvent.change(field("growth"), { target: { value: "-100" } });
    fireEvent.click(screen.getByRole("radio", { name: "Bull" }));
    await settle();
    expect(screen.getByTestId("valuation-refused").textContent).toMatch(/^Base: Revenue growth at the start of \u2212100% is not used\. Revenue cannot fall/);
  });
  it("a page that is left asks nothing more", async () => {
    await open();
    fireEvent.change(field("growth"), { target: { value: "12" } });
    cleanup();
    await settle(300);
    expect(asked).toEqual([{}]);
  });
  // ------------------------------------------------------------------------------------- "Assumptions" (A1, A3, A5)
  const list = () => screen.getByTestId("valuation-behind");
  const row = (id: string) => list().querySelector<HTMLElement>(`[data-input=${id}]`)!;
  const input = (id: string) => within(row(id)).getByRole<HTMLInputElement>("textbox");
  const press = async () => { fireEvent.click(screen.getByRole("button", { name: SAY.assumptions })); await settle(); };
  const put = async (id: string, text: string) => {
    fireEvent.change(input(id), { target: { value: text } });
    fireEvent.submit(input(id).closest("form")!);
    await settle();
  };
  const base = (mine: Mine) => `$${read("ZZFORG", mine).cases!.base.value!.text}`;

  it("every input of the table has its row: value, suggestion, why with every slot filled, and where from (AC-2725)", async () => {
    expect(GROUPS.flatMap(({ fields }) => fields).sort()).toEqual([...ALL_FIELDS].sort());
    for (const ticker of ["ZZFORG", "ZZLOSS", "ZZMILL", "NOGROUP", "UNPRICED"]) {
      const v = read(ticker);
      for (const which of CASES) for (const field of ALL_FIELDS) {
        const { why, source } = reasonOf(field, which, v);
        expect(why, `${ticker} ${field}`).toMatch(/^[A-Z\d].*\.$/);
        expect(`${why} ${source}`, `${ticker} ${field}`).not.toMatch(/\{|\}|undefined|null|https?:|\(\)|, \./);
        // the source and its day: on their own, or inside the reason
        if (ticker === "ZZFORG") expect(source || /filed Feb 10, 2026/.exec(why)?.[0], field).toBeTruthy();
      }
    }
    await open();
    await press();
    expect([...list().querySelectorAll("h4")].map((el) => el.textContent)).toEqual([...GROUPS.map(({ title }) => title), SAY.others]);
    for (const field of ALL_FIELDS) {
      const { name } = FIELD_NAMES[field];
      expect(row(field).textContent, field).toContain(name);
      expect(row(field).textContent, field).toContain(reasonOf(field, "base", read("ZZFORG")).why);
      const one = read("ZZFORG").cases!.base.inputs[field];
      if (one.suggestion && typeof one.suggestion !== "string") expect(row(field).textContent, field).toContain(`Suggested ${one.suggestion.text}`);
    }
    // the drivers and the cost of capital are moved by the sliders alone
    for (const field of [...DRIVERS, "wacc_direct"]) expect(row(field).querySelector("input"), field).toBeNull();
    expect(row("wacc_direct").textContent).toContain("not set");
    expect(row("cost_of_debt").textContent).toContain(SAY.follows);
  });

  it("a part of the cost of capital: what follows from it follows, it is marked, stands in the address, and one press brings it back (A1)", async () => {
    await open();
    await press();
    const before = [row("beta").textContent, row("wacc").textContent];
    await put("beta_unlevered", "1.1");
    const mine: Mine = { shared: { beta_unlevered: "1.1" } };
    expect(asked.at(-1)).toEqual(mine);
    const { cost } = read("ZZFORG", mine);
    expect(shownValues()[1]).toBe(base(mine));
    expect([row("beta"), row("cost_of_equity"), row("wacc")].map((el) => el.querySelector("dd")!.textContent)).toEqual([cost.beta!.text, `${cost.equity!.text}%`, `${cost.used!.text}%`]);
    expect(row("wacc").textContent).not.toBe(before[1]);
    expect(field("wacc_direct").value).toBe(cost.parts!.text); // the fourth slider follows
    expect(row("beta_unlevered").textContent).toContain("Suggested 0.8700, changed by me");
    expect(window.location.search).toBe("?beta_unlevered=1.1&rules=5");
    fireEvent.click(within(row("beta_unlevered")).getByRole("button", { name: `${SAY.back}: Beta without debt` }));
    await settle();
    expect(row("beta").textContent).toBe(before[0]);
    expect(window.location.search).toBe("");
    await put("beta_unlevered", "1.1");
    await put("beta_unlevered", "0.87"); // its own suggestion, typed
    expect(asked.at(-1)).toEqual({});
  });

  it("the lines on two debt weights and on two tax rates stand at their rows (A1)", async () => {
    await open("ZZFORG", "?relever_debt_weight=20");
    await press();
    expect(row("relever_debt_weight").querySelector("[data-note]")!.textContent).toBe("Beta is given the debt of a company with 20.0% debt; the cost of capital is weighted with 4.4% debt. You set them apart.");
    fireEvent.click(screen.getByRole("button", { name: SAY.returnAll }));
    await settle();
    await put("tax_capital", "25");
    expect(row("tax_capital").querySelector("[data-note]")!.textContent).toContain("The tax rate in the cost of capital is 25.0%; the tax rate on operating profit in the last forecast year and after is 21.0%.");
  });

  it("of the cost of debt and its spread the one set later counts, and the address says which (§4m, rule 5)", async () => {
    await open();
    await press();
    await put("debt_spread", "1");
    await put("cost_of_debt", "6");
    expect(asked.at(-1)).toEqual({ shared: { debt_spread: "1", cost_of_debt: "6", cost_of_debt_from: "cost" } });
    expect(row("debt_spread").textContent).toContain("changed by me, not used");
    expect(row("cost_of_debt").textContent).not.toContain("not used");
    await put("debt_spread", "2");
    expect(asked.at(-1)).toEqual({ shared: { debt_spread: "2", cost_of_debt: "6", cost_of_debt_from: "spread" } });
    expect(row("cost_of_debt").textContent).toContain("changed by me, not used");
    const { search } = window.location;
    expect(readAddress(search).mine).toEqual(asked.at(-1));
    cleanup();
    await open("ZZFORG", search); // a reload gives the same
    expect(asked.at(-1)).toEqual({ shared: { debt_spread: "2", cost_of_debt: "6", cost_of_debt_from: "spread" } });
    expect(window.location.search).toBe(search);
    expect(readAddress("?debt_spread=1&cost_of_debt=6").mine.shared!.cost_of_debt_from).toBe("cost");
    expect(readMine({ shared: { cost_of_debt: "6", debt_spread: "1" } })!.shared!.cost_of_debt_from).toBe("cost");
    expect(readMine({ shared: { cost_of_debt: "6", cost_of_debt_from: "cost" } })).toEqual({ shared: { cost_of_debt: "6" } });
  });

  it("one weight set makes the other follow; both that do not add up are refused at the one set last (AC-2721, AC-2727)", async () => {
    await open();
    await press();
    await put("debt_weight", "30");
    expect(input("equity_weight").value).toBe("70.0");
    expect(row("equity_weight").textContent).toContain("Suggested 95.6%. 100% less the other weight, which you set.");
    expect(row("equity_weight").textContent).not.toContain("Debt of");
    await put("equity_weight", "60");
    expect(within(row("equity_weight")).getByTestId("valuation-refused").textContent).toBe("Weight of equity of 60% is not used. The weights of debt and equity add up to 90.0%, not 100%. The values are those from before.");
    expect(within(row("debt_weight")).queryByTestId("valuation-refused")).toBeNull();
    expect(input("equity_weight").value).toBe("70.0");
    expect(shownValues()[1]).toBe(base({ shared: { debt_weight: "30" } }));
    expect(window.location.search).toBe("?debt_weight=30&rules=5");
    // the first suggestion typed while the other weight is his is a value of his, not the way back: it would follow to 70
    await put("equity_weight", "95.6");
    expect(asked.at(-1)).toEqual({ shared: { debt_weight: "30", equity_weight: "95.6" } });
    expect(within(row("equity_weight")).getByTestId("valuation-refused").textContent).toContain("add up to 125.6%");
  });

  it.each<[Field, string, RegExp]>([
    ["beta_unlevered", "-0.1", /^Beta without debt of \u22120\.1 is not used\. A beta below zero is not accepted/],
    ["debt_weight", "100", /^Weight of debt of 100% is not used\. The debt weight for beta must be below 100%/],
    ["growth_forever", "9", /^Growth for ever, after year 10 of 9% is not used\. Growth for ever of 9\.00% is at or above the cost of capital of 8\.27%/],
    ["return_new_capital", "0", /^Return on new capital, after year 10 of 0% is not used\. With a return on new capital of 0%/],
    ["share_count", "0", /^Diluted shares of 0 million is not used\. The number of shares must be above zero\./],
  ])("%s %s: refused at its row in its own words, and nothing else moves (AC-2723, AC-2727)", async (field, value, words) => {
    await open();
    await press();
    const before = shownValues();
    await put(field, value);
    expect(within(row(field)).getByTestId("valuation-refused").textContent).toMatch(words);
    expect(screen.getAllByTestId("valuation-refused")).toHaveLength(1);
    expect(shownValues()).toEqual(before);
    expect(window.location.search).toBe("");
  });

  it.each<[Field, string, RegExp]>([
    ["growth_forever", "8", /outside the sensible range .*|within one percentage point/],
    ["return_new_capital", "1", /^A return of 1\.00% does not pay for growth of 3\.00%/],
    ["cash", "-5", /is below zero: \u22125\./],
    ["debt", "12,000", /^Borrowings of 12,000 is outside the sensible range/],
  ])("%s %s: used, with its warning at the row (AC-2723, AC-2724)", async (field, value, words) => {
    await open();
    await press();
    await put(field, value);
    expect(screen.queryByTestId("valuation-refused")).toBeNull();
    expect([...row(field).querySelectorAll("[data-note]")].map((el) => el.textContent).join(" ")).toMatch(words);
    expect(row(field).textContent).toContain(SAY.mine);
    if (field === "debt") expect(row("debt").textContent).toContain("The borrowings here are yours; the weights of the cost of capital rest on the filing's 900 million.");
  });

  it("two fields set quickly, one refused: the good one is kept (C3 for every field)", async () => {
    await open();
    await press();
    gate = new Promise(() => {});
    await put("beta_unlevered", "1.1");
    gate = null;
    await put("growth_forever", "10");
    expect(within(row("growth_forever")).getByTestId("valuation-refused").textContent).toContain("Your other changes are used.");
    expect(shownValues()[1]).toBe(base({ shared: { beta_unlevered: "1.1" } }));
    expect(window.location.search).toBe("?beta_unlevered=1.1&rules=5");
  });

  it("an address with values of the list: the good ones used, a refused one named, and with the list closed a refusal stands above the sliders", async () => {
    await open("ZZFORG", "?beta_unlevered=1.1&growth_forever=10&timing=noon");
    expect(screen.getByTestId("valuation-address").textContent).toMatch(/^Not used from the address: growth_forever=10: Growth for ever of 10\.00% .*; timing=noon is none of the two words\.$/);
    expect(window.location.search).toBe("?beta_unlevered=1.1&rules=5");
    expect(shownValues()[1]).toBe(base({ shared: { beta_unlevered: "1.1" } }));
    await press();
    fireEvent.change(input("growth_forever"), { target: { value: "10" } });
    await press(); // closed with a number still waiting: it is handed on
    expect(screen.getByTestId("valuation-refused").textContent).toMatch(/^Growth for ever, after year 10 of 10% is not used\./);
  });

  it("the timing is a choice of two words", async () => {
    await open();
    await press();
    fireEvent.click(within(row("timing")).getByRole("radio", { name: "End" }));
    await settle();
    expect(asked.at(-1)).toEqual({ shared: { timing: "end" } });
    expect(row("timing").textContent).toContain("Suggested middle, changed by me");
    fireEvent.click(within(row("timing")).getByRole("radio", { name: "Middle" }));
    await settle();
    expect(asked.at(-1)).toEqual({});
  });

  it("the cost of capital set directly: a part changed then moves no value, and growth for ever says what the risk-free rate still does", async () => {
    await open("ZZFORG", "?wacc_direct=9");
    await press();
    await put("risk_free", "2.5");
    expect(screen.getByTestId("valuation-cost-line").textContent).toContain("The parts below do not make it");
    expect(row("growth_forever").textContent).toContain("The lower of the risk-free rate (2.50%) and 3%: no company outgrows the economy for ever. The risk-free rate still sets this suggestion");
    expect(row("wacc_direct").textContent).toContain("9%");
  });

  it("\"return all\" clears every value of mine, those of the list too (AC-2725)", async () => {
    await open("ZZFORG", "?growth_forever=2&beta_unlevered=1.1&debt=400");
    expect(asked.at(-1)).toEqual({ shared: { growth_forever: "2", beta_unlevered: "1.1", debt: "400" } });
    fireEvent.click(screen.getByRole("button", { name: SAY.returnAll }));
    await settle();
    expect(asked.at(-1)).toEqual({});
    expect(window.location.search).toBe("");
    expect(block().textContent).not.toContain(SAY.mine);
  });

  it.each(["NOCAPITAL", "NOREVENUE", "NOYEARS"])("%s: what is missing in words, no slider, and no \"Try again\" (C1)", async (of) => {
    await open(of, "?growth_base=12");
    const said = [...screen.getByTestId("valuation-missing").querySelectorAll("li")].map((el) => el.textContent!.toLowerCase());
    expect(said).toEqual(read(of).missing.map((one) => `${one.toLowerCase().replace(": set the slider", "")}.`)); // there is none to set
    expect(block().textContent).not.toMatch(/slider|_|Try again/);
    expect(block().querySelectorAll("input, button")).toHaveLength(0);
  });

  it.each<[string, string[]]>([["6, then a spread of 2", ["2"]], ["6", []]])("cost of debt %s, then the spread's own suggestion typed: it is his and counts, not the 6 (C1)", async (_, before) => {
    await open();
    await press();
    await put("cost_of_debt", "6");
    for (const spread of before) await put("debt_spread", spread);
    await put("debt_spread", "0.4");
    const mine: Mine = { shared: { cost_of_debt: "6", debt_spread: "0.4", cost_of_debt_from: "spread" } };
    expect(asked.at(-1)).toEqual(mine);
    expect(shownValues()[1]).toBe(base(mine));
    expect(base(mine)).toBe(base({})); // 4.31% and 0.40%: the cost of the suggestions
    expect(base(mine)).not.toBe(base({ shared: { cost_of_debt: "6" } }));
    expect(row("cost_of_debt").textContent).toContain("changed by me, not used");
    expect(new URLSearchParams(window.location.search).get("cost_of_debt_from")).toBe("spread");
  });

  it("a cost of debt of 6, a spread of 2, then the same 6 again: the 6 counts (K1)", async () => {
    await open();
    await press();
    await put("cost_of_debt", "6");
    await put("debt_spread", "2");
    const again = async () => { fireEvent.change(input("cost_of_debt"), { target: { value: "" } }); await put("cost_of_debt", "6"); }; // emptied, then typed: a field that holds the same text sends nothing
    await again();
    const mine: Mine = { shared: { cost_of_debt: "6", debt_spread: "2", cost_of_debt_from: "cost" } };
    expect(asked.at(-1)).toEqual(mine);
    expect(shownValues()[1]).toBe(base({ shared: { cost_of_debt: "6" } }));
    expect(row("debt_spread").textContent).toContain("changed by me, not used");
    expect(new URLSearchParams(window.location.search).get("cost_of_debt_from")).toBe("cost");
    const before = asked.length;
    await again(); // in use already: nothing to ask
    expect(asked).toHaveLength(before);
  });

  it("without a suggestion the row says the rules' own reason (C2)", () => {
    const why = (ticker: string, field: Field, which: (typeof CASES)[number] = "base") => reasonOf(field, which, read(ticker)).why;
    expect(why("ZZLOSS", "margin", "bear")).toMatch(/^Weak: the company's own figures give no usable value, so this is the average of its industry\. This company's own margins give no target; this is the operating margin of .* Bear lies /);
    expect(why("ZZLOSS", "margin", "bull")).toMatch(/^Weak: the company's own figures give no usable value, so this is the average of its industry\. This company's own margins give no target; this is the operating margin of .* Bull lies /);
    expect(why("ZZLOSS", "margin")).toMatch(/^Weak: the company's own figures give no usable value, so this is the average of its industry\. This company's own margins give no target; this is the operating margin of /);
    const none = "No borrowings stand in the balance sheet, so no cost of debt is needed unless you set a weight of debt.";
    expect([why("NODEBT", "debt_spread"), why("NODEBT", "cost_of_debt")]).toEqual([none, none]);
    expect(reasonOf("cost_of_debt", "base", read("NODEBT", { shared: { debt_spread: "2" } })).why).toBe("The risk-free rate plus the spread.");
    expect(why("NORATE", "cost_of_debt")).toBe("The risk-free rate is not stored.");
    expect(why("NORATE", "debt_spread")).toMatch(/^Interest cover of /);
    expect(why("TURNS", "sales_to_capital")).toMatch(/^This company's own sales to capital is [\d.]+, above the rule's limit of 10; 10 is used\. It is the middle of 5 years of revenue for each dollar of capital in the business \(/);
    expect(why("NOGROUP", "beta_unlevered")).toMatch(/^Weak: no industry is confirmed for this company, so this is the average of the market\. No industry group is named for NOGROUP/);
    expect(why("ZZMILL", "pension_deficit")).toBe("Not counted: the line could not be read.");
    expect(reasonOf("beta_unlevered", "base", { ...read("ZZFORG"), reasons: [] })).toEqual({ why: "The rules give no suggestion here.", source: "" });
  });

  it("the number of shares says its count, day and ratio, or that an average stands in (C3)", () => {
    const why = (ticker: string) => reasonOf("share_count", "base", read(ticker)).why;
    expect(why("ZZFORG")).toBe("100.000 million shares on the cover of the report, counted on Jan 30, 2026, times 1.0099 for options and awards.");
    expect(why("ONECLASS")).toBe("The diluted weighted average of fiscal 2025, 102.000 million shares, stands in for the count on the cover: the share count is an average of the period, not the count of a day.");
  });

  it("the other weight set: the weight of debt follows and keeps its suggestion too (C4)", async () => {
    await open();
    await press();
    await put("equity_weight", "70");
    expect(input("debt_weight").value).toBe("30.0");
    expect(row("debt_weight").textContent).toContain("Suggested 4.4%. 100% less the other weight, which you set.");
    expect(row("equity_weight").textContent).not.toContain("100% less");
  });

  it.each<[string, string, Mine, string]>([
    ["?wacc_direct=2&beta_unlevered=1.1", "wacc_direct=2", { shared: { beta_unlevered: "1.1" } }, "beta_unlevered=1.1&rules=5"],
    ["?wacc_direct=2&beta_unlevered=1.1&debt=400", "wacc_direct=2", { shared: { beta_unlevered: "1.1", debt: "400" } }, "beta_unlevered=1.1&debt=400&rules=5"],
    ["?relever_debt_weight=100&debt_weight=30", "relever_debt_weight=100", { shared: { debt_weight: "30" } }, "debt_weight=30&rules=5"],
  ])("%s: the one that cannot be is named, the valid ones stay (C5)", async (search, named, kept, left) => {
    await open("ZZFORG", search);
    expect(screen.getByTestId("valuation-address").textContent).toMatch(new RegExp(`^Not used from the address: ${named}: [^;]*$`));
    expect(asked.at(-1)).toEqual(kept);
    expect(shownValues()[1]).toBe(base(kept));
    expect(new URLSearchParams(window.location.search).toString()).toBe(left);
  });

  it("a split after the balance-sheet day is the company's: his number of shares can go back to the suggestion (C6)", async () => {
    await open("SPLITS", "?share_count=150&beta_unlevered=1.1");
    expect(shownValues()).toHaveLength(3);
    await press();
    fireEvent.click(within(row("share_count")).getByRole("button", { name: `${SAY.back}: Diluted shares` }));
    await settle();
    expect(asked.at(-1)).toEqual({ shared: { beta_unlevered: "1.1" } });
    expect(window.location.search).toBe("?beta_unlevered=1.1&rules=5");
    expect(screen.queryByTestId("valuation-refused")).toBeNull();
    expect(shownValues()).toHaveLength(0);
    expect(screen.getByTestId("valuation-no-value").textContent).toContain("the number of shares changed by a factor of 1.50 after the balance-sheet day");
  });

  it("the weights rest on the filing's debt only while neither is his (C7)", async () => {
    await open("ZZFORG", "?debt=400&debt_weight=30");
    await press();
    expect(row("debt").textContent).not.toContain("rest on the filing's");
    expect(shownValues()[1]).toBe(base({ shared: { debt: "400", debt_weight: "30" } }));
  });

  it("\"Back\" and \"Return all\" clear a half-typed text and its message (C8)", async () => {
    await open("ZZFORG", "?beta_unlevered=1.1");
    await press();
    const suggested = (id: Field) => (read("ZZFORG").cases!.base.inputs[id].suggestion as Num).text;
    const messages = () => block().querySelectorAll("[role=alert]").length;
    await put("beta_unlevered", "1.1x");
    expect(messages()).toBe(1);
    fireEvent.click(within(row("beta_unlevered")).getByRole("button", { name: /^Back/ }));
    await settle();
    expect([input("beta_unlevered").value, messages(), asked.at(-1)]).toEqual(["0.8700", 0, {}]);
    await type("growth", "12");
    await type("growth", "12x");
    fireEvent.click(slider("growth").getByRole("button", { name: /^Back/ }));
    await settle();
    expect([field("growth").value, messages(), asked.at(-1)]).toEqual([suggested("growth"), 0, {}]);
    await put("beta_unlevered", "1.1");
    await put("growth_forever", "two");
    await type("margin", "much");
    expect(messages()).toBe(2);
    fireEvent.click(screen.getByRole("button", { name: SAY.returnAll }));
    await settle();
    expect([input("growth_forever").value, field("margin").value, messages(), asked.at(-1)]).toEqual(["3.00", suggested("margin"), 0, {}]);
  });

  it("a cost of debt he typed: what would stand without it (C9)", () => {
    expect(reasonOf("cost_of_debt", "base", read("ZZFORG", { shared: { cost_of_debt: "6" } })).why).toBe("Without your value: the risk-free rate plus the spread.");
    expect(reasonOf("cost_of_debt", "base", read("ZZFORG")).why).toBe("The risk-free rate plus the spread.");
  });

  it("another company's page starts the block afresh (C10)", async () => {
    const page = await open("ZZFORG", "?growth_base=12");
    await press();
    gate = new Promise(() => {});
    ticker = "ZZLOSS";
    window.history.replaceState(null, "", "/companies/ZZLOSS");
    page.rerender(<ValuationBlock company="00000000-0000-4000-8000-000000000002" />);
    await settle();
    expect(asked.at(-1)).toEqual({});
    expect([shownValues(), screen.queryByTestId("valuation-behind"), window.location.search]).toEqual([[], null, ""]);
  });

  it("before \"Assumptions\" only the switch and the four sliders change a value; after it stand the rest and the other methods", async () => {
    await open();
    // the switch, and a field beside each slider: nothing else before the press (AC-2716)
    for (const [kind, n] of [["range", 4], ["text", 4], ["radio", 3]] as const) expect(block().querySelectorAll(`input[type=${kind}]`), kind).toHaveLength(n);
    expect(screen.queryByTestId("valuation-behind")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: SAY.assumptions }));
    const behind = screen.getByTestId("valuation-behind");
    expect(behind.textContent).toContain("Suggested 4.31%");
    for (const { name, why } of OTHER_METHODS) expect(behind.textContent).toContain(`${name}${why}`);
    expect(within(screen.getByTestId("valuation-methods")).queryByRole("button")).toBeNull();
  });
});
