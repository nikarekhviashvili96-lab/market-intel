// The short summary on top of a company's page (SPEC-0026 REQ-2617, first half): at most three sentences, put together from fixed
// forms and the stored measures — what changed, how it stands against its own five years, and a failed audit check. It carries no
// view on the price, and checkSummary refuses a text that does: such a text is not shown at all. The company's name is never in
// it, because a name may be one of the words it may not use.
import { longMoney, percent } from "./words";

/** One stored result, for one fiscal year; `value` null when the cell is empty. */
export type Point = { year: number; value: number | null };
export type SummaryFacts = {
  /** The fiscal years shown, oldest first; the last is the one spoken of. */
  revenue: Point[];
  growth: Point[];
  margin: Point[];
  netDebt: Point[];
  /** The failed audit checks of these years, the newest first. */
  failed: { name: string; year: number }[];
};

export const MOST_SENTENCES = 3;

const at = (points: Point[], year: number): number | null => points.find((p) => p.year === year)?.value ?? null;

function changed(facts: SummaryFacts, year: number): string {
  const [revenue, growth, before] = [at(facts.revenue, year), at(facts.growth, year), at(facts.growth, year - 1)];
  if (revenue === null) return `The reports give no revenue for fiscal ${year}.`;
  if (growth === null) return `Revenue was ${longMoney(revenue)} in fiscal ${year}.`;
  const [now, then] = [percent(Math.abs(growth)), before === null ? null : percent(Math.abs(before))];
  const moved = now === "0.0%" ? `Revenue was about the same as a year earlier, ${longMoney(revenue)}` : `Revenue ${growth > 0 ? "grew" : "fell"} ${now} to ${longMoney(revenue)}`;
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

function failure({ failed }: SummaryFacts): string | null {
  if (!failed.length) return null;
  const others = failed.length - 1;
  return `An audit check failed for fiscal ${failed[0].year}, “${failed[0].name}”${others ? `, and ${others} more did` : ""}: read the figures with care.`;
}

function debt(facts: SummaryFacts, year: number): string | null {
  const now = at(facts.netDebt, year);
  if (now === null) return null;
  if (now === 0) return "Its debt and its cash are equal.";
  const amount = longMoney(Math.abs(now));
  return now > 0 ? `After taking off its cash and short-term investments, it owes ${amount} of debt.` : `It has more cash and short-term investments than debt, by ${amount}.`;
}

export function summarySentences(facts: SummaryFacts): string[] {
  const year = facts.revenue.at(-1)?.year;
  if (year === undefined) return [];
  // a failed check always has its place: the debt gives way to it
  return [changed(facts, year), standing(facts, year), failure(facts) ?? debt(facts, year)].filter((s) => s !== null);
}

const FORBIDDEN: [RegExp, string][] = [
  [/\b(cheap|expensive|under-?valu|over-?valu|buy|bought|sell|sold|hold|held|upside|downside|target)\w*/i, "a word of a view on the price"],
  [/\b(price[sd]?|pricing|valu(?:e[sd]?|ation|ations|ing)|multiples?|worth|market cap\w*|per share|earnings yield|quot(?:e|ed|es))\b/i, "a price or a value"],
  [/\b(p\/?e|ev|ev\/\w+)\b|\d\s?[x×](?![\w])|\d\s+times\b|\btimes\s+(?:earnings|revenue|sales|ebitda|profit)/i, "a multiple"],
  [/[$€£₾]\s?[\d.,]*\d(?!\s?(?:million|billion|trillion)\b)(?![\d.,]*\d)/, "an amount that reads as a price"],
];

/** Why these sentences may not be shown, or null when they may (REQ-2617, AC-2619). */
export function checkSummary(sentences: readonly string[]): string | null {
  const text = sentences.join(" ");
  // a point inside a number ends no sentence
  if (sentences.length > MOST_SENTENCES || (text.match(/[.!?](?=\s|$)/g) ?? []).length > MOST_SENTENCES) return "more than three sentences";
  return FORBIDDEN.find(([pattern]) => pattern.test(text))?.[1] ?? null;
}
