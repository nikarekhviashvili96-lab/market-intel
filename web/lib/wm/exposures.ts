// D-065 (owner's Batch 2) items 6 and 7: exposures (sector and country for stocks from Yahoo's profile, currency for
// everything) and costs & income (expense ratio, dividend yield, expected annual income). A fund is never looked
// through: it shows as "Fund (not looked through)" with its asset class — no invented sector or country split. A value
// Yahoo does not give is missing ("—"), never guessed. Pure functions, tested in web/tests/wm-batch2.test.ts.

export type ExposureInput = {
  symbol: string;
  marketValue: number;
  /** A fund (ETF, mutual fund) or a single stock. */
  isFund: boolean;
  /** The asset class's label ("US IG bonds"): a fund's bucket. */
  classLabel: string;
  currency: string;
  sector: string | null;
  country: string | null;
};
export type Bucket = { key: string; value: number; weight: number; symbols: string[]; fund: boolean };

export const fundBucket = (classLabel: string) => `Fund (not looked through) · ${classLabel}`;
export const UNKNOWN = "Not given by Yahoo";

function buckets(rows: readonly ExposureInput[], keyOf: (r: ExposureInput) => { key: string; fund: boolean }): Bucket[] {
  const total = rows.reduce((a, r) => a + r.marketValue, 0);
  const by = new Map<string, Bucket>();
  for (const r of rows) {
    const { key, fund } = keyOf(r);
    const b = by.get(key) ?? { key, value: 0, weight: 0, symbols: [], fund };
    b.value += r.marketValue;
    b.symbols.push(r.symbol);
    by.set(key, b);
  }
  return [...by.values()]
    .map((b) => ({ ...b, weight: total > 0 ? b.value / total : NaN, symbols: b.symbols.sort() }))
    .sort((a, b) => Number(a.fund) - Number(b.fund) || b.value - a.value || a.key.localeCompare(b.key));
}

/** Sector, country and currency weights (fractions of the given holdings' value); funds last, by class. */
export function exposures(rows: readonly ExposureInput[]): { sector: Bucket[]; country: Bucket[]; currency: Bucket[] } {
  const stockOr = (pick: (r: ExposureInput) => string | null) => (r: ExposureInput) =>
    r.isFund ? { key: fundBucket(r.classLabel), fund: true } : { key: pick(r) ?? UNKNOWN, fund: false };
  return {
    sector: buckets(rows, stockOr((r) => r.sector)),
    country: buckets(rows, stockOr((r) => r.country)),
    currency: buckets(rows, (r) => ({ key: r.currency, fund: false })),
  };
}

export type CostInput = { symbol: string; marketValue: number; isFund: boolean; expenseRatio: number | null; yield: number | null };
export type CostRow = CostInput & { cost: number | null; income: number | null };
export type Costs = {
  rows: CostRow[];
  /** Σ value · ER / Σ value over the funds with a known ratio. */
  fundExpenseRatio: number;
  /** Σ value · ER / the whole value — stocks count as 0; NaN when a fund's ratio is unknown. */
  portfolioExpenseRatio: number;
  /** USD a year: Σ value · ER over the known ratios. */
  annualCost: number;
  /** USD a year: Σ value · yield over the known yields. */
  income: number;
  /** income / the value of the holdings with a known yield. */
  yieldOnKnown: number;
  /** Funds without an expense ratio, holdings without a yield. */
  missingExpense: string[];
  missingYield: string[];
};

/** Expense ratios and yields are fractions (0.0003 = 0.03 %). */
export function costsAndIncome(rows: readonly CostInput[]): Costs {
  const out: CostRow[] = rows.map((r) => ({
    ...r,
    cost: r.isFund ? (r.expenseRatio === null ? null : r.marketValue * r.expenseRatio) : 0,
    income: r.yield === null ? null : r.marketValue * r.yield,
  }));
  const funds = out.filter((r) => r.isFund);
  const knownFunds = funds.filter((r) => r.expenseRatio !== null);
  const fundValue = knownFunds.reduce((a, r) => a + r.marketValue, 0);
  const annualCost = out.reduce((a, r) => a + (r.cost ?? 0), 0);
  const total = out.reduce((a, r) => a + r.marketValue, 0);
  const withYield = out.filter((r) => r.income !== null);
  const income = withYield.reduce((a, r) => a + r.income!, 0);
  const yieldValue = withYield.reduce((a, r) => a + r.marketValue, 0);
  return {
    rows: out,
    fundExpenseRatio: fundValue > 0 ? knownFunds.reduce((a, r) => a + r.marketValue * r.expenseRatio!, 0) / fundValue : NaN,
    portfolioExpenseRatio: total > 0 && knownFunds.length === funds.length ? annualCost / total : NaN,
    annualCost,
    income,
    yieldOnKnown: yieldValue > 0 ? income / yieldValue : NaN,
    missingExpense: funds.filter((r) => r.expenseRatio === null).map((r) => r.symbol),
    missingYield: out.filter((r) => r.yield === null).map((r) => r.symbol),
  };
}
