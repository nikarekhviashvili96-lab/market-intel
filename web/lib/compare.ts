// "How the markets compare" on the page Today (SPEC-0023 REQ-2308): four funds the Overview already shows, each line
// starting at 100 on the first day of the period on which all of them have a close. Pure: the page hands the stored
// closes over once, and a period switch is worked out here in the browser, with no read. Which funds: compare-funds.ts,
// on the server.
import type { Point } from "./observations";
import { monthsBefore } from "./company/ranges";

export const PERIODS = ["1M", "3M", "1Y"] as const;
export type Period = (typeof PERIODS)[number];
const MONTHS: Record<Period, number> = { "1M": 1, "3M": 3, "1Y": 12 };

export type Compared = {
  rows: Record<string, string | number | null>[];
  /** The day every line reads 100. */
  start: string | null;
  last: Record<string, number>;
  /** The funds without a close in the period. */
  missing: string[];
};

export function compareLines(funds: readonly { id: string; points: readonly Point[] }[], period: Period, /** Which line is left out while no day is shared by all: the one with the fewest closes (the page Today), or the one whose closes end earliest (Companies' Compare, where a line that stopped must not push out a live one). */ leave: "fewest" | "earliest" = "fewest"): Compared {
  const newest = funds.map((f) => f.points.at(-1)?.date ?? "").reduce((a, b) => (b > a ? b : a), "");
  const from = newest ? monthsBefore(newest, MONTHS[period]) : "";
  let drawn = funds.map((f) => ({ id: f.id, points: f.points.filter((p) => p.date >= from) })).filter((f) => f.points.length > 0);
  let start: string | undefined;
  // the first day all have; should there be none, the fund with the fewest closes is left out and it is asked again
  while (drawn.length && !(start = drawn[0].points.find((p) => drawn.every((f) => f.points.some((q) => q.date === p.date)))?.date)) {
    const ends = (f: (typeof drawn)[number]): string => f.points.at(-1)!.date;
    const out = leave === "fewest" ? drawn.reduce((a, b) => (b.points.length < a.points.length ? b : a)) : drawn.reduce((a, b) => (ends(b) < ends(a) || (ends(b) === ends(a) && b.points.length < a.points.length) ? b : a));
    drawn = drawn.filter((f) => f !== out);
  }
  const rows = new Map<string, Compared["rows"][number]>();
  const last: Record<string, number> = {};
  for (const f of drawn) {
    const base = f.points.find((p) => p.date === start)!.value;
    for (const p of f.points) {
      if (p.date < start!) continue;
      const row = rows.get(p.date) ?? { date: p.date, ...Object.fromEntries(drawn.map((d) => [d.id, null])) };
      row[f.id] = last[f.id] = Math.round((p.value / base) * 10_000) / 100;
      rows.set(p.date, row);
    }
  }
  return {
    rows: [...rows.values()].sort((a, b) => (String(a.date) < String(b.date) ? -1 : 1)),
    start: start ?? null,
    last,
    missing: funds.filter((f) => !drawn.some((d) => d.id === f.id)).map((f) => f.id),
  };
}
