// SPEC-0007: the portfolio's priced holdings with their asset class (the owner's override, else the default from the
// quote) — the input of lib/wm/analytics.ts, shared by the Analytics tab and the Portfolios chart.
import type { Instrument } from "../load-portfolio";
import type { HoldingRow } from "../portfolio-math";
import type { HoldingInput } from "./analytics";
import { classify, type Classified } from "./classes";

export type ClassifiedHolding = HoldingInput & Classified & { name: string };

export function classifiedHoldings(
  holdings: readonly HoldingRow[],
  instruments: Map<string, Instrument>,
  overrides: Map<string, string>,
): ClassifiedHolding[] {
  return holdings
    .filter((h) => h.marketValue !== null && h.marketValue > 0)
    .map((h) => {
      const i = instruments.get(h.symbol);
      const c = classify(h.symbol, i?.quote?.quoteType ?? null, i?.quote?.category ?? null, overrides.get(h.symbol), i?.quote?.country ?? null);
      return { symbol: h.symbol, name: i?.name ?? h.symbol, marketValue: h.marketValue!, ...c };
    });
}
