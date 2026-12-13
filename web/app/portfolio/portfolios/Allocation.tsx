// The allocation donut and the weight bars (SPEC-0005 REQ-505): plain SVG drawn on the server from the weights of
// lib/portfolio-math.ts — the largest holding first. DESIGN.md "Allocation": at most five coloured slices plus Other; a
// ticker past the fifth colour slot folds into "Other", and a sentence under the list names the tickers in it
// (SPEC-0016 REQ-1618). Every slice carries its ticker and its percentage in the list, so colour is never the only cue.
import { weightPct } from "@/lib/money-format";
import type { HoldingRow } from "@/lib/portfolio-math";
import { OTHER_COLOR } from "./colors";

type Slice = { id: string; label: string; weight: number; color: string };

export default function Allocation({ holdings, colorOf }: { holdings: HoldingRow[]; colorOf: (symbol: string) => string }) {
  const priced = holdings.filter((h): h is HoldingRow & { weight: number } => h.weight !== null && h.weight > 0);
  const named: Slice[] = priced.filter((h) => colorOf(h.symbol) !== OTHER_COLOR).map((h) => ({ id: h.symbol, label: h.symbol, weight: h.weight, color: colorOf(h.symbol) }));
  const rest = priced.filter((h) => colorOf(h.symbol) === OTHER_COLOR);
  const slices: Slice[] = rest.length ? [...named, { id: "other", label: "Other", weight: rest.reduce((a, h) => a + h.weight, 0), color: OTHER_COLOR }] : named;
  const R = 42;
  const C = 2 * Math.PI * R;
  const lengths = slices.map((s) => (s.weight / 100) * C);
  const offsets = lengths.map((_, i) => lengths.slice(0, i).reduce((a, b) => a + b, 0));
  return (
    <div className="grid items-center gap-6 sm:grid-cols-[180px_1fr]" data-testid="allocation">
      <svg viewBox="0 0 100 100" className="mx-auto size-40 -rotate-90 sm:size-44" role="img" aria-label="Allocation by ticker">
        <circle cx="50" cy="50" r={R} fill="none" stroke="var(--hover)" strokeWidth="14" />
        {slices.map((s, i) => (
          <circle
            key={s.id}
            cx="50"
            cy="50"
            r={R}
            fill="none"
            stroke={s.color}
            strokeWidth="14"
            strokeDasharray={`${Math.max(lengths[i] - 0.6, 0.01)} ${C}`}
            strokeDashoffset={-offsets[i]}
          >
            <title>{`${s.label} ${weightPct(s.weight)}`}</title>
          </circle>
        ))}
      </svg>
      <div className="flex flex-col gap-2.5">
        <ul className="flex flex-col gap-2.5">
          {slices.map((s) => (
            <li key={s.id} className="grid grid-cols-[5.5rem_1fr_4.5rem] items-center gap-3 text-sm" data-testid="allocation-row">
              <span className="flex items-center gap-2 font-medium">
                <span className="size-2.5 shrink-0 rounded-[2px]" style={{ background: s.color }} aria-hidden="true" />
                {s.label}
              </span>
              <span className="h-2 overflow-hidden rounded-[4px] bg-hover" aria-hidden="true">
                <span className="block h-full rounded-[4px]" style={{ width: `${s.weight}%`, background: s.color }} />
              </span>
              <span className="text-right whitespace-nowrap tabular-nums">{weightPct(s.weight)}</span>
            </li>
          ))}
        </ul>
        {rest.length ? (
          <p className="text-xs text-ink-2" data-testid="allocation-other">
            Other: {rest.map((h) => `${h.symbol} ${weightPct(h.weight)}`).join(", ")}.
          </p>
        ) : null}
      </div>
    </div>
  );
}
