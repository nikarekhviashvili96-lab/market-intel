// D-065 (owner's Batch 2) items 1, 2, 3 and 9: the Performance tab's panels — TWR and MWR side by side with the money
// put in, contribution to return per holding, Brinson by asset class, active weights, the monthly returns heatmap and the
// factor exposure. Drawn on the server as plain tables and bars: every number is printed, colour is never the only cue.
import { formatDate } from "@/lib/format";
import { money, signedMoney } from "@/lib/money-format";
import type { ActiveRow, Brinson, ContributionResult } from "@/lib/wm/attribution";
import type { FactorResult } from "@/lib/wm/factors";
import { ADJUSTMENTS_LABEL, RETURN_LABEL } from "@/lib/wm/fifo";
import type { MonthCell, PeriodPerformance } from "@/lib/wm/performance";
import { num, pct, pp } from "./fmt";

const TABLE = "w-full text-xs tabular-nums sm:text-sm";
// a gap before every number column, so two money columns never touch; a wide table scrolls inside its card
const TH = "py-2 pl-3 text-right font-medium";
const TD = "py-1.5 pl-3 text-right whitespace-nowrap";
const PERIOD_LABEL: Record<string, string> = { "1Y": "1 year", "3Y": "3 years", "5Y": "5 years", inception: "Since inception" };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A bar from a centre line: right for positive, left for negative; `max` is the largest |value| shown. */
export function DivergingBar({ value, max, positive = "var(--up)", negative = "var(--down)" }: { value: number; max: number; positive?: string; negative?: string }) {
  const share = max > 0 && Number.isFinite(value) ? Math.min(Math.abs(value) / max, 1) * 50 : 0;
  return (
    <span aria-hidden="true" className="relative block h-3 w-full min-w-16 rounded-sm bg-muted">
      <span className="absolute inset-y-0 left-1/2 w-px bg-border" />
      <span
        className="absolute inset-y-0.5 rounded-sm"
        style={{ background: value >= 0 ? positive : negative, left: value >= 0 ? "50%" : `${50 - share}%`, width: `${share}%` }}
      />
    </span>
  );
}

type YearAmounts = { year: string; amount: number }[];

