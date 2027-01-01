// The owner's own assumptions in the page's address (SPEC-0027 REQ-2703, §4m "The address"): fixed ids and numbers, nothing else, so a
// reload or a copied link gives the same values. A value of the owner's stays the text he gave: the engine reads it exactly.
import { CASES, DRIVERS, SHARED, type Case, type Driver, type Field, type Line, type Mine, type TypedYears } from "./valuation";

export type Slider = Driver | "wacc_direct";
export const SLIDERS: readonly Slider[] = [...DRIVERS, "wacc_direct"];

/** SPEC-0027 §4m, "Sensible range": the ends of each slider. A number typed outside it is allowed, and the engine warns of it. */
export const RANGE: Record<Slider, { min: number; max: number; step: number }> = {
  growth: { min: -20, max: 60, step: 0.1 },
  margin: { min: -30, max: 70, step: 0.1 },
  sales_to_capital: { min: 0.2, max: 20, step: 0.1 },
  wacc_direct: { min: 3, max: 20, step: 0.1 },
};

const NUMBER = /^-?\d{1,4}(\.\d{1,4})?$/;
/** Amounts in millions run to nine digits, with a comma between thousands; every other number to four. */
const AMOUNTS: readonly Field[] = ["cash", "long_term_investments", "debt", "pension_deficit", "preferred_shares", "minority_interests", "share_count"];
const AMOUNT = /^-?\d{1,9}(\.\d{1,4})?$/;
/** When in the year the cash arrives: the one input that is a word. */
export const TIMINGS = ["middle", "end"] as const;
const isDriver = (field: Field): field is Driver => DRIVERS.some((one) => one === field);
/** A value in the engine's form: what an address or a request may hold for this input. */
const isValue = (field: Field, value: string): boolean => (field === "timing" ? TIMINGS.some((one) => one === value) : (AMOUNTS.includes(field) ? AMOUNT : NUMBER).test(value));

/** The same number, however many noughts end it: 8.1 and 8.10. */
export const sameNumber = (field: Field, a: string, b: string): boolean => {
  const [one, other] = [a, b].map((text) => typed(field, text)?.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, ""));
  return one !== undefined && one === other;
};
/** A number as a person types it, a comma or a true minus sign too; null: it is none. */
export function typed(field: Field, text: string): string | null {
  const bare = text.trim().replace(/\s*[%\u00d7]$/, "").replace("\u2212", "-").replace(/^\+/, "");
  const plain = AMOUNTS.includes(field) && /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(bare) ? bare.replaceAll(",", "") : bare.replace(AMOUNTS.includes(field) ? /^(-?\d{1,9}),(\d{1,2})$/ : /^(-?\d{1,4}),(\d{1,4})$/, "$1.$2");
  return isValue(field, plain) ? plain : null;
}

export const mineOf = (mine: Mine, field: Field, which: Case): string | undefined => (isDriver(field) ? mine[which]?.[field] : mine.shared?.[field]);

const FROM = "cost_of_debt_from";
const FROM_WORDS = { debt_spread: "spread", cost_of_debt: "cost" } as const;
/** `mine` with one value set, or taken away by null; a part left with nothing is not there. Of the cost of debt and its spread the one set
 *  later counts, and the mark of rule 5 says which, as long as both are his. */
export function withMine(mine: Mine, field: Field, which: Case, value: string | null): Mine {
  const part = isDriver(field) ? which : "shared";
  const now: Record<string, string> = { ...mine[part] };
  if (value === null) delete now[field];
  else now[field] = value;
  if (field === "debt_spread" || field === "cost_of_debt") {
    if ("debt_spread" in now && "cost_of_debt" in now) now[FROM] = FROM_WORDS[field];
    else delete now[FROM];
  }
  const next = { ...mine, [part]: now };
  if (!Object.keys(now).length) delete next[part];
  return next;
}
/** A cost of capital set directly, typed, stopped at by the slider or arrived in the address, that is the parts' own cost AS IT IS SHOWN
 *  sets nothing of the owner's: it is taken away, and the value is the one of the parts with all their digits (the owner, 2026-12-31: what
 *  is shown is what is used). `parts` has to come from an answer for the same other values: a changed part changes it. The parts are the
 *  same for all three cases on the page, so this holds for Bear and Bull too. */
