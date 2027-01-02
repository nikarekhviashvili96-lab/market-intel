// The names and sentences the valuation lab writes itself (D-772 to D-774), in one place, as ./valuation-words.ts is the block's. A figure in
// a sentence is the engine's text in its slot. What the engine says of a bar, a cell or a method comes with its answer.
import type { Bar, Case, Field, Num } from "./valuation";
import { CASE_NAMES } from "./valuation-words";

export const FOREVER = {
  names: { name: "Growth for ever", about: "a year, after year 10" },
  range: { min: -2, max: 5, step: 0.1 },
};

/** The rail: today's Assumptions in three groups, and what leads from the business to one share behind one press. */
export const RAIL: { title: string; sliders: ("wacc_direct" | "growth" | "growth_forever" | "margin" | "sales_to_capital")[]; fields: Field[] }[] = [
  { title: "Discount rate", sliders: ["wacc_direct"], fields: ["risk_free", "beta_unlevered", "relever_debt_weight", "equity_premium", "debt_spread", "cost_of_debt", "tax_capital", "debt_weight", "equity_weight"] },
  { title: "Growth and terminal value", sliders: ["growth", "growth_forever"], fields: ["return_new_capital"] },
  { title: "Operations", sliders: ["margin", "sales_to_capital"], fields: ["tax_start", "tax_end", "timing"] },
];
export const TO_ONE_SHARE: Field[] = ["cash", "long_term_investments", "debt", "pension_deficit", "preferred_shares", "minority_interests", "share_count"];

export const TABS = ["summary", "forecast", "wacc", "dcf", "scenarios", "sensitivity", "multiples", "monte-carlo", "money-flow"] as const;
export type Tab = (typeof TABS)[number];
export const TAB_NAMES: Record<Tab, string> = { summary: "Summary", forecast: "Forecast", wacc: "WACC", dcf: "DCF", scenarios: "Scenarios", sensitivity: "Sensitivity", multiples: "Multiples", "monte-carlo": "Monte Carlo", "money-flow": "Money flow" };

export const METHODS = ["dcf", "economic_profit", "implied", "peers"] as const;
export type Method = (typeof METHODS)[number];
export const METHOD_WORDS: Record<Method, { name: string; about: string }> = {
  dcf: { name: "DCF on free cash flow to the firm", about: "Recommended for a steady, profitable company." },
  economic_profit: { name: "Economic profit", about: "The same value, read as capital in place and returns above its cost." },
  implied: { name: "What the price implies", about: "The growth the price of today asks for." },
  peers: { name: "Peer multiples", about: "What the confirmed peers' multiples give for this company's own figures." },
};
/** The method a bar of the football field belongs to; none: it is there for orientation, or, as the company's own multiples, under no method he chooses. */
export const methodOf = ({ id, kind }: Pick<Bar, "id" | "kind">): Method | null => (kind === "orientation" ? null : id.startsWith("dcf") ? "dcf" : id === "economic_profit" ? "economic_profit" : id.startsWith("peers_") ? "peers" : null);
/** The bars of the view Multiples: the peers' and the company's own. */
export const isMultiple = ({ id }: Pick<Bar, "id">): boolean => id.startsWith("peers_") || id === "own_multiples";

