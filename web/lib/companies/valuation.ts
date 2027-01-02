// The valuation as the page knows it (SPEC-0027 REQ-2702, REQ-2703; ADR-0120): one function asks the site for a calculation and reads
// the answer strictly. Every number is the engine's own pair of exact value and text; the text is what is shown, and nothing here
// makes, changes or rounds a number. An answer of another shape is an error in words, never a number. Nothing is kept.

export const CASES = ["bear", "base", "bull"] as const;
export type Case = (typeof CASES)[number];
export const DRIVERS = ["growth", "margin", "sales_to_capital"] as const;
export type Driver = (typeof DRIVERS)[number];

/** Every other input of SPEC-0027 §4m's table, in its order: one value for all three cases. */
export const SHARED = [
  "wacc_direct", "risk_free", "beta_unlevered", "relever_debt_weight", "equity_premium", "debt_spread", "cost_of_debt", "tax_capital", "debt_weight", "equity_weight", "tax_start", "tax_end",
  "growth_forever", "return_new_capital", "cash", "long_term_investments", "debt", "pension_deficit", "preferred_shares", "minority_interests", "share_count", "timing",
] as const;
export type Shared = (typeof SHARED)[number];
export type Field = Driver | Shared;

/** The owner's own values, in the form the engine takes them (SPEC-0027 §4m): numbers as text, so that they stay exact. */
/** `cost_of_debt_from`: which of the cost of debt and its spread counts, "cost" or "spread", when both are his (§4m, rule 5). */
export type Mine = { shared?: { [S in Shared | "cost_of_debt_from"]?: string } } & { [C in Case]?: { [D in Driver]?: string } };

/** Years of a driver the owner typed, for one case: the year as text, "1" to "10", and its value as text. */
export type TypedYears = { case: Case; years: { [D in Driver]?: Record<string, string> } };

export type Num = { exact: string; text: string };
export type Line = { id: string; case: string; sentence: string };
const ORIGINS = ["suggestion", "mine", "follows", "not used", "not counted", "missing"] as const;
export type Input = { suggestion: Num | string | null; used: Num | string | null; origin: (typeof ORIGINS)[number] };
/** Why the rules suggest what they suggest, with its source and day. */
export type Reason = { id: string; case: string; why: string; source: string | null; date: string | null; /** The one sentence of a stand-in for the company's own figures; null: the rule's own value. */ weak: string | null };
/** An input whose value in use is a stand-in, with its one sentence. */
export type Weak = { id: string; sentence: string };
export type CaseAnswer = {
  /** The value of one share under these assumptions; null: there is none, and a refusal says why. */
  value: Num | null;
  /** The day it is of: the price's, or the balance sheet's where there is no price. */
  day: "price" | "balance sheet" | null;
  difference: Num | null;
  inputs: Record<string, Input>;
  /** SPEC-0027 §4d, rule A: the engine's sentence on the return on new capital of this case (where it starts and how it falls, or why
   *  new investment earns its cost); null in an answer made before the rule, and where the engine gives none. */
  returnWhy: string | null;
  /** SPEC-0027 §4b, §4m: the engine's line beside the slider of growth (the growth of years 1, 5 and 10 and the average of years 1 to 5)
   *  and the second sentence of its reason; null where the case has no forecast, and in an answer made before the path. */
  growthLine: string | null;
  growthWhy: string | null;
};
export type Far = { last: Num; direction: "above" | "below"; base: Num | null; value: Num | null; tooFar: boolean };
/** One assumption of Base changed alone: what Base uses, what it is changed to and what that figure is, the value of one share it gives,
 *  and how far that is from Base. */
export type GapLine = { id: string; name: string; what: string; unit: string; used: Num; to: Num; value: Num; change: Num; /** The value lies on the other side of the price. */ past: boolean };
/** Only where Base stands far from the price: what explains most of the distance, in the engine's words. */
export type Gap = {
  head: string;
  how: string;
  lines: GapLine[];
  together: string | null;
  overlap: string;
  /** The line on years the owner typed, whose driver is then left out. */
  typed: string | null;
  /** What alone would give the price, or that nothing alone does. */
  reach: string | null;
};
/** §4g, what the price implies: the engine's sentence on the path of growth that would give the price. `ends`: none gives it, so the values at
 *  the two ends of the search stand beside the sentence, each with the average growth of its path; null too where nothing was searched. */
