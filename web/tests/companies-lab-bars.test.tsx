// @vitest-environment jsdom
// The working of each bar, on the INVENTED company with every bar drawn (tests/valuation_lab_bars_sample.py): what the page shows is what
// the engine handed over, under plain names, and no text of the engine is typed here.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import BarWorking from "../app/companies/lab/BarWorking";
import Dcf from "../app/companies/lab/Dcf";
import Sensitivity from "../app/companies/lab/Sensitivity";
import Summary from "../app/companies/lab/Summary";
import Field from "../app/companies/lab/Field";
import { WorkingFrame } from "../app/companies/lab/Working";
import { readLabValuation } from "../lib/companies/lab-ask";
import type { Drawn } from "../lib/companies/lab-picture";
import { isDrawn } from "../lib/companies/lab-picture";
import { barAbout, isMultiple, methodOf, notHanded, shortReason } from "../lib/companies/lab-words";
import { reasonOf } from "../lib/companies/valuation-words";
import { forPage } from "../lib/companies/valuation-service";

const read = (name: string) => readLabValuation(forPage((JSON.parse(readFileSync(path.resolve(__dirname, `fixtures/${name}.json`), "utf8")) as { whole: object }).whole));
const valuation = read("valuation-lab-bars-sample");
const views = valuation.lab!.views!;
const drawn = views.football_field.filter(isDrawn);
const bar = (id: string): Drawn => drawn.find((one) => one.id === id)!;
const opened = (one: Drawn) => {
  render(<BarWorking bar={one} />);
  return screen.getByTestId("lab-bar-working");
};
type Year = { fiscal_year: number; multiple: { text: string } };
type Multiple = { label: string; years: Year[]; left_out: { fiscal_year: number; reason: string }[]; reason: string | null; multiple_low: { text: string }; value_low: { text: string } };

afterEach(cleanup);

describe("a bar opened", () => {
  it.each(drawn.map(({ id }) => id))("%s shows no identifier, no raw date, and no key twice", (id) => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const its = opened(bar(id));
    expect(its.textContent).not.toMatch(/[a-z]_[a-z]|\d{4}-\d{2}-\d{2}|undefined|\[object/);
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });
  it("own multiples: the one in use open with its years, those left out and its marks; the others behind one press", () => {
    const { shown, multiples } = bar("own_multiples").figures as { shown: string; multiples: Record<string, Multiple> };
    const its = opened(bar("own_multiples"));
    const block = its.querySelector<HTMLElement>(`[data-multiple="${multiples[shown].label}"]`)!;
    expect(block.closest("details")).toBeNull();
    for (const { fiscal_year, multiple } of multiples[shown].years) expect(within(block).getByRole("row", { name: new RegExp(`^${fiscal_year} ${multiple.text}`) })).toBeTruthy();
    for (const { reason } of multiples[shown].left_out) expect(block.textContent).toContain(reason);
    expect(within(block).getByRole("row", { name: new RegExp(`^Lowest ${multiples[shown].multiple_low.text}.*${multiples[shown].value_low.text}`) })).toBeTruthy();
    const others = [...its.querySelectorAll("details [data-multiple]")].map((el) => el.getAttribute("data-multiple"));
    expect(others).toEqual(Object.entries(multiples).filter(([id]) => id !== shown).map(([, { label }]) => label));
    expect(its.querySelector("details")!.open).toBe(false);
  });
  it("own multiples: another multiple without enough years says why, and shows no marks", () => {
    const own = structuredClone(bar("own_multiples"));
    const { multiples } = own.figures as { multiples: Record<string, Partial<Multiple>> };
    multiples.ev_to_ebit = { label: multiples.ev_to_ebit.label, years: [], left_out: [], reason: "Too few years." };
    const block = opened(own).querySelector('[data-multiple="EV/EBIT"]')!;
    expect(block.textContent).toBe("Too few years.");
  });
  it("two peers of one name both stand there", () => {
    const one = structuredClone(bar("peers_ev_to_ebitda"));
    const peers = one.figures.peers as { name: string }[];
    peers[1].name = peers[0].name;
    expect(within(opened(one)).getAllByRole("row", { name: new RegExp(`^${peers[0].name} `) })).toHaveLength(2);
  });
  it("economic profit shows the difference its sentence speaks of, and not the figure at year ends", () => {
    const { apart, at_year_end: atEnd } = bar("economic_profit").figures as Record<string, { text: string }>;
    const its = opened(bar("economic_profit"));
    expect(within(its).getByText("Difference between the two").nextElementSibling!.textContent).toContain(apart.text.replace(/^[+\u2212]/, ""));
    expect(its.textContent).not.toContain(atEnd.text);
  });
});

