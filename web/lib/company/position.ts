// "My position" on the company page (SPEC-0011 REQ-1117), owner only: the ticker's holding in one portfolio — quantity,
// cost and value in its own currency and in USD, the local / FX / USD returns and its weight in that portfolio. The
// same functions as the Portfolios tab (lib/multi-currency.ts, lib/portfolio-math.ts), so the two pages agree; tested in
// web/tests/company-position.test.ts.
import { localViews, toUsdPortfolio, type CurrencyOf, type UsdRates } from "../multi-currency";
import { summarise, type History, type Lot } from "../portfolio-math";

export type Position = {
  portfolioId: string;
  portfolioName: string;
  currency: string;
  quantity: number;
  /** In the ticker's own currency: what was paid, and what it is worth at the latest close. */
  costLocal: number;
  valueLocal: number | null;
  /** In USD: cost at each buy date's official rate, value at today's. Null while a rate is missing. */
  costUsd: number | null;
  valueUsd: number | null;
  localReturn: number | null;
  fxReturn: number | null;
  usdReturn: number | null;
  /** % of the portfolio's priced market value (USD). */
  weight: number | null;
  latestDate: string | null;
};

/** The holding of `symbol` among one portfolio's lots, or null when that portfolio holds none of it. */
export function positionIn(
  symbol: string,
  portfolio: { id: string; name: string },
  lots: readonly Lot[],
  local: History,
  currencyOf: CurrencyOf,
  rates: UsdRates,
  today: string,
): Position | null {
  const mine = lots.filter((l) => l.symbol === symbol);
  if (!mine.length) return null;
  const usd = toUsdPortfolio(lots, local, currencyOf, rates, today);
  const holding = summarise(usd.lots, usd.history).holdings.find((h) => h.symbol === symbol) ?? null;
  const view = localViews(mine, local, currencyOf, rates, today).get(symbol) ?? null;
  const quantity = mine.reduce((a, l) => a + l.quantity, 0);
  const costLocal = mine.reduce((a, l) => a + l.quantity * l.buyPrice, 0);
  const priced = !usd.noRate.includes(symbol) && holding !== null;
  return {
    portfolioId: portfolio.id,
    portfolioName: portfolio.name,
    currency: currencyOf(symbol),
    quantity,
    costLocal,
    valueLocal: view?.latestClose != null ? quantity * view.latestClose : null,
    costUsd: priced ? holding.cost : null,
    valueUsd: priced ? holding.marketValue : null,
    localReturn: view?.localReturn ?? null,
    fxReturn: view?.fxReturn ?? null,
    usdReturn: view?.usdReturn ?? null,
    weight: priced ? holding.weight : null,
    latestDate: view?.latestDate ?? null,
  };
}
