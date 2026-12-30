// PLAN-0018 T4, T5 (SPEC-0027 AC-2702 to AC-2704, AC-2712, AC-2714, AC-2716, AC-2717, AC-2720): the valuation block on INVENTED companies
// whose answers the real engine made (tests/valuation_page_sample.py). What needs a browser is in e2e/companies-valuation.spec.ts.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ValuationBlock from "@/app/companies/Valuation";
import { SAMPLE, sampleAnswer } from "@/e2e/valuation-sample";
import { askValuation, CASES, readValuation, type Mine } from "@/lib/companies/valuation";
import { readAddress, readMine, typed, writeAddress } from "@/lib/companies/valuation-address";
import { onSlider, places } from "@/lib/companies/valuation-picture";
import { INPUT_NAMES, lastYear, noValue, OTHER_METHODS, SAY, SLIDER_NAMES, warningLines } from "@/lib/companies/valuation-words";

const WEB = path.resolve(__dirname, "..");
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
  ])("refuses %s", (_, spoil) => {
    const answer = sampleAnswer("ZZFORG");
    spoil(answer as Loose);
    expect(() => readValuation(answer)).toThrow();
  });
  it.each([[null], [[]], ["text"], [4], [{}]])("refuses %j", (raw) => expect(() => readValuation(raw)).toThrow());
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
    expect(readAddress(search)).toEqual({ mine, which: "bull", wrong: [] });
    expect(writeAddress(search, {}, "base")).toBe("?open=peers");
  });
  it("says in words what it does not use, and uses the rest", () => {
    const { mine, which, wrong } = readAddress("?growth_base=lots&margin_bull=20&case=best&risk_free=3&growth_base_year_3=0&margin_bull=21&method=dividend&growth_bear=1e9");
    expect(mine).toEqual({ bull: { margin: "20" } });
    expect(which).toBe("base");
    expect(wrong).toEqual(["growth_base=lots is not a number", "case=best is none of the three cases", "risk_free cannot be set on this page yet", "growth_base_year_3 cannot be set on this page yet", "margin_bull stands there twice", "growth_bear=1e9 is not a number"]);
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
    expect(["7.5", " 7,5 % ", "\u22123", "+4", "12.0%"].map(typed)).toEqual(["7.5", "7.5", "-3", "4", "12.0"]);
    for (const text of ["", "abc", "1e5", "1,234,567", "--2", "7.", "Infinity", "0x10"]) expect(typed(text), text).toBeNull();
  });
  it("the values of a request are checked one by one", () => {
    expect(readMine({ base: { growth: "12" }, shared: { wacc_direct: "9" } })).toEqual({ base: { growth: "12" }, shared: { wacc_direct: "9" } });
    for (const raw of [null, [], { base: { growth: 12 } }, { base: { wacc_direct: "9" } }, { shared: { growth: "9" } }, { best: {} }, { base: { cash: "1" } }, { base: { growth: "1; drop" } }]) expect(readMine(raw), JSON.stringify(raw)).toBeNull();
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

  it("a value that is missing says which input and what to do", () => {
    expect(noValue(read("ZZLOSS"))).toEqual([{ why: "No value for Bear and Bull: the operating margin reached is missing.", todo: "Set \u201cOperating margin reached\u201d for Bear and Bull below to see a value." }]);
    const [none] = noValue(read("NOGROUP"));
    expect(none.why).toContain("No value for Bear, Base and Bull: the beta without debt is missing: no industry group is named");
    expect(none.todo).toBe("Set \u201cCost of capital\u201d below to see a value.");
    expect(read("NOGROUP", { shared: { wacc_direct: "9" } }).cases!.base.value).not.toBeNull(); // and that is true
  });

  const BANNED = /\b(cheap|expensive|under-?valued|over-?valued|buy|sell|hold|upside|target|fair value|worth)\b/i;
  it("no word of advice in anything the block writes itself (AC-2717)", () => {
    const one = { exact: "1", text: "1" };
    const own = [
      ...Object.values(SAY).filter((said) => typeof said === "string"),
      SAY.close(one, "a day"), SAY.failed("why"), SAY.refused("Growth", "1", "%"), SAY.address(["one"]), SAY.behind("base"), SAY.more(2),
      ...OTHER_METHODS.flatMap(({ name, why }) => [name, why]), ...INPUT_NAMES.map(({ name }) => name), ...Object.values(SLIDER_NAMES).flatMap((said) => Object.values(said)),
      ...Object.keys(SAMPLE).flatMap((ticker) => [lastYear(read(ticker)) ?? "", ...noValue(read(ticker)).flatMap(({ why, todo }) => [why, todo])]),
    ];
    expect(own.length).toBeGreaterThan(60);
    expect(own.filter((text) => BANNED.test(text))).toEqual([]);
    expect(BANNED.test("It is cheap.")).toBe(true);
  });
  it("of the sentences that come with an answer, one of the rules' own holds a banned word, and it is known", () => {
    const said = Object.entries(SAMPLE).flatMap(([ticker, { answers }]) => answers.flatMap(({ mine }) => { const v = read(ticker, mine); return [v.kind.sentence, v.order ?? "", ...v.refusals.map((r) => r.sentence), ...v.warnings.map((w) => w.sentence)]; }));
    // "The margin target is not from this company's own history": SPEC-0027 §4j fixes this sentence word for word.
    expect([...new Set(said.filter((text) => BANNED.test(text)))].map((text) => text.split(":")[0])).toEqual(["The margin target is not from this company's own history"]);
  });
});

