// A tile's 1-year line (SPEC-0002 REQ-105): plain SVG drawn on the server, no axes; the theme's accent colour.
import type { Point } from "@/lib/observations";
import { toTime } from "@/lib/time-axis";

export function sparkPath(points: Point[], width: number, height: number): string {
  if (points.length < 2) return "";
  const values = points.map((p) => p.value);
  const lo = Math.min(...values);
  const span = Math.max(...values) - lo || 1;
  // x by date on the same UTC time scale as the charts (lib/time-axis.ts), so a gap in the data is a gap in time
  const t0 = toTime(points[0].date);
  const tSpan = toTime(points[points.length - 1].date) - t0 || 1;
  return points
    .map((p, i) => {
      const x = ((toTime(p.date) - t0) / tSpan) * width;
      const y = height - ((p.value - lo) / span) * height;
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

export default function Sparkline({ points }: { points: Point[] }) {
  const d = sparkPath(points, 100, 28);
  if (!d) return null;
  return (
    <svg viewBox="-1 -1 102 30" preserveAspectRatio="none" className="h-8 w-full" aria-hidden="true">
      <path d={d} fill="none" stroke="var(--accent)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
