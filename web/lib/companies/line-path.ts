/** The path of a line through the points that are there; it breaks where a period has none. */
export const linePath = (points: readonly (readonly [number, number] | null)[]): string =>
  points.map((p, i) => (p ? `${points[i - 1] ? "L" : "M"}${p[0].toFixed(2)},${p[1].toFixed(2)}` : "")).join(" ").trim();
