// The allocation donut and the weight bars (SPEC-0005 REQ-505): plain SVG drawn on the server from the weights of
// lib/portfolio-math.ts — the largest holding first, one colour per ticker.
import { weightPct } from "@/lib/money-format";
import type { HoldingRow } from "@/lib/portfolio-math";

export default function Allocation({ holdings, colorOf }: { holdings: HoldingRow[]; colorOf: (symbol: string) => string }) {
  const priced = holdings.filter((h): h is HoldingRow & { weight: number } => h.weight !== null && h.weight > 0);
  const R = 42;
  const C = 2 * Math.PI * R;
  const lengths = priced.map((h) => (h.weight / 100) * C);
  const offsets = lengths.map((_, i) => lengths.slice(0, i).reduce((a, b) => a + b, 0));
  return (
    <div className="grid items-center gap-6 sm:grid-cols-[180px_1fr]" data-testid="allocation">
      <svg viewBox="0 0 100 100" className="mx-auto size-40 -rotate-90 sm:size-44" role="img" aria-label="Allocation by ticker">
        <circle cx="50" cy="50" r={R} fill="none" stroke="var(--muted)" strokeWidth="14" />
        {priced.map((h, i) => (
          <circle
              key={h.symbol}
              cx="50"
              cy="50"
              r={R}
              fill="none"
              stroke={colorOf(h.symbol)}
              strokeWidth="14"
              strokeDasharray={`${Math.max(lengths[i] - 0.6, 0.01)} ${C}`}
              strokeDashoffset={-offsets[i]}
            >
              <title>{`${h.symbol} ${weightPct(h.weight)}`}</title>
            </circle>
        ))}
      </svg>
      <ul className="flex flex-col gap-2.5">
        {priced.map((h) => (
          <li key={h.symbol} className="grid grid-cols-[4.5rem_1fr_4rem] items-center gap-3 text-sm">
            <span className="flex items-center gap-2 font-medium">
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: colorOf(h.symbol) }} aria-hidden="true" />
              {h.symbol}
            </span>
            <span className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
              <span className="block h-full rounded-full" style={{ width: `${h.weight}%`, background: colorOf(h.symbol) }} />
            </span>
            <span className="text-right tabular-nums">{weightPct(h.weight)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