export const asShown = (direct: string | undefined, parts: string | null | undefined): boolean => direct !== undefined && parts != null && written(direct) === written(parts);
/** The same values without a cost of capital set directly. */
export const withoutDirect = (mine: Mine): Mine => withMine(mine, "wacc_direct", "base", null);
/** A number as text without the noughts that say nothing, so that 8.270 and 8.27 are one: the texts are compared, nothing is calculated. */
const written = (text: string): string => (text.includes(".") ? text.replace(/0+$/, "").replace(/\.$/, "") : text).replace(/^(-?)0+(?=\d)/, "$1");
/** One change of one assumption; null: back to the suggestion. `which` is the case shown; it counts for a driver alone. */
export type Change = { field: Field; which: Case; value: string | null };
export const sameField = (a: Omit<Change, "value">, b: Omit<Change, "value">): boolean => a.field === b.field && (!isDriver(a.field) || a.which === b.which);
export const withAll = (mine: Mine, changes: Change[]): Mine => changes.reduce((now, { field, which, value }) => withMine(now, field, which, value), mine);
/** Every value of `mine`, one by one; of the two costs of debt the one in use comes last, so that it stays the one in use. */
export const changesOf = (mine: Mine): Change[] => {
  const all = [...NAMES.values()].flatMap(([field, which]) => (mineOf(mine, field, which) === undefined ? [] : [{ field, which, value: mineOf(mine, field, which)! }]));
  return mine.shared?.[FROM] === "spread" ? [...all.filter((one) => one.field !== "debt_spread"), ...all.filter((one) => one.field === "debt_spread")] : all;
};
/** What stands in the address for a change, as it is written there. */
const nameOf = ({ field, which }: Omit<Change, "value">): string => (isDriver(field) ? `${field}_${which}` : field);
export const inAddress = (change: Change): string => `${nameOf(change)}=${change.value ?? ""}`;
/** The same values, whatever order they were set in. */
export const sameMine = (a: Mine, b: Mine): boolean => writeAddress("", a, "base") === writeAddress("", b, "base");
export const nothingMine = (mine: Mine): boolean => Object.keys(mine).length === 0;

/** The parts the cost of capital follows from. */
const PARTS: readonly Field[] = ["risk_free", "beta_unlevered", "relever_debt_weight", "equity_premium", "debt_spread", "cost_of_debt", "tax_capital", "debt_weight", "equity_weight"];
/** Which inputs a refusal can come from, where it is more than the one it names. */
const CAUSES: Record<string, readonly Field[]> = {
  growth_forever: ["growth_forever", "wacc_direct", ...PARTS],
  wacc: PARTS,
  debt_weight: ["debt_weight", "equity_weight"],
  relever_debt_weight: ["relever_debt_weight", "debt_weight", "equity_weight"],
  return_new_capital: ["return_new_capital", "growth_forever"],
};
/** The same with what `mine` rules out: a cost of capital set directly is made by none of the parts, so no refusal of growth for ever comes
 *  from one of them (the risk-free rate alone still sets growth for ever), and a debt weight for beta of his own follows no other weight. */
function causes(id: string, { shared }: Mine): readonly Field[] {
  if (id === "relever_debt_weight" && shared?.relever_debt_weight !== undefined) return [id];
  const all = CAUSES[id] ?? [id as Field];
  return shared?.wacc_direct !== undefined && all.includes("wacc_direct") ? all.filter((one) => one === "risk_free" || !PARTS.includes(one)) : all;
}
/** The change a refusal of `mine` comes from: the newest of those it can come from; undefined: of none of them. */
export const causeOf = <C extends Change>({ id, case: of }: Line, changes: C[], mine: Mine): C | undefined =>
  changes.findLast(({ field, which }) => (isDriver(field) ? id === field && (of === which || of === "all three") : causes(id, mine).includes(field)));

/** What an address may name and this page cannot set yet: a typed year, and one case's own value of an input that is for all three. */
const LATER = new RegExp(`^(${DRIVERS.join("|")})_(bear|base|bull)_year_\\d{1,2}$|^(${SHARED.join("|")})_(bear|base|bull)$`);
const NAMES = new Map<string, [Field, Case]>([...SHARED.map((field): [string, [Field, Case]] => [field, [field, "base"]]), ...DRIVERS.flatMap((driver) => CASES.map((which): [string, [Field, Case]] => [`${driver}_${which}`, [driver, which]]))]);
const CASE = "case";
/** The version of the rules an address was made under (ingest/valuation_inputs/settings.json, `version`), so that an older link is known as one. */
const RULES_NAME = "rules";
export const RULES = "5";
/** Under these versions a `growth` was a level of five years; since then it is the start of a path (SPEC-0027 §4b, §4m). */
const BEFORE_THE_PATH = ["0", "1", "2", "3", "4"];
/** His growth, case by case, from an address made before the path. */
export type OlderGrowth = { [C in Case]?: string };
/** The same as long as no growth of his changed. Once he has set or taken away one, he has read the sentence, and the address is a new one. */
export const stillOlder = (older: OlderGrowth, mine: Mine): OlderGrowth => (CASES.every((which) => mine[which]?.growth === older[which]) ? older : {});

/** Both costs of debt from outside: the mark says which counts, and without one it is the cost itself (rule 5). */
const inUse = (mine: Mine, from: string | null): Mine => (mine.shared?.[FROM] ? { ...mine, shared: { ...mine.shared, [FROM]: from ?? "cost" } } : mine);