describe("what the engine says beside the figures", () => {
  it("stands on the page: under WACC by growth for ever, under the line it belongs to, and under each bar of multiples", () => {
    const { container } = render(<Sensitivity valuation={valuation} old={false} />);
    expect(screen.queryByTestId("lab-cost-and-growth-said")).toBeNull(); // one rule since 2026-12-31: no note explains a difference
    expect(screen.getAllByRole("heading").filter((one) => /cost of capital against growth for ever|sensitivity: the value/i.test(one.textContent ?? ""))).toHaveLength(1);
    for (const { id, moved_to: movedTo } of valuation.lab!.one_at_a_time!.lines) {
      const line = container.querySelector(`[data-moved="${id}"]`)!.textContent!.toLowerCase();
      for (const part of movedTo.split("; ")) expect(line).toContain(part.toLowerCase());
    }
    cleanup();
    for (const one of drawn.filter(isMultiple)) {
      const said = String(one.figures.basis ?? one.figures.weakness);
      expect(opened(one).textContent).toContain(said);
      cleanup();
    }
  });
});

describe("the bars' names", () => {
  it("own multiples say which multiple and what the ends are, and belong to no method he has to choose", () => {
    const own = bar("own_multiples");
    const { shown, multiples } = own.figures as { shown: string; multiples: Record<string, Multiple> };
    expect(barAbout(own)).toBe(`${multiples[shown].label}, lowest to highest of the year ends, median marked`);
    expect([methodOf(own), isMultiple(own), isMultiple(bar("price_range_52_weeks"))]).toEqual([null, true, false]);
  });
  it("knows a part the site did not hand over by the engine's own words", () => {
    const lab = read("valuation-lab-sample").lab!.views!.football_field; // asked without closes, peers and own years
    expect(lab.filter(notHanded).map(({ id }) => id).sort()).toEqual(["own_multiples", "peers_ev_to_ebit", "peers_ev_to_ebitda", "peers_ev_to_revenue", "peers_price_to_earnings", "price_range_52_weeks"]);
    expect(views.football_field.some(notHanded)).toBe(false);
  });
  it("knows a part that reached the calculation damaged as the site's own fault too", () => {
    expect(notHanded({ reason: "The confirmed peers handed to the calculation could not be read: one row has no basis." })).toBe(true);
    expect(notHanded({ reason: "Missing: a stored close on Dec 31, 2023." })).toBe(false);
    expect(notHanded({ reason: null })).toBe(false);
  });
  it("the way from the business to one share names everything it counts, and a day is called a day", () => {
    const its = opened(bar("peers_ev_to_ebitda"));
    const { bridge } = bar("peers_ev_to_ebitda").figures as { bridge: { text: string } };
    expect(its.textContent).toContain(`Cash and investments less debt and other claims${bridge.text} million dollars`);
    expect(within(its).getByRole("columnheader", { name: "Day of the stored close" })).toBeTruthy();
  });
});

describe("the rate that carries the bar of cost and growth", () => {
  it("is one line for all nine, and a column of its own where a part is missing and each cost carries its own", () => {
    const one = bar("dcf_cost_and_growth");
    expect(opened(one).textContent).toContain("Grown from the balance-sheet day to the day of the price at");
    expect(screen.queryByRole("columnheader", { name: "Grown to the day of the price at" })).toBeNull();
    cleanup();
    const its = structuredClone(one);
    for (const cell of its.figures.cells as { cost_of_capital: { text: string }; carried_at: unknown }[]) cell.carried_at = cell.cost_of_capital;
    const open = opened(its);
    expect(within(open).getByRole("columnheader", { name: "Grown to the day of the price at" })).toBeTruthy();
    expect(open.textContent).not.toContain("Grown from the balance-sheet day to the day of the price at");
    cleanup();
  });
});

