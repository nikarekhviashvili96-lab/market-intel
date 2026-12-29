// The short summary on top of a company's page (SPEC-0026 REQ-2617, first half): at most three sentences, put together from fixed
// forms and the stored measures — what changed, how it stands against its own five years, and a failed audit check. It carries no
// view on the price: checkSummary refuses a text that does, and writeSummary leaves out a sentence it refuses, but never the word
// that an audit check failed. The company's name is never in it, because a name may be one of the words it may not use.
import { longMoney, percent } from "./words";

/** One stored result, for one fiscal year; `value` null when the cell is empty. */
export type Point = { year: number; value: number | null };
export type SummaryFacts = {
  /** The fiscal years shown, oldest first; the last is the one spoken of. */
  revenue: Point[];
  growth: Point[];
  margin: Point[];
  netDebt: Point[];
  /** Every audit check that stands as failed, the newest period first; `when` is "fiscal 2026" or "the period to Sep 30, 2026". */
  failed: { name: string; when: string }[];
};

export const MOST_SENTENCES = 3;

const at = (points: Point[], year: number): number | null => points.find((p) => p.year === year)?.value ?? null;

/** An amount in the summary: whole dollars would read there as a price, so a small one is only said to be small. */
const amount = (value: number): string => (value < 999_500 ? "less than $1 million" : longMoney(value));

function changed(facts: SummaryFacts, year: number): string {
  const [revenue, growth, before] = [at(facts.revenue, year), at(facts.growth, year), at(facts.growth, year - 1)];
  if (revenue === null) return `The reports give no revenue for fiscal ${year}.`;
  if (revenue === 0) return `The reports give a revenue of zero for fiscal ${year}.`;
  if (growth === null) return `Revenue was ${amount(revenue)} in fiscal ${year}.`;
  const [now, then] = [percent(Math.abs(growth)), before === null ? null : percent(Math.abs(before))];
  const moved = now === "0.0%" ? `Revenue was about the same as a year earlier, ${amount(revenue)}` : `Revenue ${growth > 0 ? "grew" : "fell"} ${now} to ${amount(revenue)}`;
  const earlier = then === null || before === null ? "" : then === "0.0%" ? ", after a year without growth" : `, after ${before > 0 ? "growing" : "falling"} ${then} the year before`;
  return `${moved} in fiscal ${year}${earlier}.`;
}

function standing(facts: SummaryFacts, year: number): string | null {
  const now = at(facts.margin, year);
  if (now === null) return null;
  const known = facts.margin.flatMap((p) => (p.value === null ? [] : [{ year: p.year, value: p.value }]));
  const start = `Operating margin was ${percent(now)}`;
  if (known.length < 3) return `${start}.`;
  const lowest = known.reduce((a, b) => (b.value < a.value ? b : a));
  const highest = known.reduce((a, b) => (b.value > a.value ? b : a));
  const years = `the ${known.length === 5 ? "five" : known.length === 4 ? "four" : "three"} years shown`;
  if (percent(lowest.value) === percent(highest.value)) return `${start}, the same as in ${years}.`;
  if (highest.year === year) return `${start}, the highest of ${years}.`;
  if (lowest.year === year) return `${start}, the lowest of ${years}.`;
  return `${start}, between ${percent(lowest.value)} in ${lowest.year} and ${percent(highest.value)} in ${highest.year}, the ends of ${years}.`;
}

const FAILURE = "An audit check failed";

function failure({ failed }: SummaryFacts): string | null {
  if (!failed.length) return null;
  const others = failed.length - 1;
  return `${FAILURE} for ${failed[0].when}, “${failed[0].name}”${others ? `, and ${others} more did` : ""}: read the figures with care.`;
}

function debt(facts: SummaryFacts, year: number): string | null {
  const now = at(facts.netDebt, year);
  if (now === null) return null;
  const start = `At the end of fiscal ${year}`;
  if (now === 0) return `${start} its debt and its cash and short-term investments were equal.`;
  return now > 0 ? `${start} it had ${amount(now)} of debt after taking off its cash and short-term investments.` : `${start} it had more cash and short-term investments than debt, by ${amount(-now)}.`;
}

export function summarySentences(facts: SummaryFacts): string[] {
  const year = facts.revenue.at(-1)?.year;
  if (year === undefined) return [];
  // a failed check always has its place: the debt gives way to it
  return [changed(facts, year), standing(facts, year), failure(facts) ?? debt(facts, year)].filter((s) => s !== null);
}

/** The words of a view on the price; the sentences of the playbooks may not hold them either. */
export const VIEWS_ON_PRICE: readonly (readonly [RegExp, string])[] = [
  [/\b(cheap|expensive|under-?valu|over-?valu|buy|bought|sell|sold|hold|held|upside|downside|target)\w*/i, "a word of a view on the price"],
  [/\b(price[sd]?|pricing|valu(?:e[sd]?|ation|ations|ing)|multiples?|worth|market cap\w*|per share|earnings yield|quot(?:e|ed|es))\b/i, "a price or a value"],
  [/\b(p\/?e|ev|ev\/\w+)\b|\d\s?[x×](?![\w])|\d\s+times\b|\btimes\s+(?:earnings|revenue|sales|ebitda|profit)/i, "a multiple"],
];
const FORBIDDEN: readonly (readonly [RegExp, string])[] = [
  ...VIEWS_ON_PRICE,
  [/[$€£₾]\s?[\d.,]*\d(?!\s?(?:million|billion|trillion)\b)(?![\d.,]*\d)/, "an amount that reads as a price"],
];

/** Why these sentences may not be shown, or null when they may (REQ-2617, AC-2619). */
export function checkSummary(sentences: readonly string[]): string | null {
  const text = sentences.join(" ");
  // a point inside a number ends no sentence
  if (sentences.length > MOST_SENTENCES || (text.match(/[.!?](?=\s|$)/g) ?? []).length > MOST_SENTENCES) return "more than three sentences";
  return FORBIDDEN.find(([pattern]) => pattern.test(text))?.[1] ?? null;
}

/** The sentences that may be shown, or null when none may. A refused one is left out by itself; a failed audit check is always told,
 *  without its name when the name is what the check refuses. */
export function writeSummary(sentences: readonly string[]): string[] | null {
  const kept = sentences.flatMap((sentence) => (checkSummary([sentence]) === null ? [sentence] : sentence.startsWith(FAILURE) ? [`${FAILURE}: read the figures with care.`] : []));
  return kept.length && checkSummary(kept) === null ? kept : null;
}
