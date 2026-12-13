// D-065 (owner's Batch 2) items 4, 5 and 9: the what-if mix, the "Add X?" candidate screen and the rebalancing trades.
// The two forms are plain GET forms: the choice lives in the address (?mix=…, ?cand=…&cw=…) and the server computes it,
// so a what-if can be linked and nothing runs in the browser.
import { money } from "@/lib/money-format";
import type { Trade } from "@/lib/wm/concentration";
import type { Candidate, MixStats } from "@/lib/wm/whatif";
import { buttonClass, inputClass } from "../ui";
import { num, pct, pp, signedNum } from "./fmt";

type Keep = Record<string, string | undefined>;
const Hidden = ({ keep }: { keep: Keep }) => (
  <>
    {Object.entries(keep).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
  </>
);

export function WhatIfForm({ keep, mix, choices, message }: { keep: Keep; mix: string; choices: string[]; message: string | null }) {
  return (
    <form method="get" action="/portfolio/analytics" className="flex flex-col gap-2" data-testid="whatif-form">
      <Hidden keep={keep} />
      <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
        Proposed mix — TICKER:weight %, separated by commas
        <input name="mix" defaultValue={mix} list="whatif-tickers" className={inputClass} autoComplete="off" spellCheck={false} />
      </label>
      <datalist id="whatif-tickers">
        {choices.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <p className="text-xs text-muted-foreground">Any ticker with stored closes: your holdings, your watchlists, the class ETFs ({choices.slice(0, 12).join(", ")}{choices.length > 12 ? ", …" : ""}). Weights are scaled to 100 %.</p>
      {message ? <p role="alert" className="text-sm text-[var(--down-text)]">{message}</p> : null}
      <div>
        <button type="submit" className={buttonClass("primary")}>Compare</button>
      </div>
    </form>
  );
}

export function WhatIfTable({ current, proposed, inflation, start }: { current: MixStats | null; proposed: MixStats | null; inflation: number; start: number }) {
  const rows: { label: string; get: (m: MixStats) => string; diff: (a: MixStats, b: MixStats) => string }[] = [
    { label: "Return, a year", get: (m) => pct(m.ret), diff: (a, b) => pp(b.ret - a.ret) },
    { label: "Volatility", get: (m) => pct(m.volatility), diff: (a, b) => pp(b.volatility - a.volatility) },
    { label: "Sharpe", get: (m) => num(m.sharpe), diff: (a, b) => signedNum(b.sharpe - a.sharpe) },
    { label: "Max drawdown", get: (m) => pct(m.maxDrawdown), diff: (a, b) => pp(b.maxDrawdown - a.maxDrawdown) },
    { label: "Real return, a year", get: (m) => pct(m.realReturn), diff: (a, b) => pp(b.realReturn - a.realReturn) },
    { label: "Monte Carlo median in 10 y (today's $)", get: (m) => money(m.mc?.median ?? null), diff: (a, b) => (a.mc && b.mc ? money(b.mc.median - a.mc.median) : "—") },
    { label: "Monte Carlo P5 – P95 (today's $)", get: (m) => (m.mc ? `${money(m.mc.p5)} – ${money(m.mc.p95)}` : "—"), diff: () => "" },
    { label: "Chance of ending below the start", get: (m) => pct(m.mc?.probLoss ?? null, 1), diff: (a, b) => (a.mc && b.mc ? pp(b.mc.probLoss - a.mc.probLoss, 1) : "—") },
  ];
  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[30rem] text-xs tabular-nums sm:text-sm" data-testid="whatif">
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b">
              <th scope="col" className="py-2 text-left font-medium">Over the window</th>
              <th scope="col" className="py-2 text-right font-medium">Current mix</th>
              <th scope="col" className="py-2 text-right font-medium">Proposed</th>
              <th scope="col" className="py-2 text-right font-medium">Difference</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className="border-b last:border-0">
                <th scope="row" className="py-1.5 text-left font-normal">{r.label}</th>
                <td className="py-1.5 text-right">{current ? r.get(current) : "—"}</td>
                <td className="py-1.5 text-right">{proposed ? r.get(proposed) : "—"}</td>
                <td className="py-1.5 text-right font-medium">{current && proposed ? r.diff(current, proposed) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        Both mixes held at fixed weights over the window, rebalanced daily. Real return = (1 + return) / (1 + US CPI inflation over the window, {pct(inflation, 2)} a year) − 1.
        Monte Carlo: {money(start)} today, no contributions, 10 years, 1,000 paths drawn from each mix&apos;s own whole months, fixed seed — illustrative, not a forecast.
      </p>
    </div>
  );
}

export function CandidateForm({ keep, cand, weight, choices }: { keep: Keep; cand: string; weight: string; choices: string[] }) {
  return (
    <form method="get" action="/portfolio/analytics" className="flex flex-wrap items-end gap-3" data-testid="candidate-form">
      <Hidden keep={keep} />
      <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
        Ticker
        <input name="cand" defaultValue={cand} list="candidate-tickers" className={`${inputClass} w-36`} autoComplete="off" spellCheck={false} />
      </label>
      <datalist id="candidate-tickers">
        {choices.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
        Weight %
        <input name="cw" defaultValue={weight} inputMode="decimal" className={`${inputClass} w-24`} />
      </label>
      <button type="submit" className={buttonClass("primary")}>Screen</button>
    </form>
  );
}

export function CandidateTable({ symbol, c }: { symbol: string; c: Candidate }) {
  return (
    <div className="flex flex-col gap-3" data-testid="candidate">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm tabular-nums sm:grid-cols-4">
        <div><dt className="text-xs text-muted-foreground">{symbol}: return a year</dt><dd className="font-semibold">{pct(c.ret)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Volatility</dt><dd className="font-semibold">{pct(c.volatility)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Sharpe</dt><dd className="font-semibold">{num(c.sharpe)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Correlation with the portfolio</dt><dd className="font-semibold" data-testid="candidate-correlation">{num(c.correlation)}</dd></div>
      </dl>
      <div className="overflow-x-auto">
        <table className="w-full text-xs tabular-nums sm:text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b">
              <th scope="col" className="py-2 text-left font-medium">Portfolio</th>
              <th scope="col" className="py-2 text-right font-medium">Return</th>
              <th scope="col" className="py-2 text-right font-medium">Volatility</th>
              <th scope="col" className="py-2 text-right font-medium">Sharpe</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b">
              <th scope="row" className="py-1.5 text-left font-normal">Today&apos;s mix</th>
              <td className="py-1.5 text-right">{pct(c.before.ret)}</td>
              <td className="py-1.5 text-right">{pct(c.before.volatility)}</td>
              <td className="py-1.5 text-right">{num(c.before.sharpe)}</td>
            </tr>
            <tr>
              <th scope="row" className="py-1.5 text-left font-semibold">With {symbol} at {pct(c.weight, 0)}</th>
              <td className="py-1.5 text-right">{pct(c.after.ret)}</td>
              <td className="py-1.5 text-right font-semibold">{pct(c.after.volatility)}</td>
              <td className="py-1.5 text-right font-semibold" data-testid="candidate-sharpe">{num(c.after.sharpe)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">With {symbol}: (1 − w) × today&apos;s mix + w × {symbol}, rebalanced daily over the window.</p>
    </div>
  );
}

export function TradesTable({ trades, unpriced, offBy }: { trades: Trade[]; unpriced: string[]; offBy: number | null }) {
  if (!trades.length) return <p className="text-sm text-muted-foreground" data-testid="trades">No trade needed: every class is at its target.</p>;
  const net = trades.reduce((a, t) => a + t.amount, 0);
  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[28rem] text-xs tabular-nums sm:text-sm" data-testid="trades">
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b">
              <th scope="col" className="py-2 text-left font-medium">Ticker</th>
              <th scope="col" className="py-2 text-left font-medium">Trade</th>
              <th scope="col" className="py-2 text-right font-medium">Units</th>
              <th scope="col" className="py-2 text-right font-medium">Price</th>
              <th scope="col" className="py-2 text-right font-medium">Amount</th>
            </tr>
          </thead>
          <tbody>
            {trades.map((t) => (
              <tr key={t.symbol} className="border-b last:border-0">
                <th scope="row" className="py-1.5 text-left font-semibold">
                  {t.symbol}
                  {t.viaEtf ? <span className="block text-xs font-normal text-muted-foreground">class ETF — not held yet</span> : null}
                </th>
                <td className="py-1.5 text-left">{t.amount > 0 ? "Buy" : "Sell"}</td>
                <td className="py-1.5 text-right">{num(Math.abs(t.units))}</td>
                <td className="py-1.5 text-right">{money(t.price)}</td>
                <td className="py-1.5 text-right">{money(Math.abs(t.amount))}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="text-xs">
              <td colSpan={4} className="pt-2 text-muted-foreground">Net (buys − sells)</td>
              <td className="pt-2 text-right">{money(net)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        Each class&apos;s gap to its target, split over its holdings by value; at the latest closes in US dollars, before costs and taxes; units are fractional.
        {offBy !== null ? ` The targets add up to ${offBy.toFixed(2)}%, not 100 %, so the trades do not net to 0.` : ""}
        {unpriced.length ? ` No price for ${unpriced.join(", ")}: left out.` : ""}
      </p>
    </div>
  );
}