export type Implied = { sentence: string; ends: { low: Num; high: Num; atLow: Num | null; atHigh: Num | null } | null };
/** §4g, Base's value for five costs of capital (rows) and five rates of growth for ever (columns). A cell without a value says why. */
export type Cell = { value: Num | null; reason: string | null; nearest: boolean };
export type Table = { costs: Num[]; growths: Num[]; rows: Cell[][] };
/** The sentence beside a number of a case that lies outside what two in three similar companies did; nothing where it lies inside. */
export type Outside = Partial<Record<"growth" | "margin", string>>;
export type Valuation = {
  kind: { name: string; recommended: string | null; sentence: string };
  /** What is missing, with the reason the rules give. */
  missing: string[];
  price: Num | null;
  /** The day of the close, in words. */
  priceDay: string | null;
  /** There is no price, and the daily update can bring one: the ticker has a series of closes in US dollars (the route says so). */
  priceComes: boolean;
  /** null: no method of this stage fits the company, and `refusals` says why; or there is nothing to start from (`noFigures`). */
  cases: Record<Case, CaseAnswer> | null;
  /** A figure the forecast starts from is not stored: there is no input to show or to set, and `missing` says what is missing. */
  noFigures: boolean;
  /** The cost of capital, one for all three cases, from the first case that has it: what its parts give (the suggestion of the fourth
   *  slider), what follows from them, the one in use, and the engine's sentence when it is set directly. */
  cost: { parts: Num | null; beta: Num | null; equity: Num | null; used: Num | null; line: string | null };
  reasons: Reason[];
  /** For each case, the inputs whose value in use is a stand-in for the company's own figures: the mark at the result. A figure he set is not in it. */
  weak: Record<Case, Weak[]>;
  /** SPEC-0027 §4e, REQ-2736, REQ-2737: what two in three similar companies did, and the sentence beside a growth or a margin of a case that
   *  lies outside it. null: a company without a valuation, or an answer made before the line existed. */
  alike: { line: string; outside: Record<Case, Outside> } | null;
  refusals: Line[];
  warnings: Line[];
  order: string | null;
  /** REQ-2735: the engine's one sentence on what the range from Bear to Bull is worth; null where it says none (and in an answer made before it). */
  range: string | null;
  /** REQ-2758: the engine's one line for a company that has grown steadily; null for every other. It changes no value. */
  steady: string | null;
  /** Under the three values: Base if new capital kept earning what it earns in the last forecast year, or why that is not made. `base`:
   *  Base has a value. */
  keeps: { base: boolean; sentence: string | null; reason: string | null } | null;
  gap: Gap | null;
  implied: Implied | null;
  table: Table | null;
  /** SPEC-0027 §4g: the lines under the sensitivity table, in the engine's and the rules' own words: the premium under our own rules
   *  (REQ-2731), then the margin half way to the newest year (REQ-2734). Neither is a rule, and no figure of the page reads them.
   *  Empty in an answer made before they existed. */
  under: string[];
  asIf: { /** The sentence on a last year's sales to capital far from the median. */ sales: string | null; base: Num | null; growth: Far | null; margin: Far | null; both: Num | null; /** Base's growth, which the sentence names, stands at the rule's limit. */ cut: boolean };
};

export class Unreadable extends Error {}
type Rec = Record<string, unknown>;
const wrong = (where: string): never => {
  throw new Unreadable(where);
};
const rec = (raw: unknown, where: string): Rec => (typeof raw === "object" && raw !== null && !Array.isArray(raw) ? (raw as Rec) : wrong(where));
const arr = (raw: unknown, where: string): unknown[] => (Array.isArray(raw) ? raw : wrong(where));
const str = (raw: unknown, where: string): string => (typeof raw === "string" ? raw : wrong(where));
const yes = (raw: unknown, where: string): boolean => (typeof raw === "boolean" ? raw : wrong(where));
/** A field that may be empty; one that is not there at all is a wrong shape. */
const maybe = <T>(raw: unknown, where: string, read: (raw: unknown, where: string) => T): T | null => (raw === null ? null : raw === undefined ? wrong(where) : read(raw, where));

