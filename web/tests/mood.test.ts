// SPEC-0023 AC-2310 (PLAN-0008 T11): "Market mood" worked out by hand on made-up series. Every expected number below was
// worked out from the rules of §4.3 before the code was written, not copied from it.
import { describe, expect, it } from "vitest";
import { moodOn, moodWord, type MoodInput } from "@/lib/mood";

/** `n` weekdays ending on `last`, oldest first. */
function weekdays(n: number, last: string): string[] {
  const out: string[] = [];
  for (const d = new Date(`${last}T00:00:00Z`); out.length < n; d.setUTCDate(d.getUTCDate() - 1)) {
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) out.push(d.toISOString().slice(0, 10));
  }
  return out.reverse();
}
const D = "2026-12-23"; // a Wednesday
const DAYS = weekdays(400, D);
const line = (days: string[], value: (i: number) => number) => days.map((date, i) => ({ date, value: value(i) }));

/**
 * The sample, 400 weekdays:
 *   VIX    1, 2, … 399, and 150 on D — a tie with the 150th day. 150 days at or below it, and D itself: 151 of 400,
 *          37.75 → higher means fear → 62.25
 *   SPY    100 every day, 101 on D. The average of its last 125 closes is (124 × 100 + 101) / 125 = 100.008;
 *          x = 101 / 100.008 − 1 = 0.0099192…, the highest of the part's 276 values (400 − 124) → 100
 *   AGG    50 every day: x = +1 − 0 = 1 point, the highest of 380 (400 − 20) → 100
 *   GLD    200 every day: x = 0 − 1 = −1 point, the lowest of 380 → 100/380 = 0.263157… → higher means fear → 99.736842…
 *   yields stop one day before D: 399 days, the 2-year always 4.25, the 10-year 4.35 on even places (0.10: 200 of
 *          them) and 4.45 on odd ones (0.20: 199). The last place, 398, is even: 200 of 399 at or below it → 50.125313…
 * The average: (62.25 + 100 + 100 + 99.736842 + 50.125313) / 5 = 82.422431 → 82, "Extreme greed".
 */
const sample = (): MoodInput => ({
  VIXCLS: line(DAYS, (i) => (i === 399 ? 150 : i + 1)),
  SPY: line(DAYS, (i) => (i === 399 ? 101 : 100)),
  AGG: line(DAYS, () => 50),
  GLD: line(DAYS, () => 200),
  DGS10: line(DAYS.slice(0, 399), (i) => (i % 2 ? 4.45 : 4.35)),
  DGS2: line(DAYS.slice(0, 399), () => 4.25),
});
const part = (m: ReturnType<typeof moodOn>, id: string) => m!.parts.find((p) => p.id === id)!;

describe("Market mood on a hand-worked sample", () => {
  it("each part's x, its score, its date, and the average", () => {
    const m = moodOn(sample())!;
    expect(m.day).toBe(D);
    expect(m.parts.map((p) => p.id)).toEqual(["vix", "trend", "bonds", "gold", "curve"]);
    const want: Record<string, [number, number, string]> = {
      vix: [150, 62.25, D],
      trend: [101 / 100.008 - 1, 100, D],
      bonds: [1, 100, D],
      gold: [-1, 100 - 100 / 380, D],
      curve: [0.1, 20000 / 399, DAYS[398]], // a FRED value one day behind SPY's
    };
    for (const [id, [x, score, date]] of Object.entries(want)) {
      const p = part(m, id);
      expect(p.x, id).toBeCloseTo(x, 9);
      expect(p.score, id).toBeCloseTo(score, 9);
      expect(p.date, id).toBe(date);
      expect(p.missing, id).toBeNull();
    }
    expect(m.average).toBeCloseTo(82.422431, 5);
    expect([m.number, m.word, m.present]).toEqual([82, "Extreme greed", 5]);
  });

  it("the change over 20 days counts places in the part's own list: a day only one series holds is not a place", () => {
    // SPY 100, 101, 102 …; AGG has no close 5 places before D, so 20 places back is SPY's 21st close before D
    const spy = line(DAYS, (i) => 100 + i);
    const agg = line(DAYS, () => 50).filter((_, i) => i !== 394);
    const m = moodOn({ ...sample(), SPY: spy, AGG: agg });
    expect(part(m, "bonds").x).toBeCloseTo((499 / 478 - 1) * 100, 9);
    // gold holds every day: SPY's 20th close before D
    expect(part(m, "gold").x).toBeCloseTo(-(499 / 479 - 1) * 100, 9);
  });

  it("only the last 504 values count", () => {
    // 96 old days at 1, then 503 days at 50 and D at 10: with the old days it would not be the lowest
    const m = moodOn({ ...sample(), VIXCLS: line(weekdays(600, D), (i) => (i < 96 ? 1 : i === 599 ? 10 : 50)) });
    expect(part(m, "vix").score).toBeCloseTo(100 - 100 / 504, 9);
  });
});

