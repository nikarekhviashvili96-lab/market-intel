// A tile's 1-year line (SPEC-0002 REQ-105): plain SVG drawn on the server, no axes, with a soft fill under it and a
// dot on the latest value. Green when the line ends at or above where it starts, red when below (D-039, owner
// 2026-12-08) — the same up/down colours as the change badges.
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
  const end = d.slice(d.lastIndexOf("L") + 1).split(",").map(Number);
  const color = points[points.length - 1].value >= points[0].value ? "var(--up)" : "var(--down)";
  return (
    <svg viewBox="-1 -2 102 32" preserveAspectRatio="none" className="h-9 w-full overflow-visible" aria-hidden="true" data-points={points.length} data-trend={color === "var(--up)" ? "up" : "down"}>
      <path d={`${d} L100,30 L0,30 Z`} fill={color} fillOpacity={0.08} stroke="none" />
      <path d={d} fill="none" stroke={color} strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      <circle cx={end[0]} cy={end[1]} r={1.6} fill={color} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
