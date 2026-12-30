// Every sentence and name the valuation block writes itself, in one place (SPEC-0027 REQ-2716, REQ-2717, §4a, §4l). A figure in a sentence
// is the engine's text in its slot; no number is made, changed or rounded here. What the rules and the engine say of a company comes
// with their answer. The words of advice of REQ-2717 are in none of it (tests/companies-valuation.test.tsx).
import type { Slider } from "./valuation-address";
import type { Case, Far, Line, Num, Valuation } from "./valuation";

export const CASE_NAMES: Record<Case, string> = { bear: "Bear", base: "Base", bull: "Bull" };

export const SLIDER_NAMES: Record<Slider, { name: string; about: string; unit: string; said: string }> = {
  growth: { name: "Revenue growth", about: "a year, years 1 to 5", unit: "%", said: "percent a year" },
  margin: { name: "Operating margin reached", about: "in year 5", unit: "%", said: "percent of revenue" },
  sales_to_capital: { name: "Sales to capital", about: "revenue for each new dollar of capital", unit: "\u00d7", said: "times" },
  wacc_direct: { name: "Cost of capital", about: "a year, for all three cases", unit: "%", said: "percent a year" },
};

/** "$131.20", "−$10.49": the engine's text with its sign before the dollar. */
export const dollars = ({ text }: Num): string => (text.startsWith("\u2212") ? `\u2212$${text.slice(1)}` : `$${text}`);
export const unit = (one: Num | string, of: string): string => (typeof one === "string" ? one : `${one.text}${of}`);
const whole = (sentence: string): string => `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}${/[.!?]$/.test(sentence) ? "" : "."}`;
const list = (items: string[]): string => (items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items.at(-1)}` : items.join(""));
const isCase = (name: string): name is Case => Object.hasOwn(CASE_NAMES, name);

/** Those the block names first when not all are shown: a check that failed, then what the values rest on most. */
const FIRST = ["audit_failed", "preliminary", "short_history", "terminal_on_loss", "margin_below_zero", "margin_year_0", "margin_no_bear_bull", "margin_not_own", "old_price", "price", "no_price", "terminal_value"];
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

/** Why there is no value, and what the owner can do, one entry for each reason with the cases it is true of. */
export function noValue({ cases, refusals, missing }: Pick<Valuation, "cases" | "refusals" | "missing">): { why: string; todo: string }[] {
  if (!cases) return [];
  const found = new Map<string, { id: string; sentence: string; cases: Case[] }>();
  for (const { id, case: of, sentence } of refusals) {
    const its = (isCase(of) ? [of] : (Object.keys(cases) as Case[])).filter((one) => cases[one].value === null);
    if (its.length) found.set(sentence, { id, sentence, cases: [...(found.get(sentence)?.cases ?? []), ...its] });
  }
  return [...found.values()].map(({ id, sentence, cases: its }) => {
    const names = list(its.map((one) => CASE_NAMES[one]));
    const slider = sliderFor(id);
    const todo = slider ? `Set \u201c${SLIDER_NAMES[slider].name}\u201d${slider === "wacc_direct" ? "" : ` for ${names}`} below to see a value.` : "Nothing stands in for it.";
    return { why: whole(`no value for ${names}: ${missing.find((one) => one.startsWith(sentence)) ?? sentence}`), todo };
  });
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

/** The table of inputs of §4m in its order, with the names of the page; what a slider moves is not repeated. */
export const INPUT_NAMES: { id: string; name: string; unit: string }[] = [
  { id: "risk_free", name: "Risk-free rate", unit: "%" },
  { id: "beta_unlevered", name: "Beta without debt", unit: "" },
  { id: "equity_premium", name: "Equity risk premium", unit: "%" },
  { id: "debt_spread", name: "Spread of the cost of debt", unit: "%" },
  { id: "tax_capital", name: "Tax rate in the cost of capital", unit: "%" },
  { id: "debt_weight", name: "Weight of debt", unit: "%" },
  { id: "tax_start", name: "Tax rate on profit, year 1", unit: "%" },
  { id: "tax_end", name: "Tax rate on profit, year 10 and after", unit: "%" },
  { id: "growth_forever", name: "Growth for ever, after year 10", unit: "%" },
  { id: "return_new_capital", name: "Return on new capital, after year 10", unit: "%" },
  { id: "cash", name: "Cash and short-term investments", unit: " million" },
  { id: "long_term_investments", name: "Long-term investments", unit: " million" },
  { id: "debt", name: "Borrowings", unit: " million" },
  { id: "pension_deficit", name: "Pension and other retirement deficits", unit: " million" },
  { id: "preferred_shares", name: "Preferred shares", unit: " million" },
  { id: "minority_interests", name: "Non-controlling interests", unit: " million" },
  { id: "share_count", name: "Diluted shares", unit: " million" },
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
  noClose: "No stored price, so no difference is shown. The values are of the balance-sheet day.",
  /** The engine's own sentence points to the yearly forecast under "Assumptions"; it takes this one's place when that is shown (T6). */
  order: "The values follow the assumptions, so they need not stand in the order Bear, Base, Bull.",
  belowZero: "A value below zero means that these assumptions leave nothing for the shareholders.",
  none: "No value",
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
  noFigures: "No value can be calculated from the stored figures of this company. What is missing:",
  whose: "Assumptions of",
  suggested: "Suggested",
  noSuggestion: "No suggestion",
  mine: "changed by me",
  back: "Back to the suggestion",
  returnAll: "Return all to the suggestions",
  typeNumber: "Type a number, for example 7.5.",
  assumptions: "Assumptions",
  behind: (which: Case) => `What else ${CASE_NAMES[which]} rests on`,
  behindNote: "Assumptions, not facts. They can be changed here in a later step.",
  /** An amount the engine does not count because none is stored: no nought, and no word that the company has none. */
  notStored: "none stored",
  parts: "Cost of capital from its parts",
  others: "Other methods",
  more: (n: number) => `${n} more`,
  fewer: "Fewer",
} as const;
