// D-064 item 6: the further measures over the window, as tiles. Methods: the methodology drawer.
import { money } from "@/lib/money-format";
import type { Extra } from "@/lib/wm/analytics";
import { keepCase } from "@/lib/keep-case";
import { cn } from "@/lib/utils";
import { num, pct } from "./fmt";

export default function ExtraTiles({ x }: { x: Extra }) {
  const tiles = [
    { label: "Sortino", value: num(x.sortino), sub: "return over downside deviation" },
    { label: "Calmar", value: num(x.calmar), sub: "return over max drawdown" },
    { label: "CVaR / ES 97.5%", value: pct(x.es975), sub: `${money(Number.isFinite(x.es975Usd) ? x.es975Usd : null)} on an average bad day` },
    { label: "Up capture", value: pct(x.upCapture, 0), sub: "of the benchmark's up months" },
    { label: "Down capture", value: pct(x.downCapture, 0), sub: "of the benchmark's down months" },
    { label: "Best month", value: pct(x.bestMonth), sub: `of ${x.months} whole months` },
    { label: "Worst month", value: pct(x.worstMonth), sub: `of ${x.months} whole months` },
    { label: "Positive months", value: pct(x.positiveMonths, 0), sub: `of ${x.months}` },
  ];
  return (
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="extra-tiles">
      {tiles.map((t) => (
        <li key={t.label} className="flex min-w-0 flex-col gap-0.5 border-t border-t-[var(--rule-strong)] pt-2 dark:rounded-panel dark:border dark:bg-card dark:p-3">
          <span className={cn("text-xs font-semibold text-ink-2 dark:text-[11px] dark:font-normal dark:tracking-[0.04em] dark:text-ink-3 dark:uppercase", keepCase(t.label))}>{t.label}</span>
          <span className="font-serif text-2xl leading-tight font-semibold tracking-tight whitespace-nowrap tabular-nums sm:text-[34px] dark:text-[22px] dark:font-bold" data-testid="kpi-value">{t.value}</span>
          <span className="text-xs text-muted-foreground tabular-nums">{t.sub}</span>
        </li>
      ))}
    </ul>
  );
}