describe("a part that cannot be worked out", () => {
  it("fewer than 252 values: missing with its reason; 252 are enough", () => {
    const short = moodOn({ ...sample(), VIXCLS: sample().VIXCLS.slice(-251) })!;
    expect(part(short, "vix")).toMatchObject({ score: null, missing: "only 251 of the 252 days it needs are stored" });
    expect(short.present).toBe(4);
    expect(short.average).toBeCloseTo((100 + 100 + 100 - 100 / 380 + 20000 / 399) / 4, 8);
    expect(part(moodOn({ ...sample(), VIXCLS: sample().VIXCLS.slice(-252) }), "vix").score).not.toBeNull();
  });

  it("dated more than 4 calendar days before D: missing since that date; 4 days are still taken", () => {
    const upTo = (last: string) => sample().VIXCLS.filter((p) => p.date <= last);
    // D is Wednesday the 23rd: Friday the 18th is 5 days before it, a value on Saturday the 19th 4 days
    expect(part(moodOn({ ...sample(), VIXCLS: upTo("2026-12-18") }), "vix")).toMatchObject({ score: null, missing: "no value since 2026-12-18" });
    const four = [...upTo("2026-12-18"), { date: "2026-12-19", value: 20 }];
    expect(part(moodOn({ ...sample(), VIXCLS: four }), "vix")).toMatchObject({ date: "2026-12-19", missing: null });
  });

  it("nothing stored: missing; fewer than three parts: no number, only the parts", () => {
    const none = moodOn({ ...sample(), VIXCLS: [], DGS2: [] })!;
    expect(part(none, "vix")).toMatchObject({ x: null, score: null, missing: "no value is stored" });
    expect([none.present, none.number === null]).toEqual([3, false]);
    const two = moodOn({ ...sample(), VIXCLS: [], DGS2: [], GLD: [] })!;
    expect([two.present, two.number, two.word, two.average]).toEqual([2, null, null, null]);
    expect(two.parts).toHaveLength(5);
  });

  it("no SPY close: no day, so no mood at all; a value dated after D is not looked at", () => {
    expect(moodOn({ ...sample(), SPY: [] })).toBeNull();
    const later = { ...sample(), VIXCLS: [...sample().VIXCLS, { date: "2026-12-24", value: 1 }] };
    expect(part(moodOn(later), "vix")).toMatchObject({ x: 150, date: D });
  });
});

it("the word for a number, at every edge", () => {
  const words = [[0, "Extreme fear"], [24, "Extreme fear"], [25, "Fear"], [44, "Fear"], [45, "Neutral"], [55, "Neutral"], [56, "Greed"], [75, "Greed"], [76, "Extreme greed"], [100, "Extreme greed"]] as const;
  for (const [n, word] of words) expect(moodWord(n), String(n)).toBe(word);
});
