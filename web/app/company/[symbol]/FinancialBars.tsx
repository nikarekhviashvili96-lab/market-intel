"use client";

// Financials (SPEC-0011 REQ-1115): revenue, net income, EPS, operating margin and free cash flow for the last 4 years or
// the last 4 quarters, as small bar charts — one measure per chart, one hue, bars from a zero baseline (a loss goes
// below it), the period's end date and figure written under each bar, so the numbers are readable without the chart
// (the dataviz skill's table view). A period Yahoo does not report shows "—" and no bar.
import { Bar, BarChart, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { compactMoneyIn, DASH, moneyIn, pctOf, periodLabel } from "@/lib/company/format";
import type { Financials, Period } from "@/lib/company/parse";
import { useUrlChoice } from "@/lib/use-url-state";
import { keepCase } from "@/lib/keep-case";
import { cn } from "@/lib/utils";

const CONFIG: ChartConfig = { value: { label: "Value", color: "var(--bar-fill)" } };

type Measure = { key: keyof Period; title: string; text: (p: Period) => string };

export default function FinancialBars({ financials }: { financials: Financials }) {
  const hasAnnual = financials.annual.length > 0;
  // the period is in the address (?fin=quarterly; SPEC-0016 REQ-1621); with no annual figures the default is quarterly
  const first = hasAnnual ? "annual" : "quarterly";
  const [period, setPeriod] = useUrlChoice<"annual" | "quarterly">("fin", ["annual", "quarterly"], first);
  const annual = period === "annual" && hasAnnual;
  const periods = annual ? financials.annual : financials.quarterly;
  const ccy = financials.currency ?? "USD";
  const measures: Measure[] = [
    { key: "revenue", title: "Revenue", text: (p) => compactMoneyIn(p.revenue, ccy) },
    { key: "netIncome", title: "Net income", text: (p) => compactMoneyIn(p.netIncome, ccy) },
    { key: "eps", title: "EPS (diluted)", text: (p) => (p.eps === null ? DASH : moneyIn(p.eps, p.epsCurrency ?? ccy)) },
    { key: "operatingMargin", title: "Operating margin", text: (p) => pctOf(p.operatingMargin, 1) },
    { key: "freeCashFlow", title: "Free cash flow", text: (p) => compactMoneyIn(p.freeCashFlow, ccy) },
  ];
  return (
    <div className="flex flex-col gap-4" data-testid="financials">
      <div role="group" aria-label="Period" className="flex w-fit rounded-ctl border p-0.5 text-xs">
        {([["Annual", true], ["Quarterly", false]] as const).map(([label, a]) => (
          <button
            key={label}
            type="button"
            aria-pressed={annual === a}
            disabled={a ? !hasAnnual : !financials.quarterly.length}
            onClick={() => setPeriod(a ? "annual" : "quarterly")}
            className={cn("min-h-11 rounded px-3 font-medium disabled:opacity-40", annual === a ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-hover")}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-x-6 gap-y-6 sm:grid-cols-2 xl:grid-cols-3">
        {measures.map((m) => (
          <Small key={m.key} measure={m} periods={periods} annual={annual} />
        ))}
      </div>
    </div>
  );
}

function Small({ measure, periods, annual }: { measure: Measure; periods: Period[]; annual: boolean }) {
  const rows = periods.map((p) => ({ end: p.end, value: typeof p[measure.key] === "number" ? (p[measure.key] as number) : null, text: measure.text(p) }));
  const any = rows.some((r) => r.value !== null);
  return (
    <section aria-label={measure.title} className="flex min-w-0 flex-col gap-1">
      <h3 className={cn("text-sm font-medium", keepCase(measure.title))}>{measure.title}</h3>
      {any ? (
        <ChartContainer config={CONFIG} className="h-24" initialDimension={{ width: 300, height: 96 }}>
          <BarChart data={rows} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
            <XAxis dataKey="end" hide />
            <YAxis hide domain={[(min: number) => Math.min(0, min), (max: number) => Math.max(0, max)]} />
            <ReferenceLine y={0} stroke="var(--muted-foreground)" strokeOpacity={0.5} />
            <Tooltip
              cursor={{ fillOpacity: 0.5 }}
              content={({ active, payload, label }) => (
                <ChartTooltipContent
                  active={active}
                  payload={payload}
                  label={label}
                  labelFormatter={(l) => periodLabel(String(l), annual)}
                  valueFormatter={() => rows.find((r) => r.end === (payload?.[0]?.payload as { end?: string } | undefined)?.end)?.text ?? DASH}
                />
              )}
            />
            <Bar dataKey="value" name={measure.title} fill="var(--color-value)" maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ChartContainer>
      ) : (
        <p className="flex h-24 items-center text-xs text-muted-foreground">Not given by Yahoo for these periods.</p>
      )}
      <dl className="grid grid-cols-4 gap-1 text-center text-xs leading-tight tabular-nums">
        {rows.map((r) => (
          <div key={r.end} className="min-w-0">
            <dt className="truncate text-muted-foreground">{periodLabel(r.end, annual).replace(/^FY /, "")}</dt>
            <dd className="truncate font-medium">{r.text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
