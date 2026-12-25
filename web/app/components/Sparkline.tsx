// A tile's 1-year line (SPEC-0002 REQ-105): plain SVG drawn on the server, no axes: a 1.5 px line in ink2 and a
// dot (r = 3) on the latest value, ringed with the surface it sits on (--spark-surface, the panel by default). Only the
// dot takes the up/down colour — up when the line ends at or above where it starts (DESIGN.md section 5, "Sparkline").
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

/** `neutral`: the line alone, without the coloured dot — a rate whose rise is neither good nor bad (the lari cards). */
export default function Sparkline({ points, neutral = false }: { points: Point[]; neutral?: boolean }) {
  const d = sparkPath(points, 100, 28);
  if (!d) return null;
  const end = d.slice(d.lastIndexOf("L") + 1).split(",").map(Number);
  const up = points[points.length - 1].value >= points[0].value;
  return (
    <span className="relative block h-9 w-full">
      <svg viewBox="-1 -2 102 32" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden="true" data-points={points.length} data-trend={neutral ? undefined : up ? "up" : "down"}>
        <path d={d} fill="none" stroke="var(--ink-2)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      </svg>
      {neutral ? null : (
        <span
          aria-hidden="true"
          data-testid="spark-dot"
          className="absolute size-[6px] -translate-x-1/2 -translate-y-1/2 rounded-full ring-[1.5px] ring-[var(--spark-surface,var(--panel))]"
          style={{ left: `${(((end[0] + 1) / 102) * 100).toFixed(2)}%`, top: `${(((end[1] + 2) / 32) * 100).toFixed(2)}%`, background: up ? "var(--up)" : "var(--down)" }}
        />
      )}
    </span>
  );
}