const EXACT = /^-?\d+(\.\d+)?(E[+-]?\d{1,3})?$/;
const TEXT = /^[+\u2212]?\d{1,3}(,\d{3})*(\.\d+)?$/;
/** A number as whole digits and the count of those behind the point; a count below zero stands for noughts before it. */
function digitsOf(text: string): { whole: bigint; behind: bigint } {
  const [digits, power = "0"] = text.replace(/^\+|,/g, "").replace("\u2212", "-").split("E");
  const [before, after = ""] = digits.split(".");
  return { whole: BigInt(before + after), behind: BigInt(after.length) - BigInt(power) };
}
/** The text is the exact number rounded to the digits shown: no further from it than half of the last one. */
function oneNumber(exact: string, text: string): boolean {
  const [a, b] = [digitsOf(exact), digitsOf(text)];
  const behind = a.behind > b.behind ? a.behind : b.behind;
  const at = (whole: bigint, its: bigint) => whole * BigInt(10) ** (behind - its);
  const far = at(a.whole, a.behind) - at(b.whole, b.behind);
  return BigInt(2) * (far < 0 ? -far : far) <= at(BigInt(1), b.behind);
}
function num(raw: unknown, where: string): Num {
  const { exact, text } = rec(raw, where);
  if (typeof exact !== "string" || typeof text !== "string" || !EXACT.test(exact) || !TEXT.test(text)) return wrong(where);
  // the two must be one number: a minus on one side only, or a text of another number, is no answer
  if ((text.startsWith("\u2212") && !exact.startsWith("-")) || !oneNumber(exact, text)) return wrong(where);
  return { exact, text };
}
/** A difference in dollars: its text is that of the two figures as they are shown, so that a reader who subtracts them finds it. */
function between(raw: unknown, where: string, of: Num, from: Num): Num {
  const { exact, text } = rec(raw, where);
  if (typeof exact !== "string" || typeof text !== "string" || !EXACT.test(exact) || !TEXT.test(text)) return wrong(where);
  const [all, less, more] = [of, from, { text }].map((one) => digitsOf(one.text));
  if (all.behind !== less.behind || all.behind !== more.behind || all.whole - less.whole !== more.whole) return wrong(where);
  return { exact, text };
}
const worth = (raw: unknown, where: string): Num | string => (typeof raw === "string" ? raw : num(raw, where));

function line(raw: unknown, where: string): Line {
  const one = rec(raw, where);
  return { id: str(one.id, where), case: str(one.case, where), sentence: str(one.sentence, where) };
}

function input(raw: unknown, where: string): Input {
  const one = rec(raw, where);
  const origin = ORIGINS.find((known) => known === one.origin) ?? wrong(`${where}.origin`);
  return { suggestion: maybe(one.suggestion, where, worth), used: maybe(one.used, where, worth), origin };
}

/** What the sliders and the list of assumptions cannot be drawn without. */
const NEEDED = [...DRIVERS, ...SHARED];

function oneCase(raw: unknown, name: Case, price: Num | null): CaseAnswer {
  const one = rec(raw, name);
  if (one.name !== name) wrong(`${name}.name`);
  const inputs = Object.fromEntries(Object.entries(rec(one.inputs, `${name}.inputs`)).map(([id, row]) => [id, input(row, `${name}.${id}`)]));
  if (NEEDED.some((id) => !(id in inputs))) wrong(`${name}.inputs`);
  const onPriceDay = maybe(one.per_share_price_day, `${name}.per_share_price_day`, num);
  const onBalanceDay = maybe(one.per_share_balance_day, `${name}.per_share_balance_day`, num);
  const difference = maybe(one.difference, `${name}.difference`, num);
  if (difference && !(price && onPriceDay)) wrong(`${name}.difference`);
  return {
    value: onPriceDay ?? onBalanceDay,
    day: onPriceDay ? "price" : onBalanceDay ? "balance sheet" : null,
    difference,
    inputs,
    returnWhy: one.return_rule === undefined || one.return_rule === null ? null : str(rec(one.return_rule, `${name}.return_rule`).sentence, `${name}.return_rule`),
    growthLine: one.growth_line === undefined ? null : maybe(one.growth_line, `${name}.growth_line`, str),
    growthWhy: one.growth_why === undefined ? null : maybe(one.growth_why, `${name}.growth_why`, str),
  };
}

