// The owner's own assumptions in the page's address (SPEC-0027 REQ-2703, §4m "The address"): fixed ids and numbers, nothing else, so a
// reload or a copied link gives the same values. A value of the owner's stays the text he gave: the engine reads it exactly.
import { CASES, DRIVERS, type Case, type Driver, type Mine } from "./valuation";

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
/** The same number, however many noughts end it: 8.1 and 8.10. */
export const sameNumber = (a: string, b: string): boolean => {
  const [one, other] = [a, b].map((text) => typed(text)?.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, ""));
  return one !== undefined && one === other;
};
/** A number as a person types it, a comma or a true minus sign too; null: it is none. */
export function typed(text: string): string | null {
  const plain = text.trim().replace(/\s*[%\u00d7]$/, "").replace("\u2212", "-").replace(/^\+/, "").replace(/^(-?\d{1,4}),(\d{1,4})$/, "$1.$2");
  return NUMBER.test(plain) ? plain : null;
}

export const mineOf = (mine: Mine, slider: Slider, which: Case): string | undefined => (slider === "wacc_direct" ? mine.shared?.wacc_direct : mine[which]?.[slider]);

/** `mine` with one value set, or taken away by null; a part left with nothing is not there. */
export function withMine(mine: Mine, slider: Slider, which: Case, value: string | null): Mine {
  const part = slider === "wacc_direct" ? "shared" : which;
  const now: Record<string, string> = { ...mine[part] };
  if (value === null) delete now[slider];
  else now[slider] = value;
  const next = { ...mine, [part]: now };
  if (!Object.keys(now).length) delete next[part];
  return next;
}
/** One change of one assumption; null: back to the suggestion. */
export type Change = { slider: Slider; which: Case; value: string | null };
export const withAll = (mine: Mine, changes: Change[]): Mine => changes.reduce((now, { slider, which, value }) => withMine(now, slider, which, value), mine);
/** Every value of `mine`, one by one. */
export const changesOf = (mine: Mine): Change[] => [...NAMES.values()].flatMap(([slider, which]) => mineOf(mine, slider, which) === undefined ? [] : [{ slider, which, value: mineOf(mine, slider, which)! }]);
/** What stands in the address for a change, as it is written there. */
export const inAddress = ({ slider, which, value }: Change): string => `${slider === "wacc_direct" ? slider : `${slider}_${which}`}=${value ?? ""}`;
export const nothingMine = (mine: Mine): boolean => Object.keys(mine).length === 0;

/** Every other input of the table of §4m: an address may name one, and this page cannot set it yet, so it says so. */
const LATER = /^(growth|margin|sales_to_capital)_(bear|base|bull)_year_\d{1,2}$|^(risk_free|beta_unlevered|relever_debt_weight|equity_premium|debt_spread|cost_of_debt|tax_capital|debt_weight|equity_weight|tax_start|tax_end|growth_forever|return_new_capital|cash|long_term_investments|debt|pension_deficit|preferred_shares|minority_interests|share_count|timing)(_(bear|base|bull))?$/;
const NAMES = new Map<string, [Slider, Case]>([["wacc_direct", ["wacc_direct", "base"]], ...DRIVERS.flatMap((driver) => CASES.map((which): [string, [Slider, Case]] => [`${driver}_${which}`, [driver, which]]))]);
const CASE = "case";

/** What the address says, and in words what of it is not used. A name that is not of the valuation is somebody else's and stays. */
export function readAddress(search: string): { mine: Mine; which: Case; wrong: string[] } {
  let mine: Mine = {};
  let which: Case = "base";
  const wrong: string[] = [];
  const seen = new Set<string>();
  for (const [name, value] of new URLSearchParams(search)) {
    const known = NAMES.get(name);
    const short = value.length > 20 ? `${value.slice(0, 20)}…` : value;
    if (!known && name !== CASE && !LATER.test(name)) continue;
    if (seen.has(name)) wrong.push(`${name} stands there twice`);
    else if (known) {
      if (NUMBER.test(value)) mine = withMine(mine, ...known, value);
      else wrong.push(`${name}=${short} is not a number`);
    } else if (name === CASE) {
      const one = CASES.find((known) => known === value);
      if (one) which = one;
      else wrong.push(`${name}=${short} is none of the three cases`);
    } else wrong.push(`${name} cannot be set on this page yet`);
    seen.add(name);
  }
  return { mine, which, wrong };
}

/** The address with these values in it; whatever else it holds stays. */
export function writeAddress(search: string, mine: Mine, which: Case): string {
  const params = new URLSearchParams(search);
  for (const name of [...params.keys()]) if (NAMES.has(name) || name === CASE || LATER.test(name)) params.delete(name);
  if (which !== "base") params.set(CASE, which);
  for (const [name, [slider, of]] of NAMES) {
    const value = mineOf(mine, slider, of);
    if (value !== undefined) params.set(name, value);
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}

/** The owner's values as they arrive in a request: outside input, so every key and value is checked; null: something is not of the list. */
export function readMine(raw: unknown): Mine | null {
  const isPart = (one: unknown): one is Record<string, unknown> => typeof one === "object" && one !== null && !Array.isArray(one);
  if (!isPart(raw)) return null;
  let mine: Mine = {};
  for (const [part, values] of Object.entries(raw)) {
    const which = CASES.find((known) => known === part);
    if ((!which && part !== "shared") || !isPart(values)) return null;
    for (const [id, value] of Object.entries(values)) {
      const slider = SLIDERS.find((known) => known === id);
      if (!slider || (slider === "wacc_direct") !== (part === "shared") || typeof value !== "string" || !NUMBER.test(value)) return null;
      mine = withMine(mine, slider, which ?? "base", value);
    }
  }
  return mine;
}
