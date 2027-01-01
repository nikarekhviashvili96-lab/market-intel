// "Save my case" and "My valuations" (SPEC-0027 REQ-2703, REQ-2729; D-772 point 2): what one stored row says, which names stand in the list,
// how a case goes back into the page's address, and what has changed since it was saved. A row holds the owner's inputs and the stored figures
// they stood on, never a value the engine made; opened again, everything is calculated anew. Nothing is calculated here: stored numbers are
// compared and written out.
import { formatDate, formatValue, trueMinus } from "@/lib/format";
import { METHOD_WORDS, METHODS, type Method } from "./lab-words";
import { ofAddress, readAddress, writeAddress } from "./valuation-address";
import type { Case, Mine } from "./valuation";

/** At most so many names in a company's list and saved versions of one name; the database holds the same (saved_valuation_fits). */
export const MOST_NAMES = 20;
export const MOST_VERSIONS = 50;
export const LONGEST_NAME = 60;
export const LONGEST_INPUTS = 2000;
/** The case in the page's address: its random id, no name. */
export const SAVED = "saved";

/** The stored amounts that a suggestion is, or is made of by the bridge, the share count and the cost of debt, in millions. */
export const FIGURES = {
  cash: "cash and short-term investments",
  long_term_investments: "long-term investments",
  equity_method_investments: "equity-method investments",
  unlisted_equity_investments: "shares without a market price",
  equity_method_income_inside: "equity-method income inside operating income",
  debt: "borrowings",
  borrowings_opening: "borrowings a year before",
  interest_expense: "the interest expense",
  pension_deficit: "pension and other retirement deficits",
  pension_deficit_current: "pension and other retirement deficits due within a year",
  preferred_shares: "preferred shares",
  minority_interests: "non-controlling interests",
  cover_shares: "shares on the report\u2019s cover",
  diluted_average: "the year\u2019s average shares with options and awards",
  basic_average: "the year\u2019s average shares",
} as const;
type Figure = keyof typeof FIGURES;
const COUNTS: readonly Figure[] = ["cover_shares", "diluted_average", "basic_average"];
export type Figures = { [F in Figure]?: string };

/** The held source values that a suggestion simply is (section 4m, c), as the rules' settings have them, each with its day or its table's date. */
export type Held = { equity_premium: string | null; equity_premium_day: string | null; beta_unlevered: string | null; beta_group: string | null; beta_of: string | null; debt_spread: string | null; debt_rating: string | null; debt_spread_of: string | null };
/** What a valuation stands on, on one day: all of it stored, none of it calculated. */
export type Basis = Held & { price: string | null; price_day: string | null; risk_free: string | null; risk_free_day: string | null; report: string | null; report_end: string | null; figures: Figures; /** Which document of stored figures it was. */ document_print: string | null; rules_version: number; site_version: string | null };
export type SavedRow = Omit<Basis, "figures" | "rules_version"> & { id: string; created_at: string; name: string; state: "saved" | "put away" | "brought back"; inputs: string | null; methods: string[] | null; depth: string | null; figures: Figures | null; rules_version: number | null };
export type SavedCase = { id: string; name: string; /** The day it was saved, in words. */ day: string; inputs: string; methods: Method[]; basis: Basis };
/** A name of the list with its newest version and the ones before it. */
export type Named = { name: string; newest: SavedCase; earlier: SavedCase[] };
export type Saved =
  | { is: "ready"; listed: Named[]; away: Named[]; now: Basis | null }
  /** The table is not there yet: the change of the database has not been made. */
  | { is: "not yet" }
  | { is: "failed" };

/** The owner's own day: after midnight in Tbilisi the UTC day is still the one before. */
const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tbilisi" });
const isMethod = (one: string): one is Method => METHODS.some((known) => known === one);

function caseOf({ id, name, created_at, inputs, methods, ...row }: SavedRow): SavedCase | null {
  if (inputs === null || methods === null || row.rules_version === null) return null;
  return { id, name, day: formatDate(DAY.format(new Date(created_at))), inputs, methods: methods.filter(isMethod), basis: { ...row, figures: row.figures ?? {}, rules_version: row.rules_version } };
}