/** An id as words, for one this page does not know yet. */
export const wordsOf = (id: string): string => {
  const words = id.replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const isNum = (raw: unknown): raw is Num => typeof raw === "object" && raw !== null && "text" in raw;
const BAR_NAMES: Record<string, string> = {
  dcf_cases: "DCF, Bear to Bull",
  dcf_cost_and_growth: "DCF, WACC and growth for ever",
  economic_profit: "Economic profit",
  peers_ev_to_ebitda: "EV/EBITDA of peers",
  peers_ev_to_ebit: "EV/EBIT of peers",
  peers_price_to_earnings: "P/E of peers",
  peers_ev_to_revenue: "EV/Sales of peers",
  own_multiples: "Own multiples, five years",
  price_range_52_weeks: "Price of 52 weeks",
  analyst_targets: "Analysts' targets",
};
export const barName = ({ id }: Pick<Bar, "id">): string => BAR_NAMES[id] ?? wordsOf(id);
/** What the two ends of a bar are, in a few words; the whole sentence is the engine's `how`. */
export function barAbout({ id, kind, figures }: Pick<Bar, "id" | "kind" | "figures">): string {
  if (kind === "orientation") return id === "price_range_52_weeks" ? "low to high, for orientation" : "for orientation";
  if (id === "dcf_cases") return "Base marked";
  if (id === "dcf_cost_and_growth") return isNum(figures.step) ? `each \u00b1${figures.step.text} point, Base marked` : "Base marked";
  if (id === "economic_profit") return "a check of the DCF";
  if (id === "own_multiples") {
    const all = figures.multiples as Record<string, { label?: unknown }> | undefined;
    const label = all?.[String(figures.shown)]?.label;
    return `${typeof label === "string" ? `${label}, ` : ""}lowest to highest of the year ends, median marked`;
  }
  return figures.range === "lowest to highest" ? "lowest to highest, median marked" : "lower to upper quartile, median marked";
}
/** The multiple of a peers' bar by its plain name. */
export const multipleName = (id: string): string => barName({ id }).replace(/ of peers$/, "");
/** What the two ends and the mark of a range of multiples are. */
export type Marks = { low: string; middle: string; high: string };
export const marksOf = (range: unknown): Marks => (range === "quartiles" ? { low: "Lower quartile", middle: "Median", high: "Upper quartile" } : { low: "Lowest", middle: "Median", high: "Highest" });
/** The site did not hand this part to the calculation, or it could not be read there: that says nothing about the company. */
export const notHanded = ({ reason }: Pick<Bar, "reason">): boolean => reason !== null && /\b(not handed to the calculation|could not be read)\b/.test(reason);

/** Why a grey bar is grey (D-791): the form of words in which the calculation gives a reason (ingest/valuation_inputs/beside.py), and the one
 *  short sentence said for it. The first ones win wherever they stand: a fault of this site is never said as the company's or its peers'. */
const FIRST: [words: RegExp, short: string][] = [
  [/could not be read/, "Some of the figures could not be read this time."],
  [/not handed to the calculation/, "The figures did not reach the calculation this time."],
  [/and the price of the valuation is/, "Two stored prices of the same day differ."],
  [/^No confirmed peer has this multiple/, "No confirmed peer has this multiple."],
  // a young company: that there are too few years weighs more than what is missing in the one or two it has
  [/\bonly \d+ fiscal years? (is|are) stored\b/, "Fewer than three fiscal years are stored."],
];
/** Of these the one that is named most often is said, the first of two named as often. */
const COUNTED: [words: RegExp, short: string][] = [
  [/a stored share count within 120 days of/g, "No share count is stored for these years."],
  [/a stored close on/g, "No closing price is stored for these year ends."],
  [/of the quarter that ends on/g, "A figure of the last four quarters is missing."],
  [/at a stored close, for the quarter that ends on/g, "No market value is stored for the last quarter."],
  [/of fiscal year \d{4}(?! is not above zero)/g, "A yearly figure is missing."],
  [/is not above zero/g, "The figure is not above zero, so a multiple says nothing."],
  [/are too old/g, "The last twelve months are too old."],
  [/cannot be built from stored quarters/g, "The stored quarters are older than the balance sheet."],
  [/a share split on/g, "A share split lies after the last stored price."],
  // the calculation says "no fiscal year" also of a young company with one or two
  [/no fiscal year is stored/g, "Fewer than three fiscal years are stored."],
  [/no quarter is stored/g, "No quarter is stored."],
  [/no figures are stored/g, "No figures are stored."],
  [/the stored daily closes begin on/g, "Not all closing prices of the 52 weeks are stored."],
  [/is not among the stored daily closes/g, "The closing price of that day is not stored."],
  [/Base has no value/g, "Base has no value to compare with."],
];
const ENOUGH = 90; // characters: one sentence up to here is short by itself
/** The one short sentence beside a grey bar, and the calculation's own whole reason where it says more. Nothing is cut: an unknown reason
 *  gets a general sentence. */
export function shortReason(reason: string | null): { short: string; whole: string | null } {
  const all = (reason ?? "").trim();
  if (!all) return { short: "There are no figures.", whole: null };
  if (all.length <= ENOUGH && !/[.;!?]\s/.test(all)) return { short: all, whole: null };
  const first = FIRST.find(([words]) => words.test(all));
  if (first) return { short: first[1], whole: all };
  const most = COUNTED.map(([words, short]) => ({ short, times: all.match(words)?.length ?? 0 })).reduce((best, one) => (one.times > best.times ? one : best));
  return { short: most.times ? most.short : "This method cannot be worked out.", whole: all };
}

export const PART_NAMES: Record<string, string> = {
  years_first: "Cash flows, years 1\u20135",
  years_later: "Cash flows, years 6\u201310",
  terminal_value: "Terminal value",
  operating_assets: "Operating assets",
  cash: "Cash",
  long_term_investments: "Long-term investments",
  debt: "Debt",
  operating_lease_liabilities: "Operating leases",
  pension_deficit: "Pension deficit",
  preferred_shares: "Preferred shares",
  minority_interests: "Non-controlling interests",
};
export const partName = (id: string): string => PART_NAMES[id] ?? wordsOf(id);

/** What only the printed document says (REQ-2852). */
export const PAPER = {
  multiples: "Every bar of multiples with its working",
  assumptions: (which: Case) => `Assumptions of ${CASE_NAMES[which]}, with their sources`,
  columns: ["Assumption", "In use", "Suggested", "Why, and where it comes from"],
  changed: "Nothing: every assumption is the suggestion.",
  about: "About this document",
  version: (id: string) => `Version of the rules and the calculation: ${id}, the site's code they are part of.`,
  noVersion: "Version of the rules and the calculation: not known, the site did not name it.",
  sources: "The company's own figures are from the reports it files with the SEC (www.sec.gov); every other source stands beside its assumption.",
  out: "Left out",
  noYear: (name: string) => `${name} is shown; to print another, open Money flow on that year.`,
};

export const LAB = {
  generate: "Generate valuation",
  depth: "Depth",
  calculation: { name: "Calculation", about: "By code, in seconds. No AI." },
  deep: { name: "Deep analysis", about: "The equity analyst explains every assumption from the reports, with quotes. Comes later." },
  noPeers: "Grey while no peers are confirmed.",
  bank: "A bank's debt is its raw material, not its financing, so this method has no meaning here. The banks' method comes later.",
  noMethod: "Choose at least one method.",
  assumptions: "Assumptions",
  move: "Move one, or type my own number",
  changed: "What I changed and what it did",
  nothing: "Nothing yet. Each change stands here with its effect in dollars a share and the way back.",
  toOneShare: "From the business to one share",
  cases: "The three cases beside the price",
  /** D-789 point 4: stands until the owner has decided on the rules; it is of the suggestions, so it stays true beside what he typed. */
  careful: "Base, as suggested, is a careful case for a company that earns more than its capital costs: after year 10 its new investments earn only that cost.",
  comesFrom: "Where the value comes from",
  returns: "Return on capital against WACC",
  methods: "Every method beside the price",
  field: "Football field",
  notHanded: "\u201cNot handed to the calculation\u201d and \u201ccould not be read\u201d are about this site, not about the company: the figures were not read, not sent or damaged this time. Generate the valuation again to try once more.",
  neverAveraged: "Nothing is averaged into one number.",
  later: { "monte-carlo": "Monte Carlo comes later: the spread of values when all assumptions move at once." },
  atNought: (names: string[]) => `At nought, so not drawn: ${names.join(", ")}.`,
  rounding: (cents: Num) => `Each part is rounded to the cent, so together they may stand a cent or two beside the value (here ${cents.text}).`,
  millions: "Millions of dollars",
} as const;
