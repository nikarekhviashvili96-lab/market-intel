// D-064 item 3: today's holdings held unchanged through three historical windows (lib/wm/risk.ts stressTest), with
// each holding's contribution in percentage points and dollars. A holding without closes at a window's edges is shown
// as excluded, never guessed.
import ScrollHint from "@/app/components/ScrollHint";
import { money, signedMoney } from "@/lib/money-format";
import type { StressResult } from "@/lib/wm/risk";
import { pct, signedPctOf } from "./fmt";

const ppText = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(2)} pp`;

export default function StressTests({ results, total }: { results: StressResult[]; total: number }) {
  return (
    <div className="flex flex-col gap-4" data-testid="stress-tests">
      <ScrollHint>
        <table className="w-full text-xs tabular-nums sm:text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b">
              <th scope="col" className="py-2 text-left font-medium">Window</th>
              <th scope="col" className="py-2 pl-3 text-right font-medium">Portfolio</th>
              <th scope="col" className="py-2 pl-3 text-right font-medium">In dollars</th>
              <th scope="col" className="py-2 pl-3 text-right font-medium">SPY</th>
            </tr>
          </thead>
          <tbody>
            {results.map((r) => (
              <tr key={r.window.id} className="border-b last:border-0" data-testid="stress-row">
                <th scope="row" className="min-w-36 py-1.5 text-left font-semibold">
                  {r.window.label}
                  <span className="block text-xs font-normal text-muted-foreground">
                    {r.window.detail} · covers {total > 0 ? pct(r.includedValue / total, 0) : "—"} of today&apos;s value
                  </span>
                </th>
                <td className="py-1.5 pl-3 text-right whitespace-nowrap font-semibold">{r.rows.length ? signedPctOf(r.total) : "—"}</td>
                <td className="py-1.5 pl-3 text-right whitespace-nowrap">{r.rows.length ? signedMoney(r.totalUsd) : "—"}</td>
                <td className="py-1.5 pl-3 text-right whitespace-nowrap">{signedPctOf(r.spy)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollHint>
      {results.map((r, i) => (
        <details key={r.window.id} open={i === 0} className="rounded-ctl bg-soft px-3 py-2" data-testid={`stress-${r.window.id}`}>
          {/* above the table under it, whose head would otherwise take the last pixel of the 44 px tap area (REQ-1624) */}
          <summary className="relative z-[1] flex min-h-11 cursor-pointer items-center text-sm font-semibold">
            {r.window.label}: each holding&apos;s contribution
          </summary>
          {r.rows.length ? (
            <ScrollHint tone="soft">
              <table className="w-full text-xs tabular-nums sm:text-sm">
                <thead className="text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th scope="col" className="py-2 text-left font-medium">Holding</th>
                    <th scope="col" className="py-2 pl-3 text-right font-medium">Weight</th>
                    <th scope="col" className="py-2 pl-3 text-right font-medium">Return</th>
                    <th scope="col" className="py-2 pl-3 text-right font-medium">Contribution</th>
                    <th scope="col" className="py-2 pl-3 text-right font-medium">In dollars</th>
                  </tr>
                </thead>
                <tbody>
                  {r.rows.map((row) => (
                    <tr key={row.symbol} className="border-b">
                      <th scope="row" className="py-1.5 text-left font-semibold">{row.symbol}</th>
                      <td className="py-1.5 pl-3 text-right whitespace-nowrap">{pct(row.weight, 1)}</td>
                      <td className="py-1.5 pl-3 text-right whitespace-nowrap">{signedPctOf(row.ret, 1)}</td>
                      <td className="py-1.5 pl-3 text-right whitespace-nowrap">{ppText(row.pp)}</td>
                      <td className="py-1.5 pl-3 text-right whitespace-nowrap">{signedMoney(row.usd)}</td>
                    </tr>
                  ))}
                  <tr className="font-semibold">
                    <th scope="row" className="py-1.5 text-left">Total</th>
                    <td className="py-1.5 pl-3 text-right whitespace-nowrap">{money(r.includedValue)}</td>
                    <td className="py-1.5 pl-3 text-right whitespace-nowrap" />
                    <td className="py-1.5 pl-3 text-right whitespace-nowrap">{ppText(r.total * 100)}</td>
                    <td className="py-1.5 pl-3 text-right whitespace-nowrap">{signedMoney(r.totalUsd)}</td>
                  </tr>
                </tbody>
              </table>
            </ScrollHint>
          ) : (
            <p className="py-2 text-sm text-muted-foreground">No holding has prices over this window.</p>
          )}
          {r.excluded.length ? (
            <p className="py-2 text-xs text-[var(--warn)]" data-testid="stress-excluded">
              Excluded — no prices at the start or end of this window: {r.excluded.join(", ")}.
            </p>
          ) : null}
        </details>
      ))}
    </div>
  );
}