/** The names of a company's rows, newest first; the newest row of a name says whether it is put away. */
export function namesOf(rows: SavedRow[]): { listed: Named[]; away: Named[] } {
  const byName = new Map<string, SavedRow[]>();
  for (const row of [...rows].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.created_at.localeCompare(a.created_at))) byName.set(row.name, [...(byName.get(row.name) ?? []), row]);
  const listed: Named[] = [], away: Named[] = [];
  for (const [name, its] of byName) {
    const [newest, ...earlier] = its.filter(({ state }) => state === "saved").map(caseOf).filter((one) => one !== null);
    if (newest) (its[0].state === "put away" ? away : listed).push({ name, newest, earlier });
  }
  // a name brought back stands where its newest saved version stands
  const at = new Map(rows.map((row) => [row.id, row.created_at]));
  const newestFirst = (a: Named, b: Named) => Date.parse(at.get(b.newest.id)!) - Date.parse(at.get(a.newest.id)!);
  return { listed: listed.sort(newestFirst), away: away.sort(newestFirst) };
}
export const caseIn = (saved: Saved, id: string | null): SavedCase | null =>
  saved.is === "ready" && id !== null ? ([...saved.listed, ...saved.away].flatMap(({ newest, earlier }) => [newest, ...earlier]).find((one) => one.id === id) ?? null) : null;

/** A name as it is stored, or null: outside input. One line of 1 to 60 characters; no control character, and none that turns the reading direction. */
export function cleanName(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 1000) return null;
  const name = raw.trim().replace(/ {2,}/g, " ");
  return name && [...name].length <= LONGEST_NAME && !/[\p{Cc}\p{Cs}\u2028\u2029\u200e\u200f\u202a-\u202e\u2066-\u2069]/u.test(name) ? name : null;
}

/** The inputs of a case as the address carries them, read by the address's own reader and written by its own writer; null: something is not of the list. */
export function cleanInputs(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > LONGEST_INPUTS) return null;
  const { mine, which, wrong } = readAddress(raw);
  if (wrong.length || [...new URLSearchParams(raw).keys()].some((name) => !ofAddress(name))) return null;
  const inputs = inputsOf(mine, which);
  return inputs.length <= LONGEST_INPUTS ? inputs : null;
}
export const inputsOf = (mine: Mine, which: Case): string => writeAddress("", mine, which).slice(1);

/** What of a saved case is no longer an input of the page, and so is not used. */
export function notUsed(inputs: string): string[] {
  const gone = [...new Set(new URLSearchParams(inputs).keys())].filter((name) => !ofAddress(name));
  return [...gone.map((id) => `Not used: ${id} is no longer an input.`), ...readAddress(inputs).wrong.map((said) => `Not used: ${said}.`)];
}

/** The methods of a case that can be used now: the peers only while the owner's choice of them stands. */
export const usable = (methods: Method[], confirmed: boolean): Method[] => methods.filter((method) => method !== "peers" || confirmed);
/** The method of a case that cannot be used now, in words, and what stands there when the case has no other. `shown`: the methods on the page. */
export function methodsNotUsed({ methods }: Pick<SavedCase, "methods">, confirmed: boolean, shown: Method[]): string | null {
  const fit = usable(methods, confirmed);
  if (fit.length === methods.length) return null;
  const names = (of: Method[]) => of.map((method) => METHOD_WORDS[method].name).join(", ");
  return `Not used: ${names(methods.filter((method) => !fit.includes(method)))}. No peers of this company are confirmed.${fit.length ? "" : ` Shown in its place: ${names(shown)}.`}`;
}

/** The page's address with a saved case in place of the values it held; whatever else it holds stays. */
export function openedAddress(search: string, { id, inputs }: Pick<SavedCase, "id" | "inputs">): string {
  const { mine, which } = readAddress(inputs);
  const params = new URLSearchParams(search);
  params.set(SAVED, id);
  return writeAddress(`?${params}`, mine, which); // in the order the page itself writes it, so that it is not written a second time
}
export const savedId = (search: string): string | null => new URLSearchParams(search).get(SAVED);