describe("the page's own code calculates and formats no number (AC-2702)", () => {
  const files = [...readdirSync(path.join(WEB, "app/companies")).filter((f) => /^Valuation.*\.tsx$/.test(f)).map((f) => `app/companies/${f}`), ...["valuation", "valuation-words", "valuation-address", "valuation-picture"].map((f) => `lib/companies/${f}.ts`)];
  it("no formatter is imported or used", () => {
    expect(files).toHaveLength(7);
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
    render(<ValuationBlock company="00000000-0000-4000-8000-000000000001" />);
    await settle();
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
    expect(row("pension_deficit").querySelector("dd")!.textContent).toBe("none stored");
    expect(row("preferred_shares").querySelector("dd")!.textContent).toBe("0 million");
  });

  it("a company like Boeing: Base alone has a value, and setting Bear's margin gives Bear one", async () => {
    await open("ZZLOSS");
    expect(shownValues()).toEqual([`$${read("ZZLOSS").cases!.base.value!.text}`]);
    expect(within(block()).getAllByText("No value")).toHaveLength(2);
    expect(screen.getByTestId("valuation-no-value").textContent).toContain("for Bear and Bull below");
    fireEvent.click(screen.getByRole("radio", { name: "Bear" }));
    expect(field("margin").value).toBe("");
    await type("margin", "5");
    expect(asked.at(-1)).toEqual({ bear: { margin: "5" } });
    expect(shownValues()[0]).toMatch(/^\u2212\$/); // the sign stands before the dollar
    expect(block().textContent).toContain(SAY.belowZero);
    expect(new URLSearchParams(window.location.search)).toEqual(new URLSearchParams("case=bear&margin_bear=5"));
  });

  it("a financial company gets one line and nothing to move", async () => {
    await open("BANK");
    expect(block().textContent).toBe(read("BANK").kind.sentence);
    expect(block().querySelectorAll("input, button")).toHaveLength(0);
  });

  it("without a price: no weight of debt, so no value until the cost of capital is set; then those of the balance-sheet day, no difference", async () => {
    await open("UNPRICED");
    expect(shownValues()).toEqual([]);
    expect(screen.queryByTestId("valuation-close")).toBeNull();
    expect(screen.getByTestId("valuation-no-value").textContent).toContain("the weight of debt is missing");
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
    expect(window.location.search).toBe("?growth_base=12");
    expect(block().textContent).toContain(SAY.mine);
    // Base now stands above Bull: said, without the engine's pointer to a forecast that this page does not show before T6
    expect(read("ZZFORG", { base: { growth: "12" } }).order).toContain("the forecast under Assumptions");
    expect(screen.getByTestId("valuation-order").textContent).toBe(SAY.order);
    expect(block().textContent).not.toContain("forecast under Assumptions");
    fireEvent.click(screen.getByRole("button", { name: `${SAY.back}: Revenue growth` }));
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
    expect(screen.getByTestId("valuation-refused").textContent).toMatch(/^Not used from the address: Growth for ever of 3\.00% is at or above/);
    expect(shownValues()).toHaveLength(3);
  });

  it("before \"Assumptions\" only the switch and the four sliders change a value; after it stand the rest and the other methods", async () => {
    await open();
    for (const [kind, n] of [["range", 4], ["text", 4], ["radio", 3]] as const) expect(block().querySelectorAll(`input[type=${kind}]`), kind).toHaveLength(n);
    expect(screen.queryByTestId("valuation-behind")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: SAY.assumptions }));
    const behind = screen.getByTestId("valuation-behind");
    expect(behind.textContent).toContain("Risk-free rate4.31%");
    for (const { name, why } of OTHER_METHODS) expect(behind.textContent).toContain(`${name}${why}`);
    expect(within(screen.getByTestId("valuation-methods")).queryByRole("button")).toBeNull();
  });
});
