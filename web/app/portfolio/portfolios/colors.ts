// One colour per ticker, the same in the donut, the weight bars and the chart (theme variables, light and dark).
const COLORS = ["--chart-1", "--chart-2", "--chart-3", "--chart-4", "--chart-5", "--chart-6", "--chart-7"];

export function colorAt(i: number): string {
  return i < COLORS.length ? `var(${COLORS[i]})` : `color-mix(in oklab, var(${COLORS[i % COLORS.length]}) 55%, var(--muted-foreground))`;
}
