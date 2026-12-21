// The allocation bar and the weight list (SPEC-0005 REQ-505), drawn on the server from the weights of
// lib/portfolio-math.ts — the largest holding first. DESIGN.md "Allocation": one stacked bar, 24px tall, 2px gaps
// between slices, 4px rounded ends; below it the labelled list (swatch, ticker, proportional bar, %). At most five
// coloured slices plus Other; a ticker past the fifth colour slot folds into "Other", and a sentence under the list
// names the tickers in it (SPEC-0016 REQ-1618). Every slice carries its ticker and its percentage in the list, so
// colour is never the only cue. Tested in web/tests/allocation.test.tsx.
import { weightPct } from "@/lib/money-format";
import { OTHER_COLOR } from "./colors";

/** `weight` is the holding's share of the portfolio in % (what the list prints); `share` is the segment's part of the
 *  bar in % — the same number whenever the weights add up to 100, and scaled so that the bar is always full. */
type Slice = { id: string; label: string; weight: number; share: number; color: string };

type Weighted = { symbol: string; weight: number | null };

/** DESIGN.md names no smallest segment; a slice thinner than the 2px gap beside it would not be seen, so 2px it is. */
export const SEGMENT_MIN_PX = 2;

/** The bar's segments and the list's rows — one list for both: the coloured tickers in the order given, then "Other". */
export function allocationSlices(holdings: Weighted[], colorOf: (symbol: string) => string): { slices: Slice[]; rest: (Weighted & { weight: number })[] } {
  const priced = holdings.filter((h): h is Weighted & { weight: number } => h.weight !== null && h.weight > 0);
  const total = priced.reduce((a, h) => a + h.weight, 0);
  const slice = (id: string, label: string, weight: number, color: string): Slice => ({ id, label, weight, share: (weight / total) * 100, color });
  const named = priced.filter((h) => colorOf(h.symbol) !== OTHER_COLOR).map((h) => slice(h.symbol, h.symbol, h.weight, colorOf(h.symbol)));
  const rest = priced.filter((h) => colorOf(h.symbol) === OTHER_COLOR);
  const slices = rest.length ? [...named, slice("other", "Other", rest.reduce((a, h) => a + h.weight, 0), OTHER_COLOR)] : named;
  return { slices, rest };
}

export default function Allocation({ holdings, colorOf }: { holdings: Weighted[]; colorOf: (symbol: string) => string }) {
  const { slices, rest } = allocationSlices(holdings, colorOf);
  return (
    <div className="flex flex-col gap-4" data-testid="allocation">
      {/* each segment grows by its share from nothing, so the 2px gaps come off the bar and the shares split the rest */}
      <div className="flex h-6 w-full gap-0.5 overflow-hidden rounded-[4px]" role="img" aria-label="Allocation by ticker" data-testid="allocation-bar">
        {slices.map((s) => (
          <span key={s.id} title={`${s.label} ${weightPct(s.weight)}`} style={{ flexGrow: s.share, flexShrink: 1, flexBasis: 0, minWidth: SEGMENT_MIN_PX, background: s.color }} />
        ))}
      </div>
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
