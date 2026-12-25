// The three lari cards of the page Today (SPEC-0023 REQ-2303): the National Bank of Georgia's official rate in force
// today, the change against the rate before it in words — never green or red — and the rates of the past year.
import { formatValue } from "./format";
import type { Point } from "./observations";

export const LARI_CARDS = [
  { id: "NBGGELUSD", name: "US dollar" },
  { id: "NBGGELEUR", name: "Euro" },
  { id: "NBGGELGBP", name: "Pound" },
] as const;

export type LariCard = {
  rate: string;
  /** The day the rate applies from. */
  date: string;
  /** Null when only one rate is stored. */
  change: { words: "Lari stronger by" | "Lari weaker by"; amount: string; pct: string } | { words: "Unchanged"; amount: null; pct: null } | null;
  line: Point[];
};

/** `points` oldest first, dated by the day each rate applies from; `today` the calendar day in Tbilisi. The bank
 *  publishes a rate a day ahead, so a later row than today's is not in force yet. Null: no rate in force. */
export function lariCard(points: readonly Point[], today: string): LariCard | null {
  const known = points.filter((p) => p.date <= today);
  const now = known.at(-1);
  if (!now) return null;
  const before = known.at(-2);
  let change: LariCard["change"] = null;
  if (before) {
    const amount = formatValue(Math.abs(now.value - before.value), "", 4);
    // fewer lari for one dollar: the lari is stronger
    change = amount === "0.0000"
      ? { words: "Unchanged", amount: null, pct: null }
      : { words: now.value < before.value ? "Lari stronger by" : "Lari weaker by", amount, pct: formatValue(Math.abs(now.value / before.value - 1) * 100, "%") };
  }
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - 365 * 86_400_000).toISOString().slice(0, 10);
  return { rate: formatValue(now.value, "", 4), date: now.date, change, line: known.filter((p) => p.date >= from) };
}
