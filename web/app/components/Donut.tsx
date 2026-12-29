// A small donut of shares (D-040: the News page's headlines by category), drawn on the server as plain SVG. The legend
// beside it names every slice with its count and share, so a colour is never the only way to tell them apart; a slice's
// hover title says the same. A 2-unit gap in the card's colour separates the slices.
export type Slice = { name: string; color: string; count: number };

const R = 40; // the ring's middle radius in a 100×100 box
const STROKE = 16;
const CIRC = 2 * Math.PI * R;

/** `shares`: the counts are already percentages (SPEC-0007 rebalancer), so the legend shows only the share. */
export default function Donut({ slices, label, shares = false }: { slices: Slice[]; label: string; shares?: boolean }) {
  const total = slices.reduce((sum, s) => sum + s.count, 0);
  if (total === 0) return null;
  const gap = slices.length > 1 ? 2 : 0;
  const starts = slices.map((_, i) => slices.slice(0, i).reduce((sum, s) => sum + (s.count / total) * CIRC, 0));
  return (
    <figure className="flex items-center gap-5" aria-label={label}>
      <svg viewBox="0 0 100 100" className="size-28 shrink-0 -rotate-90" role="img" aria-label={label}>
        <circle cx={50} cy={50} r={R} fill="none" stroke="var(--muted)" strokeWidth={STROKE} />
        {slices.map((s, i) => {
          const dash = Math.max((s.count / total) * CIRC - gap, 0.5);
          return (
            <circle
              key={s.name}
              cx={50}
              cy={50}
              r={R}
              fill="none"
              stroke={s.color}
              strokeWidth={STROKE}
              strokeDasharray={`${dash} ${CIRC - dash}`}
              strokeDashoffset={-starts[i]}
            >
              <title>{`${s.name}: ${s.count} of ${total}`}</title>
            </circle>
          );
        })}
      </svg>
      <figcaption className="min-w-0">
        <ul className="flex flex-col gap-1.5 text-sm">
          {slices.map((s) => (
            <li key={s.name} className="flex items-center gap-2">
              <span aria-hidden="true" className="size-2.5 shrink-0 rounded-[2px]" style={{ background: s.color }} />
              <span className="min-w-0 text-foreground">{s.name}</span>
              <span className="ml-auto pl-1 whitespace-nowrap text-muted-foreground tabular-nums">
                {shares ? `${((s.count / total) * 100).toFixed(1)}%` : `${s.count} · ${Math.round((s.count / total) * 100)}%`}
              </span>
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}
