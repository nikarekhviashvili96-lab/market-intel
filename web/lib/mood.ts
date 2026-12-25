// "Market mood" (SPEC-0023 REQ-2305, §4.3): the site's own yardstick from 0 (fear) to 100 (greed), worked out from stored
// series — never a forecast. Pure. Only the calculation: nothing on the site uses it until the owner has seen its test on
// stored history and said yes (PLAN-0008 T11's stop, AC-2312). The same rules in SQL, for that test:
// docs/perf/market-mood-test.sql.
import type { Point } from "./observations";

export const MOOD_IDS = ["VIXCLS", "SPY", "AGG", "GLD", "DGS10", "DGS2"] as const;
export type MoodInput = Record<(typeof MOOD_IDS)[number], readonly Point[]>;
export type MoodPart = {
  id: "vix" | "trend" | "bonds" | "gold" | "curve";
  /** What a higher x means. */
  higher: "fear" | "greed";
  x: number | null;
  /** The day of x: the part's latest on or before the mood's day. */
  date: string | null;
  /** 0–100, not rounded; null when the part is missing. */
  score: number | null;
  /** Why the part takes no part, or null. */
  missing: string | null;
};
export type Mood = { day: string; parts: MoodPart[]; present: number; average: number | null; number: number | null; word: string | null };

const AVERAGE_OF = 125;
const CHANGE_OVER = 20;
const WINDOW = 504;
const NEEDED = 252;
const MAX_AGE_DAYS = 4;
const PARTS_NEEDED = 3;

/** Subtraction leaves dust in the last binary digits, and equal values must count as ties. */
const clean = (x: number) => Math.round(x * 1e10) / 1e10;

/** The dates both series hold, in order. */
function both(a: readonly Point[], b: readonly Point[]): { date: string; a: number; b: number }[] {
  const other = new Map(b.map((p) => [p.date, p.value]));
  return a.flatMap((p) => (other.has(p.date) ? [{ date: p.date, a: p.value, b: other.get(p.date)! }] : []));
}

/** a's change over 20 places of the pair's own list minus b's, in percentage points. */
function changeGap(a: readonly Point[], b: readonly Point[]): Point[] {
  const days = both(a, b);
  return days.slice(CHANGE_OVER).map((d, i) => ({ date: d.date, value: clean((d.a / days[i].a - d.b / days[i].b) * 100) }));
}

function againstAverage(points: readonly Point[]): Point[] {
  return points.slice(AVERAGE_OF - 1).map((p, i) => {
    const mean = points.slice(i, i + AVERAGE_OF).reduce((sum, q) => sum + q.value, 0) / AVERAGE_OF;
    return { date: p.date, value: clean(p.value / mean - 1) };
  });
}

function part(id: MoodPart["id"], higher: MoodPart["higher"], xs: readonly Point[], day: string): MoodPart {
  const upTo = xs.filter((p) => p.date <= day);
  const last = upTo.at(-1);
  if (!last) return { id, higher, x: null, date: null, score: null, missing: "no value is stored" };
  const seen = { id, higher, x: last.value, date: last.date };
  if (Date.parse(day) - Date.parse(last.date) > MAX_AGE_DAYS * 86_400_000) return { ...seen, score: null, missing: `no value since ${last.date}` };
  const window = upTo.slice(-WINDOW);
  if (window.length < NEEDED) return { ...seen, score: null, missing: `only ${window.length} of the ${NEEDED} days it needs are stored` };
  const share = (100 * window.filter((p) => p.value <= last.value).length) / window.length;
  return { ...seen, score: higher === "fear" ? 100 - share : share, missing: null };
}

export function moodWord(n: number): string {
  return n <= 24 ? "Extreme fear" : n <= 44 ? "Fear" : n <= 55 ? "Neutral" : n <= 75 ? "Greed" : "Extreme greed";
}

/** The mood on the latest day with a stored SPY close; null without one. Every series oldest first. */
export function moodOn(input: MoodInput): Mood | null {
  const day = input.SPY.at(-1)?.date;
  if (!day) return null;
  const parts = [
    part("vix", "fear", input.VIXCLS, day),
    part("trend", "greed", againstAverage(input.SPY), day),
    part("bonds", "greed", changeGap(input.SPY, input.AGG), day),
    part("gold", "fear", changeGap(input.GLD, input.SPY), day),
    part("curve", "greed", both(input.DGS10, input.DGS2).map((d) => ({ date: d.date, value: clean(d.a - d.b) })), day),
  ];
  const scores = parts.flatMap((p) => (p.score === null ? [] : [p.score]));
  const average = scores.length >= PARTS_NEEDED ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
  const number = average === null ? null : Math.floor(average + 0.5);
  return { day, parts, present: scores.length, average, number, word: number === null ? null : moodWord(number) };
}