const NO_COST = { cost_of_capital: null };
/** One case of a company with nothing to start from: no inputs, so no value either. */
const isBare = (raw: unknown, name: Case): boolean => {
  const one = rec(raw, name);
  return one.name === name && one.inputs === null && one.per_share_price_day === null && one.per_share_balance_day === null;
};

function costOf(cases: Rec): Valuation["cost"] {
  const all = CASES.map((name) => maybe(rec(cases[name], name).cost_of_capital, `${name}.cost_of_capital`, rec)).filter((one) => one !== null);
  const first = <T>(key: string, read: (raw: unknown, where: string) => T) => all.map((one) => maybe(one[key], `cost_of_capital.${key}`, read)).find((one) => one !== null) ?? null;
  return { parts: first("wacc_parts", num), beta: first("beta", num), equity: first("cost_of_equity", num), used: first("wacc", num), line: first("line", str) };
}

function far(raw: unknown, where: string): Far {
  const one = rec(raw, where);
  const direction = one.direction === "above" || one.direction === "below" ? one.direction : wrong(`${where}.direction`);
  return { last: num(one.last, where), direction, base: maybe(one.rule_base, where, num), value: maybe(one.value, where, num), tooFar: yes(one.too_far, where) };
}

/** The limit cuts the outer case first. Base stands at it too when that case was cut and Base is the very same number. */
function atLimit(raw: unknown, cut: unknown[]): boolean {
  if (raw === null) return false;
  const { direction, rule_base: base, ...one } = rec(raw, "as_if.growth");
  const outer = direction === "above" ? "bull" : "bear";
  const limit = one[`rule_${outer}`];
  return cut.includes(outer) && base !== null && limit !== null && num(base, "as_if.growth").exact === num(limit, "as_if.growth").exact;
}

function keepsOf(raw: unknown): Valuation["keeps"] {
  if (raw === null) return null;
  const one = rec(raw, "keeps_return");
  const [value, base] = [maybe(one.value, "keeps_return.value", num), maybe(one.base, "keeps_return.base", num)];
  const [sentence, reason] = [maybe(one.sentence, "keeps_return.sentence", str), maybe(one.reason, "keeps_return.reason", str)];
  // a figure comes with its sentence, and no figure with its reason
  if ((value === null) !== (sentence === null) || (sentence === null) === (reason === null)) return wrong("keeps_return");
  return { base: base !== null, sentence, reason };
}

const MOST_LINES = 3;
function gapOf(raw: unknown): Gap | null {
  if (raw === null) return null;
  const one = rec(raw, "gap");
  const base = num(one.base, "gap.base");
  const reach = rec(one.reach, "gap.reach");
  const lines = arr(one.lines, "gap.lines").map((line) => {
    const { id, name, what, unit, used, changed_to, value: gives, dollars, past } = rec(line, "gap.lines");
    const value = num(gives, "gap.lines");
    return { id: str(id, "gap.lines"), name: str(name, "gap.lines"), what: str(what, "gap.lines"), unit: str(unit, "gap.lines"), used: num(used, "gap.lines"), to: num(changed_to, "gap.lines"), value, change: between(dollars, "gap.lines", value, base), past: yes(past, "gap.lines") };
  });
  if (lines.length > MOST_LINES) return wrong("gap.lines");
  return {
    head: str(one.head, "gap.head"),
    how: str(one.how, "gap.how"),
    lines,
    together: maybe(one.together_line, "gap.together_line", str),
    overlap: str(one.overlap, "gap.overlap"),
    typed: maybe(one.typed, "gap.typed", str),
    reach: maybe(reach.sentence, "gap.reach", str),
  };
}

function impliedOf(raw: unknown): Implied | null {
  if (raw === null) return null;
  const one = rec(raw, "implied");
  const [outcome, sentence] = [str(one.outcome, "implied"), maybe(one.sentence, "implied", str)];
  if (outcome === "not asked") return wrong("implied"); // the site always asks for it
  if (sentence === null || outcome === "no stored price") return null; // the line on the close says that already
  const ends = outcome === "none" && one.low !== null ? { low: num(one.low, "implied"), high: num(one.high, "implied"), atLow: maybe(one.value_at_low, "implied", num), atHigh: maybe(one.value_at_high, "implied", num) } : null;
  return { sentence, ends };
}