/** What the address says, and in words what of it is not used. A name that is not of the valuation is somebody else's and stays. */
export function readAddress(search: string): { mine: Mine; which: Case; wrong: string[]; older: OlderGrowth } {
  let mine: Mine = {};
  let which: Case = "base";
  let from: string | null = null;
  let rules: string | null = null;
  const wrong: string[] = [];
  const seen = new Set<string>();
  for (const [name, value] of new URLSearchParams(search)) {
    const known = NAMES.get(name);
    const short = value.length > 20 ? `${value.slice(0, 20)}…` : value;
    if (!known && name !== CASE && name !== FROM && name !== RULES_NAME && !LATER.test(name)) continue;
    if (seen.has(name)) wrong.push(`${name} stands there twice`);
    else if (known) {
      if (isValue(known[0], value)) mine = withMine(mine, ...known, value);
      else wrong.push(`${name}=${short} is ${known[0] === "timing" ? "none of the two words" : "not a number"}`);
    } else if (name === FROM) {
      if (value === "spread" || value === "cost") from = value;
      else wrong.push(`${name}=${short} is none of the two words`);
    } else if (name === RULES_NAME) {
      if (/^\d{1,4}$/.test(value)) rules = value;
      else wrong.push(`${name}=${short} is not a number`);
    } else if (name === CASE) {
      const one = CASES.find((known) => known === value);
      if (one) which = one;
      else wrong.push(`${name}=${short} is none of the three cases`);
    } else wrong.push(`${name} cannot be set on this page yet`);
    seen.add(name);
  }
  const older: OlderGrowth = rules !== null && !BEFORE_THE_PATH.includes(written(rules)) ? {} : Object.fromEntries(CASES.flatMap((one) => (mine[one]?.growth === undefined ? [] : [[one, mine[one].growth]])));
  return { mine: inUse(mine, from), which, wrong, older };
}

/** The address with these values in it; whatever else it holds stays. With a value of his it says the version of the rules, unless a growth
 *  from before the path still stands in it (`older`): then it stays what it was, an older address, and says so again when it is opened. */
export function writeAddress(search: string, mine: Mine, which: Case, older: OlderGrowth = {}): string {
  const params = new URLSearchParams(search);
  for (const name of [...params.keys()]) if (NAMES.has(name) || name === CASE || name === FROM || name === RULES_NAME || LATER.test(name)) params.delete(name);
  if (which !== "base") params.set(CASE, which);
  for (const [name, [field, of]] of NAMES) {
    const value = mineOf(mine, field, of);
    if (value !== undefined) params.set(name, value);
  }
  if (mine.shared?.[FROM]) params.set(FROM, mine.shared[FROM]);
  if (!nothingMine(mine) && !Object.keys(stillOlder(older, mine)).length) params.set(RULES_NAME, RULES);
  const text = params.toString();
  return text ? `?${text}` : "";
}

/** The owner's values as they arrive in a request: outside input, so every key and value is checked; null: something is not of the list. */
export function readMine(raw: unknown): Mine | null {
  const isPart = (one: unknown): one is Record<string, unknown> => typeof one === "object" && one !== null && !Array.isArray(one);
  if (!isPart(raw)) return null;
  let mine: Mine = {};
  let from: string | null = null;
  for (const [part, values] of Object.entries(raw)) {
    const which = CASES.find((known) => known === part);
    if ((!which && part !== "shared") || !isPart(values)) return null;
    for (const [id, value] of Object.entries(values)) {
      if (!which && id === FROM && (value === "spread" || value === "cost")) {
        from = value;
        continue;
      }
      const field = (which ? DRIVERS : SHARED).find((known) => known === id);
      if (!field || typeof value !== "string" || !isValue(field, value)) return null;
      mine = withMine(mine, field, which ?? "base", value);
    }
  }
  return inUse(mine, from);
}

/** Typed years as they arrive in a request, for one case (SPEC-0027 §4m rule 7): {case, years: {driver: {year: value}}}, the year "1" to
 *  "10". Outside input, checked as every other value of the owner's is; the engine judges the numbers themselves. null: something is
 *  not of the list. */
export function readYears(raw: unknown): TypedYears | null {
  const isPart = (one: unknown): one is Record<string, unknown> => typeof one === "object" && one !== null && !Array.isArray(one);
  if (!isPart(raw) || Object.keys(raw).some((key) => key !== "case" && key !== "years") || !isPart(raw.years)) return null;
  const which = CASES.find((known) => known === raw.case);
  if (!which) return null;
  const years: TypedYears["years"] = {};
  for (const [id, byYear] of Object.entries(raw.years)) {
    const driver = DRIVERS.find((known) => known === id);
    if (!driver || !isPart(byYear)) return null;
    for (const [year, value] of Object.entries(byYear)) {
      if (!/^([1-9]|10)$/.test(year) || typeof value !== "string" || !isValue(driver, value)) return null;
      years[driver] = { ...years[driver], [year]: value };
    }
  }
  return { case: which, years };
}
