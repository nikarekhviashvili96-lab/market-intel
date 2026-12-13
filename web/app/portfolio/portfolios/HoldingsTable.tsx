"use client";

// The holdings table (SPEC-0005 REQ-505): one row per ticker — weight, ticker and name, quantity, average buy price,
// latest close, market value, P&L $ and % — its lots under it (edit, delete), and a total row whose weights are 100%.
// Every number comes from lib/portfolio-math.ts; this component only lays them out. SPEC-0010 REQ-1015: market value
// and P&L in USD; average buy and latest close in the ticker's own currency; local, FX and USD returns per holding.
import Link from "next/link";
import { Fragment, useActionState, useState } from "react";
import { TickerLogo } from "@/app/components/Logo";
import type { LogoProfile } from "@/lib/logos";
import { Badge } from "@/components/ui/badge";
import { companyHref } from "@/lib/company/format";
import { formatDate } from "@/lib/format";
import { localMoney } from "@/lib/fx";
import { money, quantity, signOf, signedMoney, signedPct, weightPct } from "@/lib/money-format";
import type { LocalView } from "@/lib/multi-currency";
import type { HoldingRow, LotRow, Totals } from "@/lib/portfolio-math";
import PendingButton from "@/app/components/PendingButton";
import { useUrlChoice } from "@/lib/use-url-state";
import { deleteLot, updateLot, type ActionState } from "../actions";
import { ActionMessage, buttonClass, inputClass } from "../ui";

const VARIANT = { 1: "up", 0: "flat", [-1]: "down" } as const;

function Pnl({ value, pct }: { value: number | null; pct: number | null }) {
  const sign = signOf(value);
  return (
    <span className="flex flex-col items-end gap-0.5">
      <span className={sign === 1 ? "text-[var(--up)]" : sign === -1 ? "text-[var(--down-text)]" : undefined}>{signedMoney(value)}</span>
      <Badge variant={sign === null ? "flat" : VARIANT[sign]}>{signedPct(pct)}</Badge>
    </span>
  );
}

const TH = "px-3 py-3 font-medium";
const TD = "px-3 py-3 text-right whitespace-nowrap tabular-nums";

const pctOf = (r: number | null) => (r === null ? null : r * 100);

function Returns({ v }: { v: LocalView | undefined }) {
  if (!v) return <span className="text-muted-foreground">—</span>;
  if (v.currency === "USD") return <span className="text-xs text-muted-foreground">USD</span>;
  return (
    <span className="flex flex-col items-end gap-0.5 text-xs" data-testid="fx-returns">
      <span>
        <span className="text-muted-foreground">local </span>
        {signedPct(pctOf(v.localReturn))}
      </span>
      <span>
        <span className="text-muted-foreground">FX </span>
        {signedPct(pctOf(v.fxReturn))}
      </span>
      <span className="font-medium">
        <span className="font-normal text-muted-foreground">USD </span>
        {signedPct(pctOf(v.usdReturn))}
      </span>
    </span>
  );
}

