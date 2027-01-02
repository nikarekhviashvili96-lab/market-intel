// Every sentence and name the valuation block writes itself, in one place (SPEC-0027 REQ-2716, REQ-2717, §4a, §4l). A figure in a sentence
// is the engine's text in its slot; no number is made, changed or rounded here. What the rules and the engine say of a company comes
// with their answer. The words of advice of REQ-2717 are in none of it (tests/companies-valuation.test.tsx).
import type { Slider } from "./valuation-address";
import type { Case, Far, Field, Line, Num, Valuation } from "./valuation";

export const CASE_NAMES: Record<Case, string> = { bear: "Bear", base: "Base", bull: "Bull" };

export const SLIDER_NAMES: Record<Slider, { name: string; about: string; unit: string; said: string }> = {
  growth: { name: "Revenue growth at the start", about: "a year; each year moves it toward the growth for ever", unit: "%", said: "percent a year" },
  margin: { name: "Operating margin reached", about: "in year 5", unit: "%", said: "percent of revenue" },
  sales_to_capital: { name: "Sales to capital", about: "revenue for each new dollar of capital", unit: "\u00d7", said: "times" },
  wacc_direct: { name: "Cost of capital", about: "a year, for all three cases", unit: "%", said: "percent a year" },
};

/** Every input of §4m's table with the name of the page, its unit and the unit as it is read aloud. */
const RATE = { unit: "%", said: "percent a year" };
const SHARE = { unit: "%", said: "percent" };
const MONEY = { unit: "million", said: "million dollars" };
export const FIELD_NAMES: Record<Field, { name: string; unit: string; said: string }> = {
  ...SLIDER_NAMES,
  risk_free: { name: "Risk-free rate", ...RATE },
  beta_unlevered: { name: "Beta without debt", unit: "", said: "a number" },
  relever_debt_weight: { name: "Debt weight that puts debt back into beta", ...SHARE },
  equity_premium: { name: "Equity risk premium", ...RATE },
  debt_spread: { name: "Spread of the cost of debt", ...RATE },
  cost_of_debt: { name: "Cost of debt before tax", ...RATE },
  tax_capital: { name: "Tax rate in the cost of capital", ...SHARE },
  debt_weight: { name: "Weight of debt", ...SHARE },
  equity_weight: { name: "Weight of equity", ...SHARE },
  tax_start: { name: "Tax rate on profit, year 1", ...SHARE },
  tax_end: { name: "Tax rate on profit, year 10 and after", ...SHARE },
  growth_forever: { name: "Growth for ever, after year 10", ...RATE },
  return_new_capital: { name: "Return on new capital, after year 10", ...RATE },
  cash: { name: "Cash and short-term investments", ...MONEY },
  long_term_investments: { name: "Long-term investments", ...MONEY },
  debt: { name: "Borrowings", ...MONEY },
  pension_deficit: { name: "Pension and other retirement deficits", ...MONEY },
  preferred_shares: { name: "Preferred shares", ...MONEY },
  minority_interests: { name: "Non-controlling interests", ...MONEY },
  share_count: { name: "Diluted shares", unit: "million", said: "million shares" },
  timing: { name: "When in the year the cash arrives", unit: "", said: "" },
};
/** The list under "Assumptions": the table of §4m in its groups. */
export const GROUPS: { title: string; fields: Field[] }[] = [
  { title: "Forecast", fields: ["growth", "margin", "sales_to_capital", "tax_start", "tax_end", "timing"] },
  { title: "Cost of capital", fields: ["wacc_direct", "risk_free", "beta_unlevered", "relever_debt_weight", "equity_premium", "debt_spread", "cost_of_debt", "tax_capital", "debt_weight", "equity_weight"] },
  { title: "After year 10", fields: ["growth_forever", "return_new_capital"] },
  { title: "From the business to one share", fields: ["cash", "long_term_investments", "debt", "pension_deficit", "preferred_shares", "minority_interests", "share_count"] },
];

