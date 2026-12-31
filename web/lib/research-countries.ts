// The countries of Research (the owner's order of 2026-12-30, part 1, points 7 and 8): the list, how a name is found in it,
// and its flag. The list is a file of our own site, research-countries.json — one line a country: its code, its flag's
// proportion, its English name, its Georgian name, then its other names; where each came from:
// docs/domain/country-photos-and-flags.md. The form's browser code and the server read this one file, so the browser's
// suggestions and the server's refusal cannot differ. No AI and no outside service.
import type { Flag } from "./country-faces";
import list from "./research-countries.json";

export type Country = { flag: Flag; name: string };
type Known = Country & { names: string[] };

/** What two spellings of one name share: accents, case, dots and hyphens aside, "&" as "and". */
const fold = (name: string) =>
  name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/(?:&\s*)+/g, " and ").replace(/['’.]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/^the(?: |$)/, "");

/** "Trinidad and Tobago" is found without its "and" too. */
const spelt = (names: string[]) => [...names, ...names.filter((name) => name.includes(" and ")).map((name) => name.replace(" and ", " "))];

const COUNTRIES: readonly Known[] = (list as [string, number, string, string, ...string[]][])
  .map(([code, ratio, name, ...others]) => ({ flag: { code, ratio }, name, names: spelt([name, ...others].map(fold)) }))
  .sort((a, b) => a.name.localeCompare(b.name, "en"));

const MOST_SHOWN = 8;
const INSIDE = 4;

/** How well a name answers what was typed: 0 whole, 1 the start of the country's English or Georgian name, 2 the start of
 *  another name, 3 the start of a later word, 4 inside; null not at all. */
function rank({ names }: Known, typed: string): number | null {
  if (names.includes(typed)) return 0;
  const start = names.findIndex((name) => name.startsWith(typed));
  if (start >= 0) return start < 2 ? 1 : 2;
  if (names.some((name) => name.includes(` ${typed}`))) return 3;
  return typed.length > 1 && names.some((name) => name.includes(typed)) ? INSIDE : null;
}

/** The fewest letters written wrong, left out, put in or swapped with the next one that make `typed` the whole of `name`,
 *  and the fewest that make it a start of it; more than two are not counted. */
function mistakes(typed: string, name: string): { whole: number; start: number } {
  let before: number[] = [];
  let last = Array.from({ length: name.length + 1 }, (_, j) => j);
  let least = 0;
  for (let i = 1; i <= typed.length; i++) {
    const row = [i];
    let lowest = i;
    for (let j = 1; j <= name.length; j++) {
      let far = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (typed[i - 1] === name[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && typed[i - 1] === name[j - 2] && typed[i - 2] === name[j - 1]) far = Math.min(far, before[j - 2] + 1);
      row.push(far);
      if (far < lowest) lowest = far;
    }
    if (lowest > 2 && least > 2) return { whole: Infinity, start: Infinity }; // it can only grow
    [before, last, least] = [last, row, lowest];
  }
  return { whole: last[name.length], start: least };
}

/** One mistake is forgiven, two in eight letters or more; in fewer than four letters none, for there every name is near. */
const forgiven = (letters: number) => (letters < 4 ? 0 : letters < 8 ? 1 : 2);

/** The mistakes that make `typed` the whole of one of the country's names, where they are forgiven. */
const wholeMistakes = ({ names }: Known, typed: string): number =>
  Math.min(...names.map((name) => {
    const most = forgiven(name.length);
    if (!most || Math.abs(name.length - typed.length) > most) return Infinity;
    const { whole } = mistakes(typed, name);
    return whole <= most ? whole : Infinity;
  }));

/** The countries whose whole name was typed with a small mistake, the nearest first. */
const nearlyWhole = (typed: string): Placed[] =>
  COUNTRIES.map((country) => ({ country, place: wholeMistakes(country, typed) })).filter(({ place }) => place < Infinity);

/** The countries of which a name was begun with a small mistake. */
const nearlyBegun = (typed: string): Placed[] =>
  COUNTRIES.map((country) => ({ country, place: Math.min(...country.names.map((name) => mistakes(typed, name.slice(0, typed.length + 2)).start)) })).filter(({ place }) => place <= forgiven(typed.length));

type Placed = { country: Known; place: number };
const inOrder = (found: Placed[]) => found.sort((a, b) => a.place - b.place).map(({ country }) => country);

const matches = (typed: string): Placed[] =>
  COUNTRIES.flatMap((country) => {
    const place = rank(country, typed);
    return place === null ? [] : [{ country, place }];
  });

/** Without "Republic of" in front, for a name that is not in the list with it. */
const short = (words: string) => fold(words.replace(/^republic of /, ""));

/** What the field suggests, the best first. A small typing mistake is looked for only when no name begins with what was typed,
 *  nor a word of one: letters in the middle of a name are a weak sign ("Inia" stands in "Ethiopia", and India was meant). */
export function searchCountries(typed: string): Country[] {
  return suggested(fold(typed)).slice(0, MOST_SHOWN);
}
function suggested(words: string): Known[] {
  if (!words) return [];
  const found = matches(words);
  if (!found.length && short(words) !== words) return suggested(short(words));
  if (found.some(({ place }) => place < INSIDE)) return inOrder(found);
  const begun = found.length ? [] : nearlyBegun(words);
  return [...new Set([nearlyWhole(words), begun, found].flatMap(inOrder))];
}

/** The country Enter takes when no row is marked: the one named whole; else a single suggestion, when its English or Georgian
 *  name begins with what was typed or a whole name nearly is it. Any other single row may be far from what was meant. */
export function countryForEnter(typed: string): Country | null {
  const named = countryNamed(typed);
  const rows = suggested(fold(typed));
  if (named || rows.length !== 1) return named;
  const isMeant = [fold(typed), short(fold(typed))].some((words) => rows[0].names.slice(0, 2).some((name) => name.startsWith(words)) || wholeMistakes(rows[0], words) < Infinity);
  return isMeant ? rows[0] : null;
}

/** The country whose name this is: the English, the Georgian or another one, whole. A name several share ("Korea") is none's. */
export function countryNamed(name: string): Country | null {
  const words = fold(name);
  const called = (whole: string) => COUNTRIES.find((country) => country.names.includes(whole));
  return called(words) ?? called(short(words)) ?? null;
}

/** As countryNamed, and a whole name with a mistake too, for a report stored before the field knew the list. Nobody confirms
 *  this one, so it is stricter than the suggestions: one letter ("St. Martin" is two from St. Maarten), and no other country near. */
export function countryMeant(name: string): Country | null {
  const words = fold(name);
  const named = countryNamed(name);
  if (named || !words || matches(words).length) return named;
  const found = nearlyWhole(words);
  return found.length === 1 && found[0].place === 1 ? found[0].country : null;
}