function ByYear({ title, rows, testId }: { title: string; rows: YearAmounts; testId: string }) {
  return (
    <div>
      <h3 className="type-meta mb-1 font-semibold text-ink-2">{title}</h3>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums sm:text-sm" data-testid={testId}>
        {rows.map((y) => (
          <li key={y.year}>
            <span className="text-muted-foreground">{y.year}</span> {money(y.amount)}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A return column's heading: every return percentage says what it is (SPEC-0015 REQ-1517). */
const ReturnHead = ({ children }: { children: string }) => (
  <th scope="col" className={TH}>
    {children}
    <span className="block font-normal">dividends reinvested</span>
  </th>
);

/**
 * The money columns are what the owner paid and received (SPEC-0015 REQ-1517): the start and "Put in" at the entered
 * prices, "Taken out" the sales' proceeds, the price gain from them, the adjustment its own column, and the total gain
 * the percentages are measured on. Every number comes from lib/wm/performance.ts `periodPerformance`.
 */
export function PerformanceTable({
  periods,
  byYear,
  takenOutByYear = [],
}: {
  periods: PeriodPerformance[];
  byYear: YearAmounts;
  /** Money taken out by year — the sales' proceeds (SPEC-0015 REQ-1506). */
  takenOutByYear?: YearAmounts;
}) {
  return (
    <div className="flex flex-col gap-4" data-testid="performance">
      <div className="overflow-x-auto">
        <table className={`${TABLE} min-w-[56rem]`}>
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b align-bottom">
              <th scope="col" className="py-2 text-left font-medium">Period</th>
              <ReturnHead>TWR</ReturnHead>
              <ReturnHead>TWR a year</ReturnHead>
              <ReturnHead>MWR a year</ReturnHead>
              <th scope="col" className={TH}>Value at start</th>
              <th scope="col" className={TH}>Put in</th>
              <th scope="col" className={TH}>Taken out</th>
              <th scope="col" className={TH}>Value now</th>
              <th scope="col" className={TH}>Price gain</th>
              <th scope="col" className={`${TH} max-w-28 whitespace-normal`}>{ADJUSTMENTS_LABEL}</th>
              <th scope="col" className={TH}>Total gain</th>
            </tr>
          </thead>
          <tbody>
            {periods.map((p) => (
              <tr key={p.period} className="border-b last:border-0" data-testid="performance-row">
                <th scope="row" className="py-1.5 text-left font-semibold">
                  {PERIOD_LABEL[p.period]}
                  {/* one line: a date is not broken at its hyphens (D-714); the table scrolls sideways on a phone */}
                  <span className="block text-xs font-normal whitespace-nowrap text-muted-foreground">{p.covered ? `from ${formatDate(p.start)}` : "portfolio is younger"}</span>
                </th>
                <td className={TD}>{pct(p.twr)}</td>
                <td className={TD}>{p.days >= 365 ? pct(p.twrAnnual) : "—"}</td>
                <td className={TD}>{p.days >= 365 ? pct(p.mwr) : p.covered ? `${pct(p.mwrPeriod)}*` : "—"}</td>
                <td className={TD} data-testid="performance-start">{p.covered ? money(p.paid.start) : "—"}</td>
                <td className={TD} data-testid="performance-put-in">{p.covered ? money(p.paid.putIn) : "—"}</td>
                <td className={TD} data-testid="performance-taken-out">{p.covered ? money(p.paid.takenOut) : "—"}</td>
                <td className={TD}>{p.covered ? money(p.endValue) : "—"}</td>
                <td className={TD} data-testid="performance-price-gain">{p.covered ? signedMoney(p.paid.priceGain) : "—"}</td>
                <td className={TD} data-testid="performance-adjustments">{p.covered ? signedMoney(p.paid.adjustments) : "—"}</td>
                <td className={`${TD} font-semibold`} data-testid="performance-total-gain">{p.covered ? signedMoney(p.gain) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        Every return here is a {RETURN_LABEL.toLowerCase()}: it is measured on closes adjusted for dividends and splits. TWR chains
        each day&apos;s return, so money put in never counts as a gain and money taken out never as a loss; MWR is the yearly rate that
        makes the money put in, less the money taken out, grow to today&apos;s value (it weighs the days when more money was in). * Under
        a year: the MWR over the period, not a yearly rate. The money columns are what you paid and received: &ldquo;Put
        in&rdquo; is each buy at the price you entered (since inception the first day&apos;s buys are the start),
        &ldquo;Taken out&rdquo; is the proceeds of each recorded sale — a deleted lot is not a sale. Price gain = value now − start −
        put in + taken out. &ldquo;{ADJUSTMENTS_LABEL}&rdquo; is what the price adjustment for dividends and corporate actions adds to
        it — not the cash dividends you received; the total gain is the two together, the gain the percentages measure, and is not
        cash received.
      </p>
      {byYear.length ? <ByYear title="Money put in by year" rows={byYear} testId="contributions-by-year" /> : null}
      {takenOutByYear.length ? <ByYear title="Money taken out by year" rows={takenOutByYear} testId="withdrawals-by-year" /> : null}
    </div>
  );
}

export function ContributionTable({ result, names }: { result: ContributionResult; names?: Map<string, string> }) {
  const max = Math.max(...result.rows.map((r) => Math.abs(r.contribution)), 1e-9);
  return (
    <div className="overflow-x-auto" data-testid="contribution">
      <table className={TABLE}>
        <thead className="text-xs text-muted-foreground">
          <tr className="border-b">
            <th scope="col" className="py-2 text-left font-medium">Holding</th>
            <th scope="col" className="w-2/5 py-2 font-medium"><span className="sr-only">Bar</span></th>
            <th scope="col" className={TH}>Contribution</th>
          </tr>
        </thead>
        <tbody>
          {result.rows.map((r) => (
            <tr key={r.key} className="border-b">
              <th scope="row" className="py-1.5 text-left font-semibold" title={names?.get(r.key)}>{r.key}</th>
              <td className="px-2 py-1.5"><DivergingBar value={r.contribution} max={max} /></td>
              <td className={TD}>{pp(r.contribution)}</td>
            </tr>
          ))}
          <tr className="font-semibold" data-testid="contribution-total">
            <th scope="row" className="py-1.5 text-left">Portfolio (TWR)</th>
            <td />
            <td className={TD}>{pct(result.total)}</td>
          </tr>
          <tr className="text-xs text-muted-foreground">
            <th scope="row" className="py-1 text-left font-normal">Residual</th>
            <td />
            <td className={TD}>{pp(result.residual, 4)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/**
 * `twr` is the whole portfolio's time-weighted return over the same span. With every class's ETF return present it
 * equals the Brinson portfolio return; when a class was left out of some periods the two differ, so both are shown,
 * each named, with the reason (SPEC-0016 REQ-1653).
 */
export function BrinsonTable({ b, labelOf, twr = null }: { b: Brinson; labelOf: (key: string) => string; twr?: number | null }) {
  const leftOut = b.excluded.length > 0 || b.skipped > 0;
  const total = b.periods + b.skipped;
  return (
    <div className="flex flex-col gap-3" data-testid="brinson">
      <div className="overflow-x-auto">
        <table className={`${TABLE} min-w-[36rem]`}>
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b">
              <th scope="col" className="py-2 text-left font-medium">Asset class</th>
              <th scope="col" className={TH}>Avg weight</th>
              <th scope="col" className={TH}>Benchmark</th>
              <th scope="col" className={TH}>Allocation</th>
              <th scope="col" className={TH}>Selection</th>
              <th scope="col" className={TH}>Interaction</th>
              <th scope="col" className={TH}>Total</th>
            </tr>
          </thead>
          <tbody>
            {b.rows.map((r) => (
              <tr key={r.key} className="border-b">
                <th scope="row" className="py-1.5 text-left font-normal">{labelOf(r.key)}</th>
                <td className={TD}>{pct(r.avgPortfolioWeight, 1)}</td>
                <td className={TD}>{pct(r.benchmarkWeight, 1)}</td>
                <td className={TD}>{pp(r.allocation)}</td>
                <td className={TD}>{pp(r.selection)}</td>
                <td className={TD}>{pp(r.interaction)}</td>
                <td className={`${TD} font-semibold`}>{pp(r.total)}</td>
              </tr>
            ))}
            <tr className="font-semibold" data-testid="brinson-total">
              <th scope="row" className="py-1.5 text-left">Sum of effects</th>
              <td />
              <td />
              <td className={TD}>{pp(b.totals.allocation)}</td>
              <td className={TD}>{pp(b.totals.selection)}</td>
              <td className={TD}>{pp(b.totals.interaction)}</td>
              <td className={TD}>{pp(b.totals.allocation + b.totals.selection + b.totals.interaction)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <dl className={`grid grid-cols-2 gap-x-4 gap-y-1 text-xs tabular-nums sm:text-sm ${twr === null ? "sm:grid-cols-4" : "sm:grid-cols-5"}`} data-testid="brinson-summary">
        <div><dt className="text-muted-foreground">Brinson portfolio return</dt><dd data-testid="brinson-portfolio">{pct(b.portfolio)}</dd></div>
        {twr === null ? null : <div><dt className="text-muted-foreground">Time-weighted return</dt><dd data-testid="brinson-twr">{pct(twr)}</dd></div>}
        <div><dt className="text-muted-foreground">Benchmark</dt><dd>{pct(b.benchmark)}</dd></div>
        <div><dt className="text-muted-foreground">Active return</dt><dd className="font-semibold">{pp(b.active)}</dd></div>
        <div><dt className="text-muted-foreground">Residual</dt><dd data-testid="brinson-residual">{pp(b.residual, 6)}</dd></div>
      </dl>
      {twr !== null && leftOut ? (
        <p className="text-xs text-[var(--warn)]" data-testid="brinson-gap">
          Why the two returns differ ({pp(b.portfolio - twr)}): the Brinson portfolio return counts only the classes that have a benchmark ETF return
          {b.excluded.length ? ` — it leaves out ${b.excluded.map((e) => `${labelOf(e.key)} in ${e.periods} of ${total} daily periods`).join("; ")}` : ""}
          {b.skipped ? `${b.excluded.length ? ", and" : " —"} it does not count ${b.skipped} ${b.skipped === 1 ? "period" : "periods"} with nothing left to compare` : ""}
          . The time-weighted return counts every holding on every day. The effects above explain the Brinson figure, not the time-weighted one.
        </p>
      ) : null}
    </div>
  );
}

export function ActiveWeights({ rows, activeShare, labelOf }: { rows: ActiveRow[]; activeShare: number; labelOf: (key: string) => string }) {
  const max = Math.max(...rows.map((r) => Math.abs(r.active)), 1e-9);
  return (
    <div className="flex flex-col gap-3" data-testid="active-weights">
      <p className="text-sm">
        Active share (asset classes): <span className="font-semibold tabular-nums" data-testid="active-share">{pct(activeShare, 1)}</span>
        <span className="text-xs text-muted-foreground"> — ½ Σ |portfolio − benchmark|; 0 % = the benchmark&apos;s mix.</span>
      </p>
      <div className="flex items-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2.5 rounded-[2px]" style={{ background: "var(--chart-1)" }} />Overweight</span>
        <span className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2.5 rounded-[2px]" style={{ background: "var(--chart-2)" }} />Underweight</span>
      </div>
      <div className="overflow-x-auto">
        <table className={TABLE}>
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b">
              <th scope="col" className="py-2 text-left font-medium">Asset class</th>
              <th scope="col" className={TH}>Portfolio</th>
              <th scope="col" className={TH}>Benchmark</th>
              <th scope="col" className="w-1/3 py-2 font-medium"><span className="sr-only">Bar</span></th>
              <th scope="col" className={TH}>Active</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-b last:border-0">
                <th scope="row" className="py-1.5 text-left font-normal">{labelOf(r.key)}</th>
                <td className={TD}>{pct(r.portfolio, 1)}</td>
                <td className={TD}>{pct(r.benchmark, 1)}</td>
                <td className="px-2 py-1.5"><DivergingBar value={r.active} max={max} positive="var(--chart-1)" negative="var(--chart-2)" /></td>
                <td className={TD}>{pp(r.active, 1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function heat(r: number): string {
  const share = Math.round(Math.min(Math.abs(r) / 0.06, 1) * 70);
  return `color-mix(in oklab, ${r >= 0 ? "var(--up)" : "var(--down)"} ${share}%, var(--card))`;
}

export function MonthlyHeatmap({ cells, years }: { cells: MonthCell[]; years: { year: number; ret: number; partial: boolean }[] }) {
  if (!cells.length) return <p className="py-6 text-center text-sm text-muted-foreground">No whole month yet.</p>;
  const by = new Map(cells.map((c) => [`${c.year}-${c.month}`, c]));
  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[44rem] border-separate border-spacing-0.5 text-xs tabular-nums" data-testid="monthly-heatmap">
          <thead>
            <tr>
              <th scope="col" className="text-left font-medium text-muted-foreground">Year</th>
              {MONTHS.map((m) => (
                <th key={m} scope="col" className="font-medium text-muted-foreground">{m}</th>
              ))}
              <th scope="col" className="font-semibold">Year</th>
            </tr>
          </thead>
          <tbody>
            {years.map((y) => (
              <tr key={y.year}>
                <th scope="row" className="pr-1 text-left font-semibold">{y.year}</th>
                {MONTHS.map((m, i) => {
                  const c = by.get(`${y.year}-${i + 1}`);
                  return (
                    <td key={m} className="h-8 rounded-sm px-1 text-center" style={c ? { background: heat(c.ret) } : undefined} title={c ? `${m} ${y.year}: ${pct(c.ret)}${c.partial ? " (part of the month)" : ""}` : undefined}>
                      {c ? `${pct(c.ret, 1)}${c.partial ? "*" : ""}` : ""}
                    </td>
                  );
                })}
                <td className="h-8 rounded-sm px-1 text-center font-semibold" style={{ background: heat(y.ret) }}>
                  {pct(y.ret, 1)}{y.partial ? "*" : ""}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">* Part of a month or a year (the portfolio started, or the data ends, inside it). Green a gain, red a loss; deeper at ±6 % a month.</p>
    </div>
  );
}

export function FactorTable({ results, failed }: { results: (FactorResult | null)[]; failed: boolean }) {
  const ok = results.filter((r): r is FactorResult => r !== null);
  if (failed && !ok.length) return <p className="py-4 text-sm text-muted-foreground" data-testid="factors">Kenneth French&apos;s data library could not be reached just now; the regression appears on a later visit.</p>;
  if (!ok.length) return <p className="py-4 text-sm text-muted-foreground" data-testid="factors">Too few whole months in this window that the library already covers (it is published about two months behind).</p>;
  const factors = ok.reduce<string[]>((a, r) => (r.factors.length > a.length ? r.factors : a), []);
  return (
    <div className="overflow-x-auto" data-testid="factors">
      <table className={`${TABLE} min-w-[34rem]`}>
        <thead className="text-xs text-muted-foreground">
          <tr className="border-b">
            <th scope="col" className="py-2 text-left font-medium">Model</th>
            <th scope="col" className={TH}>α a year</th>
            {factors.map((f) => (
              <th key={f} scope="col" className={TH}>{f === "Mkt-RF" ? "Market" : f}</th>
            ))}
            <th scope="col" className={TH}>R²</th>
            <th scope="col" className={TH}>Months</th>
          </tr>
        </thead>
        <tbody>
          {ok.map((r) => (
            <tr key={r.model} className="border-b last:border-0" data-testid="factor-row">
              <th scope="row" className="py-1.5 text-left font-semibold">
                {r.model === "FF3" ? "3 factors" : "5 factors"}
                <span className="block text-xs font-normal text-muted-foreground">{r.first} – {r.last}</span>
              </th>
              <td className={TD}>{pct(r.alphaAnnual)}<span className="block text-xs text-muted-foreground">t {num(r.alphaT, 1)}</span></td>
              {factors.map((f) => {
                const l = r.loadings.find((x) => x.factor === f);
                return (
                  <td key={f} className={TD}>
                    {l ? num(l.beta) : "—"}
                    {l ? <span className="block text-xs text-muted-foreground">t {num(l.t, 1)}</span> : null}
                  </td>
                );
              })}
              <td className={TD}>{num(r.r2)}</td>
              <td className={TD}>{r.months}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