/** Why this input is suggested as it is, and where that comes from: the rules' own reason, or for an input that follows from others the
 *  sentence of §4m's table. No slot stays empty. */
export function reasonOf(field: Field, which: Case, { cases, cost, reasons }: Pick<Valuation, "cases" | "cost" | "reasons">): { why: string; source: string } {
  const of = (id: Field) => reasons.find((one) => one.id === id && (one.case === which || one.case === "all"));
  const text = (id: Field) => { const used = cases?.[which].inputs[id].used ?? null; return used === null ? null : unit(used, FIELD_NAMES[id].unit); };
  const from = (...ids: Field[]) => [...new Set(ids.flatMap((id) => { const one = of(id); return one ? [[whole(one.source ?? "").slice(0, -1).replace(/^Source: /, "").replace(/, https:\/\/[^\s,]+/g, ""), one.date].filter(Boolean).join(", ")] : []; }))].join("; ");
  // while the other weight is his, this one is what that leaves, and not what the filing gives
  const origin = cases?.[which].inputs[field].origin;
  if (origin === "follows" && (field === "debt_weight" || field === "equity_weight")) return { why: "100% less the other weight, which you set.", source: "" };
  // no cost of debt: the one of its two parts that is missing says why
  const lacks: Field = cases?.[which].inputs.debt_spread.used === null ? "debt_spread" : "risk_free";
  const own = of(field) ?? (field === "cost_of_debt" && origin === "missing" ? of(lacks) : undefined);
  // a filing the reason names already, with its day, is not said twice
  // a stand-in for the company's own figures says so first, in the owner's sentence; a figure he set himself is no stand-in
  const mark = own?.weak && origin === "suggestion" ? `${own.weak} ` : "";
  const goesOn = field === "growth" ? cases?.[which].growthWhy : null;
  if (own) return { why: `${mark}${whole(own.why)}${goesOn ? ` ${goesOn}` : ""}`, source: [own.source, own.date].every((one) => one === null || own.why.includes(one)) ? "" : from(field) };
  const [rate, weight, parts] = [text("risk_free"), text("debt_weight"), cost.parts?.text];
  const direct = cases?.[which].inputs.wacc_direct.used != null;
  const follows: Partial<Record<Field, [string, Field[]]>> = {
    wacc_direct: [`${direct ? "Without it," : "Not set:"} the cost of capital is calculated from its parts${parts ? `, ${parts}%` : ""}.`, []],
    relever_debt_weight: [`The same debt weight as in the cost of capital${weight ? `, ${weight}` : ""}.`, ["debt_weight"]],
    cost_of_debt: [origin === "mine" ? "Without your value: the risk-free rate plus the spread." : "The risk-free rate plus the spread.", ["risk_free", "debt_spread"]],
    equity_weight: [of("debt_weight")?.why ?? "What the weight of debt leaves of 100%.", ["debt_weight"]],
    growth_forever: [`The lower of the risk-free rate${rate ? ` (${rate})` : ""} and 3%: no company outgrows the economy for ever.${direct ? " The risk-free rate still sets this suggestion, although the parts do not make the cost of capital." : ""}`, ["risk_free"]],
    return_new_capital: [cases?.[which].returnWhy ?? "New investment earns exactly its cost: growth after year 10 adds no value.", []],
    timing: ["Cash comes in through the year, so each year's cash is counted from its middle.", []],
  };
  const [why, ids] = follows[field] ?? ["The rules give no suggestion here.", []];
  return { why: whole(why), source: from(...ids) || (field in follows ? SAY.rule : "") };
}

