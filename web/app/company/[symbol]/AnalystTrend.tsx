// Analysts (SPEC-0011 REQ-1116): how many analysts rate the stock strong buy … strong sell, this month and the months
// before, as Yahoo's recommendationTrend gives them. Each month is one segmented bar (the parts of a whole, 2 px gaps,
// 4 px corners) on a diverging scale — blue for buy, grey for hold, red for sell (globals.css --rec-*, the dataviz
// skill's diverging rule); the legend names every part with this month's count, so no figure is colour alone.
import type { RecommendationMonth } from "@/lib/company/parse";

const PARTS = [
  ["strongBuy", "Strong buy", "var(--rec-strong-buy)"],
  ["buy", "Buy", "var(--rec-buy)"],
  ["hold", "Hold", "var(--rec-hold)"],
  ["sell", "Sell", "var(--rec-sell)"],
  ["strongSell", "Strong sell", "var(--rec-strong-sell)"],
] as const;

/** The calendar month that many months before `asOf`, as the rest of the site writes a month: "Nov 2026" — never
 *  "Nov 26", which reads as a day. */
function monthName(monthsAgo: number, asOf: Date): string {
  const d = new Date(Date.UTC(asOf.getUTCFullYear(), asOf.getUTCMonth() - monthsAgo, 1));
  return d.toLocaleString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

export default function AnalystTrend({ months, asOf }: { months: RecommendationMonth[]; asOf: Date }) {
  const now = months.find((m) => m.monthsAgo === 0) ?? months.at(-1)!;
  return (
    <div className="flex flex-col gap-4" data-testid="analysts">
      <ul className="flex flex-wrap gap-x-4 gap-y-1.5 type-meta" aria-label="This month's ratings">
        {PARTS.map(([key, label, color]) => (
          <li key={key} className="flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2.5 rounded-[3px]" style={{ background: color }} />
            <span className="text-ink-2">{label}</span>
            <span className="font-medium tabular-nums">{now[key]}</span>
          </li>
        ))}
      </ul>
      <ol className="flex flex-col gap-2.5">
        {[...months].reverse().map((m) => {
          const total = m.strongBuy + m.buy + m.hold + m.sell + m.strongSell;
          const summary = PARTS.map(([key, label]) => `${label} ${m[key]}`).join(", ");
          return (
            <li key={m.monthsAgo} className="grid grid-cols-[4rem_1fr_2.5rem] items-center gap-3 type-meta">
              <span className="text-ink-2">{m.monthsAgo === 0 ? "Now" : monthName(m.monthsAgo, asOf)}</span>
              <span className="flex h-3 gap-[2px]" role="img" aria-label={`${summary} (${total} analysts)`}>
                {PARTS.filter(([key]) => m[key] > 0).map(([key, label, color]) => (
                  <span key={key} title={`${label}: ${m[key]}`} className="h-full rounded-[4px]" style={{ background: color, flexGrow: m[key], flexBasis: 0 }} />
                ))}
              </span>
              <span className="text-right tabular-nums text-ink-2">{total}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