const STEPS = 5;
function tableOf(raw: unknown): Table | null {
  if (raw === null) return null;
  const one = rec(raw, "sensitivity");
  const [costs, growths] = [one.costs_of_capital, one.growth_rates].map((all) => arr(all, "sensitivity").map((each) => num(each, "sensitivity")));
  const rows = arr(one.rows, "sensitivity").map((row) =>
    arr(row, "sensitivity").map((raw): Cell => {
      const cell = rec(raw, "sensitivity");
      const [value, reason] = [maybe(cell.value, "sensitivity", num), maybe(cell.reason, "sensitivity", str)];
      if ((value === null) === (reason === null)) return wrong("sensitivity"); // a value, or the reason why there is none
      return { value, reason, nearest: yes(cell.nearest_the_price, "sensitivity") };
    }),
  );
  if ([costs, growths, rows, ...rows].some((all) => all.length !== STEPS) || rows.flat().filter((cell) => cell.nearest).length > 1) return wrong("sensitivity");
  return { costs, growths, rows };
}

/** The marks at the result, by case; an answer made before they existed has none. */
function alikeOf(raw: unknown): Valuation["alike"] {
  if (raw === undefined || raw === null) return null;
  const { line, outside } = rec(raw, "two_in_three");
  const all = rec(outside, "two_in_three.outside");
  const of = (name: Case): Outside => {
    const one = rec(all[name], "two_in_three.outside");
    return Object.fromEntries((["growth", "margin"] as const).flatMap((id) => (one[id] === undefined ? [] : [[id, str(one[id], "two_in_three.outside")]])));
  };
  return { line: str(line, "two_in_three"), outside: { bear: of("bear"), base: of("base"), bull: of("bull") } };
}
function weakOf(raw: unknown): Record<Case, Weak[]> {
  const all = raw === undefined || raw === null ? {} : rec(raw, "weak");
  const of = (name: Case): Weak[] => (all[name] === undefined ? [] : arr(all[name], "weak").map((raw) => { const one = rec(raw, "weak"); return { id: str(one.id, "weak"), sentence: str(one.sentence, "weak") }; }));
  return { bear: of("bear"), base: of("base"), bull: of("bull") };
}

/** The site's answer: the kind of company and what the rules say of its inputs, and the engine's own answer (ingest/valuation/model.py, to_plain). */
export function readValuation(raw: unknown): Valuation {
  const all = rec(raw, "answer");
  const kind = rec(all.kind, "kind");
  const answer = rec(all.answer, "answer");
  const price = maybe(answer.price, "price", num);
  const named = rec(answer.cases, "cases");
  const refusals = arr(answer.refusals, "refusals").map((one) => line(one, "refusals"));
  const none = Object.keys(named).length === 0;
  if (none ? !refusals.length : Object.keys(named).sort().join() !== [...CASES].sort().join()) wrong("cases");
  const noFigures = !none && refusals.length > 0 && CASES.every((name) => isBare(named[name], name));
  const notes = arr(answer.notes, "notes").map((note) => {
    const { id, text } = rec(note, "notes");
    return { id: str(id, "notes"), case: "all three", sentence: str(text, "notes") };
  });
  const asIf = maybe(answer.as_if, "as_if", rec);
  const sales = asIf && maybe(asIf.sales_to_capital, "as_if.sales_to_capital", rec);
  const order = maybe(answer.order, "order", rec);
  return {
    kind: { name: str(kind.name, "kind"), recommended: maybe(kind.recommended, "kind", str), sentence: str(kind.sentence, "kind") },
    missing: arr(all.missing, "missing").map((one) => str(one, "missing")),
    price,
    priceDay: maybe(all.price_day, "price_day", str),
    priceComes: all.price_comes === true,
    cases: none || noFigures ? null : { bear: oneCase(named.bear, "bear", price), base: oneCase(named.base, "base", price), bull: oneCase(named.bull, "bull", price) },
    noFigures,
    cost: costOf(none ? { bear: NO_COST, base: NO_COST, bull: NO_COST } : named),
    reasons: arr(all.suggestions, "suggestions").map((raw) => {
      const one = rec(raw, "suggestions");
      return { id: str(one.id, "suggestions"), case: str(one.case, "suggestions"), why: str(one.why, "suggestions"), source: maybe(one.source, "suggestions", str), date: maybe(one.date, "suggestions", str), weak: one.weak === undefined ? null : str(one.weak, "suggestions") };
    }),
    weak: weakOf(all.weak),
    alike: alikeOf(all.two_in_three),
    refusals,
    warnings: [...notes, ...arr(answer.warnings, "warnings").map((one) => line(one, "warnings"))],
    order: order && str(order.line, "order"),
    range: answer.range_line === undefined ? null : maybe(answer.range_line, "range_line", str),
    steady: answer.steady_line === undefined ? null : maybe(answer.steady_line, "steady_line", str),
    keeps: keepsOf(maybe(answer.keeps_return, "keeps_return", rec)),
    gap: gapOf(maybe(answer.gap, "gap", rec)),
    implied: impliedOf(maybe(answer.implied, "implied", rec)),
    table: tableOf(maybe(answer.sensitivity, "sensitivity", rec)),
    under: [all.premium_line, answer.margin_line].flatMap((one) => (typeof one === "string" ? [one] : [])),
    asIf: {
      sales: sales && str(sales.sentence, "as_if.sales_to_capital"),
      base: asIf && maybe(asIf.base, "as_if", num),
      growth: asIf && maybe(asIf.growth, "as_if.growth", far),
      margin: asIf && maybe(asIf.margin, "as_if.margin", far),
      both: asIf && maybe(asIf.both, "as_if.both", num),
      cut: atLimit(asIf && asIf.growth, arr(all.growth_cut_cases, "growth_cut_cases")),
    },
  };
}