/** A stored number as text: thousands parted, and as many digits after the point as it has, two at most. */
export function amount(text: string): string {
  const value = Number(text);
  const digits = Number.isInteger(value) ? 0 : Math.min(2, (String(value).split(".")[1] ?? "").length);
  return formatValue(value, "", digits);
}
export const priceText = (price: string): string => `$${formatValue(Number(price), "")}`;
const rate = (text: string) => formatValue(Number(text), "%");
const plain = (text: string) => formatValue(Number(text), "");

/** What has changed since the day of the case, one entry each, in words: the price, the risk-free rate, a newer report and its amounts, the held source values, the rules. */
export function changesSince(then: Basis, now: Basis): string[] {
  const moved = (name: string, was: string | null | undefined, is: string | null | undefined, words: (text: string) => string, none = "not stored"): string[] => {
    const [a, b] = [was, is].map((text) => (text == null ? none : trueMinus(words(text))));
    return a === b ? [] : [`${name} ${a} \u2192 ${b}`];
  };
  const figures = (Object.keys(FIGURES) as Figure[]).flatMap((id) => moved(FIGURES[id], then.figures[id], now.figures[id], (text) => `${COUNTS.includes(id) ? "" : "$"}${amount(text)} million`));
  // a value and the row of the table it stands in; the same row out of a newer table is no change
  const from = (value: string | null, row: string | null, words: (text: string) => string) => (value === null ? null : `${words(value)} (${row})`);
  const as = (text: string) => text;
  const report = then.report === now.report && then.report_end === now.report_end ? [] : [`a newer report: ${then.report ?? "none"} \u2192 ${now.report ?? "none"}`];
  // of the same report, but not the same document: some stored figure is another one, perhaps one that has no name here (a year of the history)
  const anew = !report.length && then.document_print !== now.document_print ? ["the stored figures of its filings were read anew"] : [];
  return [
    ...moved("the price", then.price, now.price, priceText),
    ...moved("the risk-free rate", then.risk_free, now.risk_free, rate),
    ...report,
    ...figures,
    ...moved("the equity risk premium", then.equity_premium, now.equity_premium, rate),
    ...moved("the industry\u2019s beta without debt", from(then.beta_unlevered, then.beta_group, plain), from(now.beta_unlevered, now.beta_group, plain), as, "none"),
    ...moved("the default spread of its rating", from(then.debt_spread, then.debt_rating, rate), from(now.debt_spread, now.debt_rating, rate), as, "not from its table"),
    ...anew,
    ...(then.rules_version === now.rules_version ? [] : [`the rules: version ${then.rules_version} \u2192 ${now.rules_version}`]),
  ];
}

export const SAVED_WORDS = {
  save: "Save my case",
  mine: "My valuations",
  notYet: "\u201cSave my case\u201d and \u201cMy valuations\u201d come with the next change of the database.",
  failed: "Your saved valuations could not be read. Open the page again to try once more.",
  none: "Nothing saved yet. \u201cSave my case\u201d keeps your inputs under a name; the values are calculated anew each time.",
  valued: ({ day, basis: { price } }: SavedCase) => (price === null ? `Valued on ${day}, without a stored price` : `Valued on ${day} at a price of ${priceText(price)}`),
  now: (now: Basis | null) => (now?.price && now.price_day ? `Price now ${priceText(now.price)}, the close of ${formatDate(now.price_day)}` : "No price is stored now"),
  since: (day: string, changes: string[]) => (changes.length ? `Since you saved this on ${day}: ${changes.join("; ")}.` : `Nothing has changed since ${day}.`),
  unknown: "What has changed since could not be read.",
  moved: "The inputs on this page are no longer those of the saved case.",
  gone: "The saved case this address names is not among yours.",
  versions: (then: string, now: string) => `Saved with version ${then} of the site, calculated now with version ${now}.`,
};