/** "$131.20", "−$10.49": the engine's text with its sign before the dollar. */
export const dollars = ({ text }: Num): string => (/^[+\u2212]/.test(text) ? `${text[0]}$${text.slice(1)}` : `$${text}`);
export const unit = (one: Num | string, of: string): string => (typeof one === "string" ? one : `${one.text}${/^\w/.test(of) ? " " : ""}${of}`);
export const whole = (sentence: string): string => `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}${/[.!?]$/.test(sentence) ? "" : "."}`;
const list = (items: string[]): string => (items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items.at(-1)}` : items.join(""));
const isCase = (name: string): name is Case => Object.hasOwn(CASE_NAMES, name);

/** Those the block names first when not all are shown: a check that failed, then what the values rest on most. */
const FIRST = ["audit_failed", "preliminary", "short_history", "terminal_on_loss", "margin_below_zero", "margin_year_0", "margin_not_own", "old_price", "price", "no_price", "terminal_value"];
const rank = (id: string) => (FIRST.includes(id) ? FIRST.indexOf(id) : FIRST.length);

/** Said by the engine for each case that has a value, but true of the company: no case is named. */
const LAST_YEAR = "margin_year_0";
/** The warnings as lines, each once: what the rules and the engine both say is one line, and the fuller one stays; a warning of one or
 *  two cases names them. */
export function warningLines({ warnings }: Pick<Valuation, "warnings">): string[] {
  const plain = (text: string) => text.toLowerCase().replace(/\.$/, "");
  const said = new Map<string, Line[]>();
  for (const one of warnings) said.set(plain(one.sentence), [...(said.get(plain(one.sentence)) ?? []), one]);
  const all = [...said].filter(([text]) => ![...said.keys()].some((other) => other !== text && other.startsWith(text)));
  const lines = all.map(([, same]) => {
    const cases = same.map((one) => one.case);
    const of = cases.every(isCase) && !same.some((one) => one.id === LAST_YEAR) ? cases.map((one) => CASE_NAMES[one as Case]) : [];
    return { rank: Math.min(...same.map((one) => rank(one.id))), text: of.length ? `${list(of)}: ${same[0].sentence}` : same[0].sentence };
  });
  return lines.sort((a, b) => a.rank - b.rank).map(({ text }) => whole(text));
}

const NAMED = { growth: "revenue growth", margin: "operating margin" } as const;
const limit = (cut: boolean, far: Far) => (cut ? ` (the rule's ${far.direction === "above" ? "upper" : "lower"} limit)` : "");

/** §4l: the one sentence on a last year far outside the company's own history, in its forms: one driver, both, and too far to carry on. */
export function lastYear({ asIf: { base, growth, margin, both, cut } }: Pick<Valuation, "asIf">): string | null {
  if (growth?.base && margin?.base) {
    const start = `Last year's revenue growth of ${growth.last.text}% and operating margin of ${margin.last.text}% are both far from what the rule takes from this company's own years (${growth.base.text}%${limit(cut, growth)} and ${margin.base.text}%), so the rule brings them back`;
    if (both && base && growth.value && margin.value) return `${start}; if both held, the value would be ${both.text} dollars a share instead of ${base.text} (growth alone ${growth.value.text}, margin alone ${margin.value.text}) \u2014 \u201cas if\u201d figures, not a forecast.`;
    const far = [growth.tooFar ? [`growth of ${growth.last.text}%`] : [], margin.tooFar ? [`a margin of ${margin.last.text}%`] : []].flat();
    return far.length ? `${start}; ${list(far)} ${far.length > 1 ? "are" : "is"} too far from any history to carry forward. This is not a forecast.` : `${start}.`;
  }
  const [driver, far] = growth ? (["growth", growth] as const) : margin ? (["margin", margin] as const) : [null, null];
  if (!driver || !far.base) return null;
  const start = `Last year's ${NAMED[driver]} of ${far.last.text}% is far ${far.direction} the ${far.base.text}% the rule takes from this company's own years${driver === "growth" ? limit(cut, far) : ""}, so the rule brings it back`;
  if (far.tooFar) return `${start}; ${far.last.text}% is too far from any history to carry forward. This is not a forecast.`;
  if (!far.value || !base) return `${start}.`;
  const how = driver === "growth" ? "for five more years" : "in every year from now on";
  return `${start}; if ${far.last.text}% held ${how}, every other assumption unchanged, the value would be ${far.value.text} dollars a share instead of ${base.text} \u2014 an \u201cas if\u201d figure, not a forecast.`;
}

/** The parts of the cost of capital: the fourth slider stands in for all of them (§4m, rule 2). */
const PARTS = ["beta_unlevered", "equity_premium", "debt_spread", "debt_weight", "tax_capital"];
const sliderFor = (id: string): Slider | null => (id === "growth" || id === "margin" || id === "sales_to_capital" ? id : PARTS.includes(id) ? "wacc_direct" : null);

/** Why there is no value, and what the owner can do, one entry for each reason with the cases it is true of. The rules end a reason with
 *  "set the slider" where one can stand in: `todo` names that slider, so the reason does not say it a second time. */
export function noValue({ cases, refusals, missing, price, priceComes }: Pick<Valuation, "cases" | "refusals" | "missing" | "warnings"> & Partial<Pick<Valuation, "price" | "priceComes">>): { why: string; todo: string; /** The slider that gives the value when it is set; null: none does. */ slider: Slider | null; /** The cases this reason leaves without a value, in the order of the page. */ cases: Case[] }[] {
  if (!cases) return [];
  const found = new Map<string, { id: string; sentence: string; cases: Case[] }>();
  for (const { id, case: of, sentence } of refusals) {
    const its = (isCase(of) ? [of] : (Object.keys(cases) as Case[])).filter((one) => cases[one].value === null);
    if (its.length) found.set(sentence, { id, sentence, cases: [...(found.get(sentence)?.cases ?? []), ...its] });
  }
  return [...found.values()].map(({ id, sentence, cases: its }) => {
    const names = list(its.map((one) => CASE_NAMES[one]));
    const slider = sliderFor(id);
    const todo = slider ? `Set \u201c${SLIDER_NAMES[slider].name}\u201d${slider === "wacc_direct" ? "" : ` for ${names}`} below to see a value.` : Object.hasOwn(FIELD_NAMES, id) ? `Set \u201c${FIELD_NAMES[id as Field].name}\u201d under Assumptions to see a value.` : "Nothing stands in for it.";
    // the missing price is the cause, and the daily update can bring one (D-783): one plain sentence with the time of the next update, in place of
    // the part that lacks it. A company without a ticker, or with closes in another currency, keeps the reason below: no update brings its price
    if (price === null && priceComes === true && PRICED.includes(id) && missing.some((one) => one.startsWith(NO_MARKET_VALUE))) return { why: `${SAY.noPriceYet} Until then there is no value for ${names}.`, todo, slider, cases: its };
    return { why: whole(`no value for ${names}: ${(missing.find((one) => one.startsWith(sentence)) ?? sentence).replace(/: set the slider$/, "")}`), todo, slider, cases: its };
  });
}

const inputName = (id: string): string => (Object.hasOwn(FIELD_NAMES, id) ? FIELD_NAMES[id as Field].name : id.replaceAll("_", " "));
const ALL_CASES = Object.keys(CASE_NAMES) as Case[];

/** The mark at the result (the owner, 2027-01-01): each sentence of a stand-in once, with the inputs it is said of. For all three cases
 *  together an input names its cases where they are not all three; for one case (`only`) none is named. */
export function weakLines({ weak }: Pick<Valuation, "weak">, only?: Case): string[] {
  const said = new Map<string, Map<string, Case[]>>();
  for (const name of only ? [only] : ALL_CASES)
    for (const { id, sentence } of weak[name]) {
      const inputs = said.get(sentence) ?? new Map<string, Case[]>();
      said.set(sentence, inputs.set(id, [...(inputs.get(id) ?? []), name]));
    }
  return [...said].map(([sentence, inputs]) => {
    const names = [...inputs].map(([id, its]) => `${inputName(id)}${only || its.length === ALL_CASES.length ? "" : ` (${list(its.map((one) => CASE_NAMES[one]))})`}`);
    return `${sentence} Input${names.length > 1 ? "s" : ""}: ${list(names)}.`;
  });
}

/** The same mark in the strip, where one case stands and there is room for one short line: which inputs are a stand-in. Not "an average": a missing tax rate takes
 *  the US statutory rate, which is none (the review of 2027-01-01). */
export function weakShort({ weak }: Pick<Valuation, "weak">, which: Case): string | null {
  const names = [...new Set(weak[which].map(({ id }) => inputName(id)))];
  if (!names.length) return null;
  return names.length > 1 ? `Weak: ${list(names)} are stand-ins, not this company's own figures.` : `Weak: ${names[0]} is a stand-in, not this company's own figure.`;
}

/** What the calculation makes with the price: without one these are what it names as missing. */
const PRICED = ["debt_weight", "equity_weight"];
const NO_MARKET_VALUE = "the market value of the shares is missing";

/** The sliders every case shares: a press on one of them changes all three cases, whichever is open. */
const SHARED: readonly string[] = ["wacc_direct", "growth_forever"];

/** The case to open before the jump to a slider that gives a missing value (D-783): the open one if it is among those without a value or the
 *  slider is shared by all cases, otherwise the first that has none, so that the press never leads to the slider of a case that has its value. */
export function caseToOpen(slider: Slider | "growth_forever", without: readonly Case[], open: Case): Case {
  if (SHARED.includes(slider) || without.includes(open)) return open;
  return (Object.keys(CASE_NAMES) as Case[]).find((one) => without.includes(one)) ?? open;
}

/** What a company with nothing to start from lacks: the rules' own reasons. They end with "set the slider" where a
 *  slider can stand in; there is none here, so that part is left away. Without a reason, the engine's refusals. */
export const missingLines = ({ missing, refusals }: Pick<Valuation, "missing" | "refusals">): string[] =>
  [...new Set((missing.length ? missing : refusals.map((one) => one.sentence.replaceAll("_", " "))).map((one) => whole(one.replace(/: set the slider$/, ""))))];

/** §4a: the methods that stand beside the recommended one, and why none of them can be chosen here. */
export const OTHER_METHODS: { name: string; why: string }[] = [
  { name: "Peer multiples", why: "A check that does not share this forecast. It comes in a later step." },
  { name: "Economic profit", why: "The same forecast read another way: it gives this same value. It comes in a later step." },
  { name: "Residual income on equity", why: "The main method for banks; it comes with the banks' method." },
  { name: "Dividend discount", why: "Many companies return cash by buying back shares, so dividends alone say too little. It comes with the banks' method." },
  { name: "Sum of the parts", why: "The filings' structured data carry no figures by segment to value each part." },
];

const MOST_WRONG = 5;
export const SAY = {
  title: "Valuation",
  recommended: "Recommended",
  before: "Before you read the values",
  lastYear: "Last year is far from the rule",
  value: "Value of one share under these assumptions",
  difference: "Difference from the price",
  close: (price: Num, day: string | null) => `Dashed line: the stored close, ${dollars(price)}${day ? `, ${day}` : ""}. The percent is each value's difference from it.`,
  /** The closes are stored once a day, after a US trading day (the daily run of 22:30 UTC): no promise for a day without one. */
  noPriceYet: "The price is not here yet; it comes with the next update, at 02:30 Tbilisi time after a US trading day.",
  /** The card on a company's page: no close is stored, or none that fits (another currency, a split after the last count of shares), and none is
   *  promised; and the closes could not be read. */
  noPrice: "No usable price is stored.",
  priceUnread: "The price could not be read now.",
  /** Beside the card's button: the lab asks for the methods first, so a second press starts the calculation. */
  opensLab: "You choose the methods first; nothing is calculated before that.",
  noClose: "No stored price, so no difference is shown. The values are of the balance-sheet day.",
  /** The engine's own sentence points to the yearly forecast under "Assumptions"; it takes this one's place when that is shown (T6). */
  order: "The values follow the assumptions, so they need not stand in the order Bear, Base, Bull.",
  belowZero: "A value below zero means that these assumptions leave nothing for the shareholders.",
  none: "No value",
  gap: { assumption: "Assumption", uses: "Base uses", changed: "Changed to", to: "changed to", value: "Value of a share", past: ", past the price" },
  implied: "What the price implies",
  /** No growth gives the price: the values at both ends of the search, each with the average growth of its path. */
  ends: (at: { rate: Num; value: Num | null }[]) => at.map(({ rate, value }) => `At ${rate.text}% a year on average ${value ? `the value of a share is ${dollars(value)}` : "there is no value"}.`).join(" "),
  table: {
    title: "Sensitivity: the value of one share in Base, in dollars",
    about: "Down: the cost of capital, as its slider sets it. Across: growth for ever; Base stands first, and no column is above it. Everything else is as in Base.",
    corner: "Cost of capital",
    across: "Growth for ever",
    base: "Bold: Base.",
    nearest: (price: Num) => `In a frame: the value nearest the price of ${dollars(price)}.`,
    empty: (reasons: string[]) => `A dash: no value. ${reasons.map(whole).join(" ")}`,
  },
  asking: "Calculating\u2026",
  old: "The values shown are from before this change.",
  failed: (why: string) => `Could not calculate: ${why}. No value is shown.`,
  again: "Try again",
  refused: (name: string, value: string, of: string) => `${name} of ${value}${of} is not used.`,
  notBack: (name: string) => `${name} cannot go back to the suggestion beside the other values.`,
  kept: "The values are those from before.",
  restKept: "Your other changes are used.",
  /** `refused`: the values the engine refused, each named; `wrong`: what could not be read, at most five. */
  address: (wrong: string[], refused: string[] = []) => `Not used from the address: ${[...refused, ...wrong.slice(0, MOST_WRONG)].join("; ")}${wrong.length > MOST_WRONG ? `; and ${wrong.length - MOST_WRONG} more` : ""}.`,
  /** §4m: a growth of his own from an address made when growth stayed level for five years. Nothing is converted. */
  olderGrowth: (growths: string[]) => `Your growth of ${list(growths.map((one) => `${one.replace("-", "\u2212")}%`))} was set when growth stayed level for five years; it is now the start of a path that fades, so this case gives another value than on the day you copied it.`,
  noFigures: "No value can be calculated from the stored figures of this company. What is missing:",
  whose: "Assumptions of",
  suggested: "Suggested",
  noSuggestion: "No suggestion",
  mine: "changed by me",
  back: "Back to the suggestion",
  returnAll: "Return all to the suggestions",
  typeNumber: "Type a number, for example 7.5.",
  assumptions: "Assumptions",
  behind: (which: Case) => `What ${CASE_NAMES[which]} rests on`,
  behindNote: "Assumptions, not facts. Growth, margin and sales to capital are set by the sliders above, for one case; what is set here counts for all three.",
  rule: "A rule of this method",
  follows: "Follows the other inputs",
  direct: "Cost of capital, set directly",
  notUsed: "not used",
  notSet: "not set",
  timings: { middle: "Middle", end: "End" },
  calculated: "Calculated, not typed",
  beta: "Beta with debt",
  equity: "Cost of equity",
  used: "Cost of capital in use",
  bridgeDebt: (filed: string) => `The borrowings here are yours; the weights of the cost of capital rest on the filing's ${filed} million.`,
  /** An amount the engine does not count because none is stored: no nought, and no word that the company has none. */
  notStored: "none stored",
  parts: "Cost of capital from its parts",
  others: "Other methods",
  more: (n: number) => `${n} more`,
  fewer: "Fewer",
} as const;

/** The engine's sentence beside this input of this case, where its number lies outside what two in three similar companies did (SPEC-0027 REQ-2737). */
export const outsideOf = ({ alike }: Pick<Valuation, "alike">, which: Case, field: string): string | null =>
  (field === "growth" || field === "margin" ? alike?.outside[which][field] : undefined) ?? null;