// ------------------------------------------------------------------------------------------------ the valuation lab (D-772)
/** The parts of the lab a request may ask for (ingest/valuation/lab.py). "views" is light; the other two are asked for alone. */
export const LAB_PARTS = ["views", "one_at_a_time", "growth_by_margin"] as const;
export type LabPart = (typeof LAB_PARTS)[number];
export const readLabParts = (raw: unknown): LabPart[] | null =>
  Array.isArray(raw) && raw.length > 0 && raw.every((one) => LAB_PARTS.some((known) => known === one)) ? LAB_PARTS.filter((known) => raw.includes(known)) : null;

type Origin = string;
/** One part of the value of one share, in dollars a share on the day of the value; the parts add up to `value`. */
export type WalkPart = { id: string; amount: Num; per_share: Num };
export type Walk = { day: "price" | "balance sheet"; timing: string; years_first: [number, number]; years_later: [number, number]; parts: WalkPart[]; sum: Num; value: Num; /** The value as shown less the parts as shown: a cent or two. */ rounding: Num };
export type ForecastYear = {
  year: number; revenue: Num; growth: Num; growth_origin: Origin; margin: Num; margin_origin: Origin; operating_profit: Num; /** Revenue less operating profit; an answer from before the engine wrote it has none. */ operating_costs?: Num | null; tax_rate: Num; tax: Num; nopat: Num;
  sales_to_capital: Num; sales_to_capital_origin: Origin; reinvestment: Num; free_cash_flow: Num; invested_capital: Num; return_on_capital: Num | null; return_on_capital_reason: string | null;
};
/** A step of the cost of capital: its value and the ids of the steps its formula takes. An input carries where it comes from. */
export type CostStep = { id: string; value: Num | string | null; operands: string[]; origin: Origin; source: string | null; date: string | null };
export type CostOfCapital = { direct: boolean; line: string | null; carried_at: Num | null; steps: CostStep[] };
export type BridgeLine = { step: number; id: string; sign: string; amount: Num | null; origin: Origin };
export type Discounting = {
  timing: string;
  years: { year: number; free_cash_flow: Num; factor: Num; present_value: Num }[];
  years_sum: Num;
  terminal: Record<"operating_profit_last_year" | "growth_forever" | "tax_rate" | "nopat" | "return_new_capital" | "reinvestment" | "free_cash_flow" | "cost_of_capital" | "value" | "factor" | "present_value" | "share", Num> & { reinvestment_rate: Num | null; /** §4d, rule A: the return above is only the start, and the value is a sum of years. Absent in an answer made before the rule. */ fall?: { start: Num; after_5_years: Num; after_10_years: Num; years_summed: number } | null };
  operating_assets: Num; bridge: BridgeLine[]; equity: Num; shares: Num | null; per_share_balance_day: Num | null;
  carry: { rate: Num; days: number; factor: Num; per_share_price_day: Num } | null;
};
export type LabCase = { summary: Walk | null; forecast: { years: ForecastYear[] } | null; cost_of_capital: CostOfCapital | null; discounting: Discounting | null };
export type Scenario = {
  assumptions: Record<string, { used: Num | string | null; suggestion: Num | string | null; origin: Origin }>;
  value: Num | null; at_suggestions: Num | null; difference: Num | null; cost_of_capital: Num | null; operating_assets: Num | null; equity: Num | null; terminal_share: Num | null; refusals: Line[];
};
/** One bar of the football field: a range with its middle, or the reason why there is none. Nothing is averaged. */
export type Bar = { id: string; kind: "method" | "orientation"; low: Num | null; middle: Num | null; high: Num | null; how: string; independent_of_dcf: boolean; reason: string | null; figures: Record<string, unknown> };
/** A cell of history: null with its reason under the same name and "_reason". */
export type HistoryYear = { fiscal_year: number; end: string } & Record<string, Num | string | number | null>;
export type LabViews = {
  return_on_capital_basis: { name: string; said: string };
  cases: Partial<Record<Case, LabCase>>;
  scenarios: { cases: Partial<Record<Case, Scenario>>; mine: { changes: unknown[]; together: unknown; line: string | null } | null };
  football_field: Bar[];
  history: { years: HistoryYear[]; free_cash_flow_said: string };
};
export type MovedEnd = { to: Num | null; value: Num | null; dollars: Num | null; reason: string | null };
export type OneAtATime = { base: Num; lines: { id: string; unit: string; used: Num | null; moved_to: string; low: MovedEnd; high: MovedEnd }[] };
export type GrowthByMargin = { reason: string | null; growth_rates: Num[]; margins: Num[]; step: Num; rows: { growth: Num; margin: Num; value: Num | null; reason: string | null }[][] };
export type Lab = { parts: LabPart[]; views?: LabViews; one_at_a_time?: OneAtATime | null; growth_by_margin?: GrowthByMargin | null };

