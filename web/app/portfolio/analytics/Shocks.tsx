"use client";

// D-064 items 3 and 4: custom shocks by asset class (the owner types a % per class) and the market-shock slider
// (portfolio = β × shock, next to a 100 % equity line, with the historical stress results beside it).
import { useState } from "react";
import ScrollHint from "@/app/components/ScrollHint";
import { money, signedMoney } from "@/lib/money-format";
import { classInfo, type AssetClass } from "@/lib/wm/classes";
import { customShock, marketShock } from "@/lib/wm/risk";
import { cn } from "@/lib/utils";
import { inputClass } from "../ui";
import { num, signedPctOf } from "./fmt";

const EQUITY = new Set<AssetClass>(["us_equity", "europe_equity", "uk_equity", "dev_ex_us_equity", "japan_equity", "em_equity"]);

/** A shock as typed: a number of % from −100 to 100; anything else is refused. */
function parseShock(raw: string): number | null {
  const t = raw.trim().replace(/%$/, "").replace("−", "-").trim();
  if (!/^[+-]?\d{1,3}(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  return n >= -100 && n <= 100 ? n / 100 : null;
}

export function CustomShocks({ holdings }: { holdings: { assetClass: AssetClass; marketValue: number }[] }) {
  const classes = [...new Set(holdings.map((h) => h.assetClass))];
  const [typed, setTyped] = useState<Record<string, string>>(() => Object.fromEntries(classes.map((c) => [c, EQUITY.has(c) ? "−20" : "0"])));
  const parsed = classes.map((c) => [c, parseShock(typed[c] ?? "")] as const);
  const valid = parsed.every(([, v]) => v !== null);
  const result = valid ? customShock(holdings, new Map(parsed.map(([c, v]) => [c, v!]))) : null;
  return (
    <div className="flex flex-col gap-3" data-testid="custom-shocks">
      <ScrollHint>
        <table className="w-full text-xs tabular-nums sm:text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b">
              <th scope="col" className="py-2 text-left font-medium">Asset class</th>
              <th scope="col" className="py-2 pl-3 text-right font-medium">Value</th>
              <th scope="col" className="py-2 pl-3 text-right font-medium">Shock, %</th>
              <th scope="col" className="py-2 pl-3 text-right font-medium">In dollars</th>
            </tr>
          </thead>
          <tbody>
            {classes.map((c) => {
              const row = result?.rows.find((r) => r.assetClass === c);
              const bad = parseShock(typed[c] ?? "") === null;
              return (
                <tr key={c} className="border-b">
                  <th scope="row" className="py-1.5 text-left font-semibold">{classInfo(c).label}</th>
                  <td className="py-1.5 pl-3 text-right whitespace-nowrap">{money(holdings.filter((h) => h.assetClass === c).reduce((a, h) => a + h.marketValue, 0))}</td>
                  <td className="py-1.5 pl-3 text-right whitespace-nowrap">
                    <input
                      className={cn(inputClass, "ml-auto w-16 text-right sm:w-20")}
                      inputMode="decimal"
                      aria-label={`Shock to ${classInfo(c).label}, %`}
                      aria-invalid={bad}
                      value={typed[c] ?? ""}
                      onChange={(e) => setTyped({ ...typed, [c]: e.target.value })}
                    />
                  </td>
                  <td className="py-1.5 pl-3 text-right whitespace-nowrap">{row ? signedMoney(row.usd) : "—"}</td>
                </tr>
              );
            })}
            <tr className="font-semibold">
              <th scope="row" className="py-1.5 text-left">Portfolio</th>
              <td className="py-1.5 pl-3 text-right whitespace-nowrap">{money(holdings.reduce((a, h) => a + h.marketValue, 0))}</td>
              <td className="py-1.5 pl-3 text-right whitespace-nowrap" data-testid="custom-shock-total">{result ? signedPctOf(result.total) : "—"}</td>
              <td className="py-1.5 pl-3 text-right whitespace-nowrap">{result ? signedMoney(result.totalUsd) : "—"}</td>
            </tr>
          </tbody>
        </table>
      </ScrollHint>
      {valid ? null : <p className="text-sm text-[var(--down-text)]">Each shock: a number of % from −100 to 100, at most two decimals.</p>}
      <p className="text-xs text-muted-foreground">Your own shocks, applied to today&apos;s value of each class: value × shock. Not a forecast.</p>
    </div>
  );
}

export type HistoricalLine = { label: string; portfolio: number | null; spy: number | null };

export function MarketShock({ beta, window, value, history }: { beta: number | null; window: string; value: number; history: HistoricalLine[] }) {
  const [shock, setShock] = useState(-20);
  if (beta === null) return <p className="py-6 text-center text-sm text-muted-foreground">No SPY prices over this window, so no beta.</p>;
  const m = marketShock(beta, shock / 100, value);
  return (
    <div className="flex flex-col gap-4" data-testid="market-shock">
      <label className="flex flex-col gap-1.5 text-xs font-semibold text-muted-foreground">
        Market (SPY) move: <span className="text-sm text-foreground tabular-nums">{signedPctOf(shock / 100, 0)}</span>
        <input type="range" min={-50} max={20} step={1} value={shock} onChange={(e) => setShock(Number(e.target.value))} className="h-11 accent-[var(--primary)]" />
      </label>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="flex flex-col gap-0.5 rounded-ctl bg-soft p-3">
          <span className="text-xs text-muted-foreground">Your portfolio (β {num(beta)} × move)</span>
          <span className="text-xl font-semibold tabular-nums" data-testid="market-shock-portfolio">{signedPctOf(m.portfolio, 1)}</span>
          <span className="text-xs text-muted-foreground tabular-nums">{signedMoney(m.portfolioUsd)}</span>
        </div>
        <div className="flex flex-col gap-0.5 rounded-ctl bg-soft p-3">
          <span className="text-xs text-muted-foreground">100% equity (SPY)</span>
          <span className="text-xl font-semibold tabular-nums">{signedPctOf(m.equity, 1)}</span>
          <span className="text-xs text-muted-foreground tabular-nums">{signedMoney(m.equityUsd)}</span>
        </div>
        <div className="flex flex-col gap-1 rounded-ctl bg-soft p-3 text-xs">
          <span className="text-muted-foreground">Historical, today&apos;s mix vs SPY</span>
          {history.map((h) => (
            <span key={h.label} className="tabular-nums">
              {h.label}: <span className="font-semibold">{signedPctOf(h.portfolio, 1)}</span> vs {signedPctOf(h.spy, 1)}
            </span>
          ))}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        β {num(beta)} is measured against SPY (S&amp;P 500) over the {window} window, on the {money(value)} of holdings in the
        calculation. A beta line is linear: real crashes are rarely that tidy — the historical results show what today&apos;s mix
        actually did.
      </p>
    </div>
  );
}
