// D-065 (owner's Batch 2) items 6, 7 and 9: concentration, exposures (sector, country, currency) and costs & income.
// Plain tables with a bar per row; funds stay one bucket by asset class ("Fund (not looked through)").
import { money } from "@/lib/money-format";
import type { Bucket, Costs } from "@/lib/wm/exposures";
import { num, pct } from "./fmt";

export function ConcentrationTiles({ effective, hhi, top5, holdings }: { effective: number; hhi: number; top5: number; holdings: number }) {
  const tiles = [
    { label: "Effective number of holdings", value: num(effective, 1), note: `1 / HHI, of ${holdings} holdings` },
    { label: "HHI", value: num(hhi, 3), note: "Σ weight²; 1 = a single holding" },
    { label: "Top 5 weight", value: pct(top5, 1), note: "the five largest holdings" },
  ];
  return (
    <ul className="grid grid-cols-1 gap-px overflow-hidden rounded-panel border bg-border sm:grid-cols-3" data-testid="concentration">
      {tiles.map((t) => (
        <li key={t.label} className="flex flex-col gap-0.5 bg-card px-4 py-3">
          <span className="text-xs font-medium text-muted-foreground">{t.label}</span>
          <span className="font-serif text-2xl font-semibold tracking-tight tabular-nums">{t.value}</span>
          <span className="text-xs text-muted-foreground">{t.note}</span>
        </li>
      ))}
    </ul>
  );
}

export function ExposureBars({ buckets, testId }: { buckets: Bucket[]; testId: string }) {
  return (
    <ul className="flex flex-col gap-2 text-sm" data-testid={testId}>
      {buckets.map((b) => (
        <li key={b.key} className="flex flex-col gap-1">
          <span className="flex items-baseline justify-between gap-3">
            <span className={b.fund ? "text-muted-foreground" : undefined}>
              {b.key}
              <span className="ml-1 text-xs text-muted-foreground">{b.symbols.join(", ")}</span>
            </span>
            <span className="shrink-0 tabular-nums">{pct(b.weight, 1)}</span>
          </span>
          <span aria-hidden="true" className="block h-2 rounded-sm bg-muted">
            <span className="block h-2 rounded-sm" style={{ width: `${Math.max(0, Math.min(b.weight, 1)) * 100}%`, background: b.fund ? "var(--muted-foreground)" : "var(--chart-1)" }} />
          </span>
        </li>
      ))}
    </ul>
  );
}

export function CostsTable({ costs }: { costs: Costs }) {
  return (
    <div className="flex flex-col gap-3" data-testid="costs">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm tabular-nums sm:grid-cols-4">
        <div><dt className="text-xs text-muted-foreground">Funds&apos; weighted expense ratio</dt><dd className="font-semibold" data-testid="weighted-er">{pct(costs.fundExpenseRatio, 3)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Over the whole portfolio</dt><dd className="font-semibold">{pct(costs.portfolioExpenseRatio, 3)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Fund costs a year</dt><dd className="font-semibold">{money(costs.annualCost)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Expected income a year</dt><dd className="font-semibold" data-testid="income">{money(costs.income)}</dd></div>
      </dl>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[30rem] text-xs tabular-nums sm:text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b">
              <th scope="col" className="py-2 text-left font-medium">Holding</th>
              <th scope="col" className="py-2 text-right font-medium">Value</th>
              <th scope="col" className="py-2 text-right font-medium">Expense ratio</th>
              <th scope="col" className="py-2 text-right font-medium">Yield</th>
              <th scope="col" className="py-2 text-right font-medium">Income a year</th>
            </tr>
          </thead>
          <tbody>
            {costs.rows.map((r) => (
              <tr key={r.symbol} className="border-b last:border-0">
                <th scope="row" className="py-1.5 text-left font-semibold">{r.symbol}</th>
                <td className="py-1.5 text-right">{money(r.marketValue)}</td>
                <td className="py-1.5 text-right">{r.isFund ? pct(r.expenseRatio, 2) : "stock"}</td>
                <td className="py-1.5 text-right">{pct(r.yield, 2)}</td>
                <td className="py-1.5 text-right">{money(r.income)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {costs.missingExpense.length || costs.missingYield.length ? (
        <p className="text-xs text-muted-foreground">
          Not given by Yahoo, left out of the totals (never guessed):
          {costs.missingExpense.length ? ` expense ratio — ${costs.missingExpense.join(", ")};` : ""}
          {costs.missingYield.length ? ` yield — ${costs.missingYield.join(", ")}.` : ""}
        </p>
      ) : null}
    </div>
  );
}
