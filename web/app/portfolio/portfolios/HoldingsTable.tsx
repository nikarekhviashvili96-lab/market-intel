"use client";

// The holdings table (SPEC-0005 REQ-505; SPEC-0015 REQ-1504, REQ-1517 — PLAN-0003 T21): one row per ticker — weight,
// ticker and name, the quantity held today in today's shares, latest close, and the five money lines the owner reads:
// cost paid, market value, price gain, "Dividends and adjustments (approx.)" and total gain, with the return labelled
// "Total return, dividends reinvested" — its lots under it (edit, delete), and a total row whose weights are 100%.
// Every number comes from lib/wm/fifo.ts (and lib/portfolio-summary.ts for the totals); this component only lays them
// out. The adjusted cost is never shown. SPEC-0010 REQ-1015: the money in USD; the latest close and the entered buy
// price in the ticker's own currency; local, FX and USD returns per holding.
import Link from "next/link";
import { Fragment, useActionState, useState } from "react";
import { TickerLogo } from "@/app/components/Logo";
import type { LogoProfile } from "@/lib/logos";
import { companyHref } from "@/lib/company/format";
import { formatDate } from "@/lib/format";
import { localMoney } from "@/lib/fx";
import { money, quantity, signOf, signedMoney, signedPct, weightPct } from "@/lib/money-format";
import type { SellTotals } from "@/lib/portfolio-summary";
import { BASIS_UNAVAILABLE } from "@/lib/wm/basis";
import { ADJUSTMENTS_LABEL, returnLabel, type HoldingResult, type LotResult, type MoneyLines } from "@/lib/wm/fifo";
import PendingButton from "@/app/components/PendingButton";
import ScrollHint from "@/app/components/ScrollHint";
import { CARD_BLEED } from "@/app/components/SectionCard";
import { useUrlChoice } from "@/lib/use-url-state";
import { deleteLot, updateLot, type ActionState } from "../actions";
import { ActionMessage, buttonClass, inputClass } from "../ui";
import SellForm, { type SellContext } from "./SellForm";

// ten columns in the page's width at 1440 px: 6 px on each side, so that longer amounts still fit the card
const TH = "px-1.5 py-3 font-medium";
const TD = "px-1.5 py-3 text-right whitespace-nowrap tabular-nums";
const SMALL = "px-1.5 py-2 text-right whitespace-nowrap tabular-nums";
const COLUMNS = 10;

const signClass = (v: number | null) => {
  const sign = signOf(v);
  return sign === 1 ? "text-[var(--up)]" : sign === -1 ? "text-[var(--down-text)]" : undefined;
};
const pctOf = (r: number | null) => (r === null ? null : r * 100);

/** The five money cells of a row, in the owner's order; "—" where there is no number. `ids`: the holding row's test ids. */
export function MoneyCells({ lines, cell, ids = false, under }: { lines: MoneyLines | null; cell: string; ids?: boolean; under?: React.ReactNode }) {
  const id = (name: string) => (ids ? name : undefined);
  return (
    <>
      <td className={cell} data-testid={id("holding-cost-paid")}>{money(lines?.costPaid ?? null)}</td>
      <td className={`${cell} font-medium`} data-testid={id("holding-market-value")}>{money(lines?.value ?? null)}</td>
      <td className={`${cell} ${signClass(lines?.priceGain ?? null) ?? ""}`} data-testid={id("holding-price-gain")}>{signedMoney(lines?.priceGain ?? null)}</td>
      <td className={cell} data-testid={id("holding-adjustments")}>{signedMoney(lines?.adjustments ?? null)}</td>
      <td className={cell}>
        <span className={signClass(lines?.totalGain ?? null)} data-testid={id("holding-total-gain")}>{signedMoney(lines?.totalGain ?? null)}</span>
        {under}
      </td>
    </>
  );
}

/** The money columns' headers, shared with the Sales list and Closed positions (`value`: "Market value" or "Proceeds"). */
export function MoneyHeads({ value = "Market value", total = "Total gain" }: { value?: string; total?: string }) {
  return (
    <>
      <th scope="col" className={`${TH} text-right`}>Cost paid</th>
      <th scope="col" className={`${TH} text-right`}>{value}</th>
      <th scope="col" className={`${TH} text-right`}>Price gain</th>
      <th scope="col" className={`${TH} max-w-36 text-right`}>{ADJUSTMENTS_LABEL}</th>
      <th scope="col" className={`${TH} text-right`}>{total}</th>
    </>
  );
}