describe("the way to one share", () => {
  const words = (name: string, direct: boolean, equity = true) => {
    HTMLDialogElement.prototype.showModal = vi.fn();
    const its = structuredClone(views);
    its.cases.base!.cost_of_capital!.direct = direct;
    if (!equity) its.cases.base!.cost_of_capital!.steps.find((one) => one.id === "cost_of_equity")!.value = null;
    render(<WorkingFrame><Dcf valuation={valuation} views={its} which="base" old={false} /></WorkingFrame>);
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${name}`) }));
    return screen.getByTestId("lab-working").textContent;
  };
  it("grows at the cost of equity, also with a cost of capital set directly, and at that cost only where a part is missing", () => {
    expect(words("One share on the day of the price", false)).toContain("grows at the cost of equity from");
    cleanup();
    expect(words("One share on the day of the price", true)).toContain("grows at the cost of equity from"); // the one rule of 2026-12-31: the figures use it
    cleanup();
    expect(words("One share on the day of the price", true, false)).toContain("grows at the cost of capital I set directly, since a part is missing and there is then no cost of equity, from");
  });
  it("tells where the share count is from in the rules' own words", () => {
    const { why } = reasonOf("share_count", "base", valuation);
    expect(why).not.toBe("");
    expect(words("Diluted shares", false)).toContain(why);
  });
});

describe("the short reason beside a grey bar (D-791)", () => {
  const engine = readFileSync(path.resolve(__dirname, "../../ingest/valuation_inputs/beside.py"), "utf8");
  // the calculation's own templates, read from its file: a sentence of it that is reworded there is no longer recognised here
  const said = (name: string, words: Record<string, string> = {}) => {
    const found = engine.match(new RegExp(`^${name} = \\(?((?:\\s*"(?:[^"\\\\]|\\\\.)*")+)`, "m"));
    expect(found, name).not.toBeNull();
    const text = [...found![1].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(([, part]) => part).join("");
    return text.replace(/\{(\w+)\}/g, (_, key: string) => words[key] ?? { who: "An Invented Company With A Long Name Incorporated", day: "30 September 2026", year: "2025", name: "EBITDA", label: "EV/EBITDA", days: "200" }[key] ?? `some ${key}`);
  };
  const few = (...years: string[]) => said("FEW_YEARS", { what: `Missing: ${years.join("; ")}` });
  it.each([
    ["CLOSE_DIFFERS", "Two stored prices of the same day differ."],
    ["CLOSES_BEGIN", "Not all closing prices of the 52 weeks are stored."],
    ["CLOSE_MISSING", "The closing price of that day is not stored."],
    ["OLDER", "The stored quarters are older than the balance sheet."],
    ["SPLIT_BETWEEN", "A share split lies after the last stored price."],
    ["TOO_OLD", "The last twelve months are too old."],
    ["NOT_ABOVE_ZERO", "The figure is not above zero, so a multiple says nothing."],
    ["OWN_NOT_ABOVE_ZERO", "The figure is not above zero, so a multiple says nothing."],
    ["LINE_MISSING", "A figure of the last four quarters is missing."],
    ["AT_CLOSE_MISSING", "No market value is stored for the last quarter."],
    ["NOT_READ", "Some of the figures could not be read this time."],
    ["PEER_NOT_READ", "Some of the figures could not be read this time."],
    ["NOT_ON_SITE", "No figures are stored."],
    ["NO_QUARTERS", "No quarter is stored."],
    ["NO_YEARS", "Fewer than three fiscal years are stored."],
  ])("%s, as the calculation words it, gets its own true sentence", (name, short) => {
    expect(shortReason(`${said(name)} And a second sentence, so that it is long.`).short).toBe(short);
  });
  it("a young company's one or two years are said as too few, whatever else is missing in them", () => {
    for (const only of ["only 1 fiscal year is stored", "only 2 fiscal years are stored"]) {
      const whole = few(`An Invented Company With A Long Name Incorporated: ${only}, and the rule needs three. ${said("YEAR_MISSING")}; ${said("YEAR_MISSING", { year: "2024" })}`);
      expect(shortReason(whole)).toEqual({ short: "Fewer than three fiscal years are stored.", whole });
    }
  });
  it("years of a loss are not said as missing, and a missing year is not said as a loss", () => {
    const [loss, gone] = [(year: string) => said("YEAR_NOT_ABOVE_ZERO", { year }), (year: string) => said("YEAR_MISSING", { year })];
    expect(shortReason(few(loss("2025"), loss("2024"))).short).toBe("The figure is not above zero, so a multiple says nothing.");
    expect(shortReason(few(gone("2025"), gone("2024"), loss("2023"))).short).toBe("A yearly figure is missing.");
    expect(shortReason(few(said("YEAR_COUNT"), said("YEAR_COUNT", { year: "2024" }))).short).toBe("No share count is stored for these years.");
    expect(shortReason(few(said("YEAR_CLOSE"), said("YEAR_CLOSE", { year: "2024" }))).short).toBe("No closing price is stored for these year ends.");
  });
  it("peers that could not be read are said as a fault of this site, not as peers without the multiple", () => {
    expect(shortReason(said("NONE_LEFT", { what: said("PEER_NOT_READ") })).short).toBe("Some of the figures could not be read this time.");
    expect(shortReason(said("NONE_LEFT", { what: said("LINE_MISSING") })).short).toBe("No confirmed peer has this multiple.");
  });
  it("the whole reason is behind the press, and stands open on paper", () => {
    const reason = few(said("YEAR_COUNT"), said("YEAR_COUNT", { year: "2024" }));
    const bars = [{ ...views.football_field.find(({ id }) => id === "own_multiples")!, low: null, middle: null, high: null, reason }] as typeof views.football_field;
    for (const paper of [false, true]) {
      const { container, unmount } = render(<Field title="Multiples" bars={bars} price={null} old={false} opened={paper} />);
      const press = container.querySelector("details")!;
      expect(press.open).toBe(paper);
      expect(press.querySelector("summary")!.textContent).toBe("No share count is stored for these years.Why");
      expect(press.querySelector("[data-reason]")!.textContent).toContain("fiscal year 2024");
      unmount();
    }
  });
  it("Alphabet's: every year misses its share count, said once, with the whole list kept", () => {
    const long = [2025, 2024, 2023].map((year) => `Missing: a stored share count within 120 days of 31 December ${year} (fiscal year ${year}).`).join(" ");
    expect(shortReason(`EV/EBITDA: fewer than three fiscal years have it. ${long}`)).toEqual({ short: "No share count is stored for these years.", whole: `EV/EBITDA: fewer than three fiscal years have it. ${long}` });
  });
  it("the cause named most often is said; peers without the multiple are said as that; an unknown reason gets a general sentence", () => {
    expect(shortReason("Missing: Example: depreciation of the quarter that ends on 30 June 2026; Example: depreciation of the quarter that ends on 30 September 2026.").short).toBe("A figure of the last four quarters is missing.");
    expect(shortReason("No confirmed peer has this multiple. Missing: One: revenue of the quarter that ends on 30 June 2026. Two: no figures are stored.").short).toBe("No confirmed peer has this multiple.");
    expect(shortReason("Something nobody has thought of. It is said in two sentences.")).toEqual({ short: "This method cannot be worked out.", whole: "Something nobody has thought of. It is said in two sentences." });
  });
  it("a reason that is one short sentence stands as it is, with nothing behind a press", () => {
    expect(shortReason("No analysts' targets are stored.")).toEqual({ short: "No analysts' targets are stored.", whole: null });
    expect(shortReason(null)).toEqual({ short: "There are no figures.", whole: null });
  });
});

describe("the press from a missing value to its slider (D-783)", () => {
  type Name = "bear" | "base" | "bull";
  // Bear and Bull lack the margin, Base has its value: the same answer of the sample with the two cases emptied, as a company of loss years has it
  const lacking = (without: Name[]) => ({
    ...valuation,
    refusals: without.map((of) => ({ id: "margin", case: of, sentence: "the operating margin is missing" })),
    cases: Object.fromEntries(Object.entries(valuation.cases!).map(([name, one]) => [name, without.includes(name as Name) ? { ...one, value: null } : one])) as typeof valuation.cases,
  });
  const press = (without: Name[], which: Name) => {
    const onCase = vi.fn();
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }); // the charts measure their width: none here
    render(<WorkingFrame><Summary valuation={lacking(without)} views={views} which={which} onCase={onCase} bars={[]} implied={false} old={false} /></WorkingFrame>);
    const button = screen.getByTestId("lab-set");
    const names = button.textContent;
    fireEvent.click(button);
    cleanup();
    vi.unstubAllGlobals();
    return { opened: onCase.mock.calls.map(([of]) => of as string), names };
  };
  it("with Base open, the button's own press opens Bear, the first case without the value, before the jump", () => {
    expect(press(["bear", "bull"], "base")).toEqual({ opened: ["bear"], names: "Go to Operating margin reached" });
  });
  it("Base is called a careful case and why, in one sentence, only where Base has a value (D-789 point 4)", () => {
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    const shown = (without: Name[]) => {
      render(<WorkingFrame><Summary valuation={lacking(without)} views={views} which="base" bars={[]} implied={false} old={false} /></WorkingFrame>);
      const text = screen.queryByTestId("lab-careful")?.textContent ?? null;
      cleanup();
      return text;
    };
    expect(shown([])).toBe("Base, as suggested, is a careful case for a company that earns more than its capital costs: after year 10 its new investments earn only that cost.");
    expect(shown(["base"])).toBeNull();
    vi.unstubAllGlobals();
  });
  it("the second press, when Bear is filled and open: Bull; and a case that lacks the value and is open already stays", () => {
    expect(press(["bull"], "bear").opened).toEqual(["bull"]);
    expect(press(["bear", "bull"], "bull").opened).toEqual([]);
  });
});