export default function HoldingsTable({
  holdings,
  totals,
  names,
  logos,
  today,
  local,
  localBuy,
}: {
  holdings: HoldingRow[];
  totals: Totals;
  names: Record<string, string>;
  /** What ties each logo to the company (lib/logos.ts). */
  logos: Record<string, LogoProfile>;
  today: string;
  /** Each holding in its own currency (lib/multi-currency.ts). */
  local: Record<string, LocalView>;
  /** Each lot's buy price as entered, in its ticker's currency. */
  localBuy: Record<string, number>;
}) {
  // the open holding is in the address (?lots=MSFT; SPEC-0016 REQ-1621), replacing the current entry
  const [shown, setShown] = useUrlChoice<string>("lots", ["", ...holdings.map((h) => h.symbol)], "");
  const open = shown || null;
  const setOpen = (symbol: string | null) => setShown(symbol ?? "");
  return (
    <div className="overflow-hidden rounded-xl border bg-card shadow-xs">
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[980px] text-sm" data-testid="holdings">
          <thead className="border-b text-xs text-muted-foreground">
            <tr>
              <th scope="col" className={`${TH} pl-4 text-right`}>Weight</th>
              <th scope="col" className={`${TH} text-left`}>Ticker</th>
              <th scope="col" className={`${TH} text-right`}>Quantity</th>
              <th scope="col" className={`${TH} text-right`}>Avg buy</th>
              <th scope="col" className={`${TH} text-right`}>Latest close</th>
              <th scope="col" className={`${TH} text-right`}>Market value</th>
              <th scope="col" className={`${TH} text-right`}>P&amp;L</th>
              <th scope="col" className={`${TH} text-right`}>Return</th>
              <th scope="col" className="px-2 py-3"><span className="sr-only">Lots</span></th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {holdings.map((h) => {
              const v = local[h.symbol];
              const ccy = v?.currency ?? "USD";
              return (
              <Fragment key={h.symbol}>
                <tr>
                  <td className={`${TD} pl-4 font-medium`}>{weightPct(h.weight)}</td>
                  <th scope="row" className="max-w-60 px-3 py-3 text-left font-normal">
                    <span className="flex items-center gap-3">
                      <TickerLogo ticker={h.symbol} name={names[h.symbol]} profile={logos[h.symbol]} />
                      <span className="min-w-0">
                        <Link href={companyHref(h.symbol)} className="block font-semibold decoration-primary/60 underline-offset-2 hover:underline" data-testid="company-link">{h.symbol}</Link>
                        <span className="block truncate text-xs text-muted-foreground" title={names[h.symbol]}>{names[h.symbol] ?? h.symbol}</span>
                      </span>
                    </span>
                  </th>
                  <td className={TD}>{quantity(h.quantity)}</td>
                  <td className={TD}>{localMoney(v?.avgBuy ?? h.avgBuyPrice, ccy)}</td>
                  <td className={TD}>
                    {h.latestClose === null || !v || v.latestClose === null ? (
                      <span className="text-xs text-muted-foreground" data-testid="loading-prices">loading prices…</span>
                    ) : (
                      <>
                        <span className="block">{localMoney(v.latestClose, ccy)}</span>
                        <span className="block text-xs text-muted-foreground">{v.latestDate ? formatDate(v.latestDate) : "—"}</span>
                      </>
                    )}
                  </td>
                  <td className={`${TD} font-medium`}>{money(h.marketValue)}</td>
                  <td className={TD}><Pnl value={h.pnl} pct={h.pnlPct} /></td>
                  <td className={TD}><Returns v={v} /></td>
                  <td className="px-2 py-3 text-right">
                    <button
                      type="button"
                      className={buttonClass("ghost", "px-3 text-xs")}
                      aria-expanded={open === h.symbol}
                      onClick={() => setOpen(open === h.symbol ? null : h.symbol)}
                    >
                      {h.lots.length} {h.lots.length === 1 ? "lot" : "lots"}
                      <svg viewBox="0 0 16 16" className={`size-3.5 transition-transform ${open === h.symbol ? "rotate-180" : ""}`} aria-hidden="true">
                        <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                      </svg>
                    </button>
                  </td>
                </tr>
                {open === h.symbol ? h.lots.map((l) => <LotLine key={l.id} lot={l} today={today} currency={ccy} localBuy={localBuy[l.id] ?? l.buyPrice} />) : null}
              </Fragment>
              );
            })}
          </tbody>
          <tfoot className="border-t-2 bg-muted/40 font-medium">
            <tr>
              <td className={`${TD} pl-4`} data-testid="total-weight">{weightPct(totals.weight)}</td>
              <th scope="row" className="px-3 py-3 text-left">Total</th>
              <td className={TD} />
              <td className={TD} />
              <td className={`${TD} text-xs font-normal text-muted-foreground`}>cost {money(totals.cost)}</td>
              <td className={TD}>{money(totals.marketValue)}</td>
              <td className={TD}><Pnl value={totals.pnl} pct={totals.pnlPct} /></td>
              <td className={`${TD} text-xs font-normal text-muted-foreground`}>in USD</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

function LotLine({ lot, today, currency, localBuy }: { lot: LotRow; today: string; currency: string; localBuy: number }) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [state, action, pending] = useActionState<ActionState, FormData>(async (prev, form) => {
    const r = await updateLot(prev, form);
    if (r?.ok) setEditing(false);
    return r;
  }, null);
  if (editing) {
    return (
      <tr className="bg-muted/30">
        <td colSpan={9} className="px-4 py-3">
          <form action={action} className="flex flex-wrap items-end gap-2" aria-label={`Edit lot of ${lot.symbol}`}>
            <input type="hidden" name="id" value={lot.id} />
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Quantity
              <input name="quantity" inputMode="decimal" defaultValue={lot.quantity} required className={`${inputClass} w-28`} />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Buy price ({currency})
              <input name="buyPrice" inputMode="decimal" defaultValue={localBuy} required className={`${inputClass} w-28`} />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Buy date
              <input name="buyDate" type="date" max={today} defaultValue={lot.buyDate} required className={`${inputClass} w-40`} />
            </label>
            <PendingButton pending={pending} pendingText="Saving…" className={buttonClass("primary")}>Save</PendingButton>
            <button type="button" className={buttonClass("outline")} onClick={() => setEditing(false)}>Cancel</button>
            <ActionMessage state={state} />
          </form>
        </td>
      </tr>
    );
  }
  return (
    <tr className="bg-muted/30 text-xs text-muted-foreground">
      <td className="px-3 py-2 pl-4" />
      <td className="px-3 py-2 text-left">bought {formatDate(lot.buyDate)}</td>
      <td className="px-3 py-2 text-right tabular-nums">{quantity(lot.quantity)}</td>
      <td className="px-3 py-2 text-right tabular-nums">{localMoney(localBuy, currency)}</td>
      <td className="px-3 py-2" />
      <td className="px-3 py-2 text-right tabular-nums">{money(lot.marketValue)}</td>
      <td className="px-3 py-2 text-right tabular-nums">{signedMoney(lot.pnl)} · {signedPct(lot.pnlPct)}</td>
      <td className="px-3 py-2" />
      <td className="px-2 py-2 text-right">
        {confirming ? (
          <form action={deleteLot} className="inline-flex gap-1">
            <input type="hidden" name="id" value={lot.id} />
            <PendingButton pendingText="Deleting…" className={buttonClass("danger", "px-3 text-xs")}>Delete lot</PendingButton>
            <button type="button" className={buttonClass("outline", "px-3 text-xs")} onClick={() => setConfirming(false)}>Keep</button>
          </form>
        ) : (
          <span className="inline-flex gap-1">
            <button type="button" className={buttonClass("ghost", "px-3 text-xs")} onClick={() => setEditing(true)}>Edit</button>
            <button type="button" className={buttonClass("ghost", "px-3 text-xs")} onClick={() => setConfirming(true)}>Delete</button>
          </span>
        )}
      </td>
    </tr>
  );
}