function Returns({ h, currency }: { h: HoldingResult; currency: string }) {
  return (
    <span className="mt-0.5 flex flex-col items-end gap-0.5 text-xs whitespace-normal">
      {/* its own lines under the value, no wider than 112 px before it wraps: the cell grows in height, and the ten
          columns stay inside the card at 1440 px (e2e/table-scroll-hint.spec.ts) */}
      <span className="max-w-40 min-w-28 text-muted-foreground" data-testid="holding-return-label">{returnLabel(h.lines?.totalReturn ?? null)}</span>
      {currency !== "USD" && h.lines ? (
        <span className="max-w-40 text-muted-foreground" data-testid="fx-returns">
          local {signedPct(pctOf(h.localReturn))} · FX {signedPct(pctOf(h.fxReturn))} · USD {signedPct(pctOf(h.usdReturn))}
        </span>
      ) : null}
    </span>
  );
}

export default function HoldingsTable({
  holdings,
  totals,
  weights,
  names,
  logos,
  sell,
}: {
  /** The portfolio's entries and price basis, for the Sell form (its `today` and `currencies` serve the table too). */
  sell: SellContext;
  /** lib/wm/fifo.ts: what is held after the sales, largest first. */
  holdings: HoldingResult[];
  totals: SellTotals;
  /** Each ticker's share of the market value, %; null without a number. */
  weights: Record<string, number | null>;
  names: Record<string, string>;
  /** What ties each logo to the company (lib/logos.ts). */
  logos: Record<string, LogoProfile>;
}) {
  const { today, currencies } = sell;
  // the open holding is in the address (?lots=MSFT; SPEC-0016 REQ-1621), replacing the current entry
  const [shown, setShown] = useUrlChoice<string>("lots", ["", ...holdings.map((h) => h.symbol)], "");
  const open = shown || null;
  const setOpen = (symbol: string | null) => setShown(symbol ?? "");
  // the Sell form opens from a row, pre-filled with its ticker and the quantity held today (REQ-1510)
  const [selling, setSelling] = useState<string | null>(null);
  const sellable = holdings.filter((h) => h.quantity > 0);
  return (
    <>
    {selling ? (
      <section aria-label="Sell" className="rounded-ctl border bg-soft p-4 max-sm:-mx-[var(--card-pad)] max-sm:rounded-none max-sm:border-x-0">
        <SellForm
          key={selling}
          context={sell}
          symbols={sellable.map((h) => h.symbol)}
          symbol={selling}
          quantity={sellable.find((h) => h.symbol === selling)?.quantity ?? null}
          onDone={() => setSelling(null)}
        />
      </section>
    ) : null}
    <div className={CARD_BLEED}>
      <ScrollHint className="relative">
        <table className="w-full min-w-[1100px] text-sm" data-testid="holdings">
          <thead className="border-b text-xs text-muted-foreground">
            <tr>
              <th scope="col" className={`${TH} pl-4 text-right`}>Weight</th>
              <th scope="col" className={`${TH} text-left`}>Ticker</th>
              <th scope="col" className={`${TH} text-right`}>Quantity</th>
              <th scope="col" className={`${TH} text-right`}>Latest close</th>
              <MoneyHeads />
              <th scope="col" className="px-1.5 py-3"><span className="sr-only">Lots</span></th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {holdings.map((h) => {
              const ccy = currencies[h.symbol] ?? "USD";
              const noBasis = h.lots.some((l) => l.status === "unavailable");
              return (
              <Fragment key={h.symbol}>
                <tr data-symbol={h.symbol}>
                  <td className={`${TD} pl-4 font-medium`}>{weightPct(weights[h.symbol] ?? null)}</td>
                  <th scope="row" className="max-w-40 px-1.5 py-3 text-left font-normal">
                    <span className="flex items-center gap-3">
                      <TickerLogo ticker={h.symbol} name={names[h.symbol]} profile={logos[h.symbol]} />
                      <span className="min-w-0">
                        <Link href={companyHref(h.symbol)} className="block font-semibold decoration-primary/60 underline-offset-2 hover:underline" data-testid="company-link">{h.symbol}</Link>
                        <span className="block truncate text-xs text-muted-foreground" title={names[h.symbol]}>{names[h.symbol] ?? h.symbol}</span>
                      </span>
                    </span>
                  </th>
                  <td className={TD}>{h.quantity > 0 ? quantity(h.quantity) : "—"}</td>
                  <td className={TD}>
                    {h.latestClose === null ? (
                      <span className="text-xs text-muted-foreground" data-testid="loading-prices">loading prices…</span>
                    ) : (
                      <>
                        <span className="block">{localMoney(h.latestClose, ccy)}</span>
                        <span className="block text-xs text-muted-foreground">{h.latestDate ? formatDate(h.latestDate) : "—"}</span>
                      </>
                    )}
                  </td>
                  <MoneyCells
                    lines={h.lines}
                    cell={TD}
                    ids
                    under={noBasis ? <span className="block text-xs text-muted-foreground">{BASIS_UNAVAILABLE}</span> : <Returns h={h} currency={ccy} />}
                  />
                  <td className="py-3 pr-1.5 text-right">
                    <span className="inline-flex items-center">
                      {h.quantity > 0 ? (
                        <button
                          type="button"
                          // above its neighbour, whose tap layer would otherwise take 1.5 px of this button's edge (REQ-1624)
                          className={buttonClass("outline", "relative z-[1] px-2 text-xs")}
                          data-testid="holding-sell"
                          aria-label={`Sell ${h.symbol}`}
                          onClick={() => setSelling(h.symbol)}
                        >
                          Sell
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className={buttonClass("ghost", "px-2 text-xs")}
                        aria-expanded={open === h.symbol}
                        onClick={() => setOpen(open === h.symbol ? null : h.symbol)}
                      >
                        {h.lots.length} {h.lots.length === 1 ? "lot" : "lots"}
                        <svg viewBox="0 0 16 16" className={`size-3.5 transition-transform ${open === h.symbol ? "rotate-180" : ""}`} aria-hidden="true">
                          <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                        </svg>
                      </button>
                    </span>
                  </td>
                </tr>
                {open === h.symbol ? h.lots.map((l) => <LotLine key={l.lot.id} result={l} today={today} currency={ccy} />) : null}
              </Fragment>
              );
            })}
          </tbody>
          <tfoot className="border-t bg-muted/40 font-medium">
            <tr>
              <td className={`${TD} pl-4`} data-testid="total-weight">{weightPct(totals.weight)}</td>
              <th scope="row" className="px-3 py-3 text-left">Total</th>
              <td className={TD} />
              <td className={`${TD} text-xs font-normal text-muted-foreground`}>in USD</td>
              <td className={TD}>{money(totals.cost)}</td>
              <td className={TD}>{money(totals.marketValue)}</td>
              <td className={`${TD} ${signClass(totals.priceGain) ?? ""}`}>{signedMoney(totals.priceGain)}</td>
              <td className={TD}>{signedMoney(totals.adjustments)}</td>
              <td className={`${TD} ${signClass(totals.pnl) ?? ""}`}>{signedMoney(totals.pnl)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </ScrollHint>
    </div>
    </>
  );
}

function LotLine({ result, today, currency }: { result: LotResult; today: string; currency: string }) {
  const { lot } = result;
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [state, action, pending] = useActionState<ActionState, FormData>(async (prev, form) => {
    const r = await updateLot(prev, form);
    if (r?.ok) setEditing(false);
    return r;
  }, null);
  // a delete the database's check refuses (a later sale would exceed the holding) answers in its own words
  const [deleted, remove, removing] = useActionState<ActionState, FormData>(deleteLot, null);
  if (editing) {
    return (
      <tr className="bg-muted/30">
        <td colSpan={COLUMNS} className="px-4 py-3">
          <form action={action} className="flex flex-wrap items-end gap-2" aria-label={`Edit lot of ${lot.symbol}`}>
            <input type="hidden" name="id" value={lot.id} />
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Quantity
              <input name="quantity" inputMode="decimal" defaultValue={lot.quantity} required className={`${inputClass} w-28`} />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Buy price ({currency})
              <input name="buyPrice" inputMode="decimal" defaultValue={lot.buyPrice} required className={`${inputClass} w-28`} />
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
  const note =
    result.status === "unavailable" ? `${BASIS_UNAVAILABLE}${result.date ? ` (${formatDate(result.date)})` : ""}`
    : result.status === "pending" ? "waiting for its first close"
    : result.status === "no rate" ? "no exchange rate on its date"
    : result.held <= 0 ? "sold in full"
    : result.held < result.bought ? `${quantity(result.held)} still held`
    : null;
  return (
    <tr className="bg-muted/30 text-xs text-muted-foreground" data-testid="lot-row">
      <td className="px-3 py-2 pl-4" />
      <td className="px-3 py-2 text-left" colSpan={3}>
        {/* the figures as entered (AC-1512: "bought 10 at 200"), whatever a later split made of them */}
        bought {quantity(lot.quantity)} at {localMoney(lot.buyPrice, currency)} on {formatDate(lot.buyDate)}
        {note ? <span className="block">{note}</span> : null}
        {deleted && !deleted.ok ? <span className="block text-[var(--down-text)]" role="status">{deleted.message}</span> : null}
      </td>
      <MoneyCells lines={result.lines} cell={SMALL} />
      <td className="px-1.5 py-2 text-right">
        {confirming ? (
          <form action={remove} className="inline-flex gap-1">
            <input type="hidden" name="id" value={lot.id} />
            <PendingButton pending={removing} pendingText="Deleting…" className={buttonClass("danger", "px-3 text-xs")}>Delete lot</PendingButton>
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