/** A difference in dollars between two figures: its text is that of the two as they are shown, so it may stand a cent beside its exact value. */
const APART = ["dollars", "apart"];
/** Every number anywhere in the lab is the engine's pair of exact value and text, and one number. */
function everyNumber(raw: unknown, where: string, loose = false): void {
  if (Array.isArray(raw)) return raw.forEach((one, at) => everyNumber(one, `${where}.${at}`));
  if (typeof raw !== "object" || raw === null) return;
  if ("exact" in raw || "text" in raw) {
    const { exact, text } = raw as Rec;
    if (!loose) return void num(raw, where);
    if (typeof exact !== "string" || typeof text !== "string" || !EXACT.test(exact) || !TEXT.test(text)) wrong(where);
    return;
  }
  for (const [name, value] of Object.entries(raw)) everyNumber(value, `${where}.${name}`, APART.includes(name));
}
/** A value, or the reason why there is none: never both, never neither. */
const oneOfTwo = (value: unknown, reason: unknown, where: string): void => {
  if ((value === null) === (reason === null) || (reason !== null && typeof reason !== "string")) wrong(where);
};

/** The lab beside the answer, read strictly: the shape of each part, every number, a bar and a cell with a value or its reason. The page
 *  shows the texts and calculates nothing. */
export function readLab(raw: unknown): Lab {
  const lab = rec(raw, "lab");
  const parts = readLabParts(lab.parts) ?? wrong("lab.parts");
  everyNumber(lab, "lab");
  if (parts.some((part) => !(part in lab)) || Object.keys(lab).some((name) => name !== "parts" && !parts.some((part) => part === name))) wrong("lab.parts");
  if (parts.includes("views")) {
    const views = rec(lab.views, "lab.views");
    str(rec(views.return_on_capital_basis, "lab.views.return_on_capital_basis").name, "lab.views.return_on_capital_basis");
    for (const [name, one] of Object.entries(rec(views.cases, "lab.views.cases"))) {
      if (!CASES.some((known) => known === name)) wrong("lab.views.cases");
      const { summary, forecast, cost_of_capital: cost, discounting } = rec(one, `lab.views.cases.${name}`);
      if (summary !== null) arr(rec(summary, `${name}.summary`).parts, `${name}.summary.parts`).forEach((part) => str(rec(part, `${name}.summary.parts`).id, `${name}.summary.parts`));
      if (forecast !== null)
        arr(rec(forecast, `${name}.forecast`).years, `${name}.forecast.years`).forEach((year) => oneOfTwo(rec(year, `${name}.forecast`).return_on_capital, rec(year, `${name}.forecast`).return_on_capital_reason, `${name}.forecast.return_on_capital`));
      if (cost !== null) arr(rec(cost, `${name}.cost_of_capital`).steps, `${name}.cost_of_capital.steps`).forEach((step) => arr(rec(step, `${name}.cost_of_capital.steps`).operands, `${name}.cost_of_capital.steps`));
      if (discounting !== null) arr(rec(discounting, `${name}.discounting`).years, `${name}.discounting.years`);
    }
    rec(rec(views.scenarios, "lab.views.scenarios").cases, "lab.views.scenarios.cases");
    arr(rec(views.history, "lab.views.history").years, "lab.views.history.years");
    for (const one of arr(views.football_field, "lab.views.football_field")) {
      const bar = rec(one, "lab.views.football_field");
      str(bar.id, "football_field.id");
      str(bar.how, "football_field.how");
      yes(bar.independent_of_dcf, "football_field.independent_of_dcf");
      rec(bar.figures, "football_field.figures");
      if (bar.kind !== "method" && bar.kind !== "orientation") wrong("football_field.kind");
      oneOfTwo(bar.low, bar.reason, "football_field.low");
      if ((bar.low === null) !== (bar.high === null) || (bar.low === null) !== (bar.middle === null)) wrong("football_field.range");
    }
  }
  const one = maybe(lab.one_at_a_time ?? null, "lab.one_at_a_time", rec);
  for (const each of one ? arr(one.lines, "lab.one_at_a_time.lines") : []) {
    const line = rec(each, "lab.one_at_a_time.lines");
    str(line.id, "lab.one_at_a_time.lines");
    for (const end of [rec(line.low, "lab.one_at_a_time.low"), rec(line.high, "lab.one_at_a_time.high")]) oneOfTwo(end.value, end.reason, "lab.one_at_a_time.value");
  }
  const table = maybe(lab.growth_by_margin ?? null, "lab.growth_by_margin", rec);
  if (table) {
    const rows = arr(table.rows, "lab.growth_by_margin.rows").map((row) => arr(row, "lab.growth_by_margin.rows"));
    const whole = [rows, ...rows, arr(table.growth_rates, "lab.growth_by_margin"), arr(table.margins, "lab.growth_by_margin")].every((all) => all.length === STEPS);
    if (table.reason === null ? !whole : typeof table.reason !== "string" || rows.length > 0) wrong("lab.growth_by_margin");
    rows.flat().forEach((cell) => oneOfTwo(rec(cell, "lab.growth_by_margin.rows").value, rec(cell, "lab.growth_by_margin.rows").reason, "lab.growth_by_margin.rows"));
  }
  return lab as unknown as Lab;
}

export const VALUATION_PATH = "/api/companies/valuation";
/** Longer than the site's server waits for the calculation, so that its own words arrive. */
const PATIENCE_MS = 15_000;
export type Asked = { ok: true; valuation: Valuation } | { ok: false; why: string };

/** One calculation for this company with the owner's values. Never throws; an interrupted one answers nobody. */
export async function askValuation(company: string, mine: Mine, stop: AbortSignal): Promise<Asked> {
  let answer: Response;
  let sent: unknown;
  try {
    answer = await fetch(VALUATION_PATH, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ company, mine }), cache: "no-store", signal: AbortSignal.any([stop, AbortSignal.timeout(PATIENCE_MS)]) });
    sent = await answer.json();
  } catch {
    return { ok: false, why: "the site did not answer" };
  }
  if (!answer.ok) {
    const said = typeof sent === "object" && sent !== null && "error" in sent ? sent.error : null;
    return { ok: false, why: typeof said === "string" ? said : "the site did not answer" };
  }
  try {
    return { ok: true, valuation: readValuation(sent) };
  } catch {
    return { ok: false, why: "the answer was not in the expected form" };
  }
}
