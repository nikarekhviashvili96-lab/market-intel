// The valuation as the page knows it (SPEC-0027 REQ-2702, REQ-2703; ADR-0120): one function asks the site for a calculation and reads
// the answer strictly. Every number is the engine's own pair of exact value and text; the text is what is shown, and nothing here
// makes, changes or rounds a number. An answer of another shape is an error in words, never a number. Nothing is kept.

export const CASES = ["bear", "base", "bull"] as const;
export type Case = (typeof CASES)[number];
export const DRIVERS = ["growth", "margin", "sales_to_capital"] as const;
export type Driver = (typeof DRIVERS)[number];

/** The owner's own values, in the form the engine takes them (SPEC-0027 §4m): numbers as text, so that they stay exact. */
export type Mine = { shared?: { wacc_direct?: string } } & { [C in Case]?: { [D in Driver]?: string } };

export type Num = { exact: string; text: string };
export type Line = { id: string; case: string; sentence: string };
const ORIGINS = ["suggestion", "mine", "follows", "not used", "not counted", "missing"] as const;
export type Input = { suggestion: Num | string | null; used: Num | string | null; origin: (typeof ORIGINS)[number]; source: string | null; date: string | null };
export type CaseAnswer = {
  /** The value of one share under these assumptions; null: there is none, and a refusal says why. */
  value: Num | null;
  /** The day it is of: the price's, or the balance sheet's where there is no price. */
  day: "price" | "balance sheet" | null;
  difference: Num | null;
  inputs: Record<string, Input>;
  wacc: Num | null;
  /** What the parts of the cost of capital give: the suggestion of the fourth slider. */
  waccParts: Num | null;
};
export type Far = { last: Num; direction: "above" | "below"; base: Num | null; value: Num | null; tooFar: boolean };
export type Valuation = {
  kind: { name: string; recommended: string | null; sentence: string };
  /** What is missing, with the reason the rules give. */
  missing: string[];
  price: Num | null;
  /** The day of the close, in words. */
  priceDay: string | null;
  /** null: no method of this stage fits the company, and `refusals` says why. */
  cases: Record<Case, CaseAnswer> | null;
  refusals: Line[];
  warnings: Line[];
  order: string | null;
  asIf: { base: Num | null; growth: Far | null; margin: Far | null; both: Num | null; /** Base's growth, which the sentence names, stands at the rule's limit. */ cut: boolean };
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

const EXACT = /^-?\d+(\.\d+)?(E[+-]?\d+)?$/;
const TEXT = /^[+\u2212]?\d{1,3}(,\d{3})*(\.\d+)?$/;
function num(raw: unknown, where: string): Num {
  const { exact, text } = rec(raw, where);
  if (typeof exact !== "string" || typeof text !== "string" || !EXACT.test(exact) || !TEXT.test(text)) return wrong(where);
  // the two must be one number: a minus on one side only, or a text of another number, is no answer
  if (text.startsWith("\u2212") && !exact.startsWith("-")) return wrong(where);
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
  return { suggestion: maybe(one.suggestion, where, worth), used: maybe(one.used, where, worth), origin, source: maybe(one.source, where, str), date: maybe(one.date, where, str) };
}

/** What a slider cannot be drawn without. */
const NEEDED = [...DRIVERS, "wacc_direct"];

function oneCase(raw: unknown, name: Case, price: Num | null): CaseAnswer {
  const one = rec(raw, name);
  if (one.name !== name) wrong(`${name}.name`);
  const inputs = one.inputs === null ? {} : Object.fromEntries(Object.entries(rec(one.inputs, `${name}.inputs`)).map(([id, row]) => [id, input(row, `${name}.${id}`)]));
  if (NEEDED.some((id) => !(id in inputs))) wrong(`${name}.inputs`);
  const cost = maybe(one.cost_of_capital, `${name}.cost_of_capital`, rec);
  const onPriceDay = maybe(one.per_share_price_day, `${name}.per_share_price_day`, num);
  const onBalanceDay = maybe(one.per_share_balance_day, `${name}.per_share_balance_day`, num);
  const difference = maybe(one.difference, `${name}.difference`, num);
  if (difference && !(price && onPriceDay)) wrong(`${name}.difference`);
  return {
    value: onPriceDay ?? onBalanceDay,
    day: onPriceDay ? "price" : onBalanceDay ? "balance sheet" : null,
    difference,
    inputs,
    wacc: cost && maybe(cost.wacc, `${name}.wacc`, num),
    waccParts: cost && maybe(cost.wacc_parts, `${name}.wacc_parts`, num),
  };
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
  const notes = arr(answer.notes, "notes").map((note) => {
    const { id, text } = rec(note, "notes");
    return { id: str(id, "notes"), case: "all three", sentence: str(text, "notes") };
  });
  const asIf = maybe(answer.as_if, "as_if", rec);
  const order = maybe(answer.order, "order", rec);
  return {
    kind: { name: str(kind.name, "kind"), recommended: maybe(kind.recommended, "kind", str), sentence: str(kind.sentence, "kind") },
    missing: arr(all.missing, "missing").map((one) => str(one, "missing")),
    price,
    priceDay: maybe(all.price_day, "price_day", str),
    cases: none ? null : { bear: oneCase(named.bear, "bear", price), base: oneCase(named.base, "base", price), bull: oneCase(named.bull, "bull", price) },
    refusals,
    warnings: [...notes, ...arr(answer.warnings, "warnings").map((one) => line(one, "warnings"))],
    order: order && str(order.line, "order"),
    asIf: {
      base: asIf && maybe(asIf.base, "as_if", num),
      growth: asIf && maybe(asIf.growth, "as_if.growth", far),
      margin: asIf && maybe(asIf.margin, "as_if.margin", far),
      both: asIf && maybe(asIf.both, "as_if.both", num),
      cut: atLimit(asIf && asIf.growth, arr(all.growth_cut_cases, "growth_cut_cases")),
    },
  };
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
