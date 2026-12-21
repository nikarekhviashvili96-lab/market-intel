// One colour per ticker, the same in the allocation bar, the weight list and the chart (theme variables, light and dark).
const COLORS = ["--chart-1", "--chart-2", "--chart-3", "--chart-4", "--chart-5", "--chart-6", "--chart-7"];

/** DESIGN.md: five coloured slots, then "Other" in grey (REQ-1618). */
export const OTHER_COLOR = "var(--cat-other)";
const SLOTS = 5;

export function colorAt(i: number): string {
  return i >= 0 && i < SLOTS ? `var(${COLORS[i]})` : OTHER_COLOR;
}
