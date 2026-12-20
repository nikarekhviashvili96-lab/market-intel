"use client";

// Record a sale (SPEC-0015 REQ-1510; PLAN-0003 T22): a held ticker, the quantity, the sale price in the instrument's
// own currency, the sale date — and under them the quantity held on the chosen date, in that date's shares
// (lib/wm/basis.ts `heldOn`, the database's own rule). The database decides whether the sale fits; its refusal is
// shown in its own words ("You hold 6 on that date"). With `sale` the form edits a recorded sale instead.
import { useActionState, useState } from "react";
import PendingButton from "@/app/components/PendingButton";
import { quantity as quantityText } from "@/lib/money-format";
import type { Lot, Sale } from "@/lib/portfolio-math";
import { heldLine } from "@/lib/sale-input";
import { heldOn, type Basis } from "@/lib/wm/basis";
import { addSale, updateSale, type ActionState } from "../actions";
import { Field, buttonClass, inputClass } from "../ui";

/** What the form needs to count a holding on a date: the portfolio's entries and its price basis. */
export type SellContext = { portfolioId: string; lots: Lot[]; sales: Sale[]; basis: Basis; currencies: Record<string, string>; today: string };

export default function SellForm({
  context,
  symbols,
  symbol: firstSymbol,
  quantity: firstQuantity,
  sale,
  onDone,
}: {
  context: SellContext;
  /** The tickers that can be sold: the ones held. */
  symbols: string[];
  /** The ticker the form opens with, and the quantity it pre-fills (what is held today). */
  symbol: string;
  quantity: number | null;
  /** A recorded sale being edited. */
  sale?: Sale;
  onDone: () => void;
}) {
  const { portfolioId, lots, sales, basis, currencies, today } = context;
  const [symbol, setSymbol] = useState(firstSymbol);
  const [date, setDate] = useState(sale?.saleDate ?? today);
  const [state, action, pending] = useActionState<ActionState, FormData>(async (prev, form) => {
    const r = await (sale ? updateSale(prev, form) : addSale(prev, form));
    if (r?.ok) onDone();
    return r;
  }, null);
  // the sale being edited is not part of what is held before it
  const held = heldOn(
    lots.filter((l) => l.symbol === symbol).map((l) => ({ quantity: l.quantity, date: l.buyDate })),
    sales.filter((s) => s.symbol === symbol && s.id !== sale?.id).map((s) => ({ quantity: s.quantity, date: s.saleDate })),
    basis[symbol],
    date,
  );
  const currency = currencies[symbol] ?? "USD";
  return (
    <form action={action} className="flex flex-col gap-2" aria-label={sale ? `Edit sale of ${symbol}` : "Sell"} data-testid="sell-form">
      <input type="hidden" name="portfolioId" value={portfolioId} />
      {sale ? <input type="hidden" name="id" value={sale.id} /> : null}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(4,minmax(0,1fr))_auto_auto] sm:items-end">
        <Field label="Holding">
          {sale ? (
            <input name="symbol" value={symbol} readOnly className={inputClass} />
          ) : (
            <select name="symbol" value={symbol} onChange={(e) => setSymbol(e.target.value)} required className={inputClass}>
              {symbols.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Quantity">
          {/* keyed by the ticker: choosing another holding pre-fills what is held of it */}
          <input key={symbol} name="quantity" inputMode="decimal" defaultValue={sale?.quantity ?? (symbol === firstSymbol ? (firstQuantity ?? "") : "")} required className={inputClass} />
        </Field>
        <Field label={`Sale price (${currency})`}>
          <input name="salePrice" inputMode="decimal" defaultValue={sale?.salePrice ?? ""} placeholder="112.00" required className={inputClass} />
        </Field>
        <Field label="Sale date">
          <input name="saleDate" type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} required className={inputClass} />
        </Field>
        <PendingButton pending={pending} pendingText="Saving…" className={buttonClass("primary")}>
          {sale ? "Save" : "Sell"}
        </PendingButton>
        <button type="button" className={buttonClass("outline")} onClick={onDone}>Cancel</button>
      </div>
      <p className="text-xs text-muted-foreground" data-testid="sale-held-qty">{heldLine(held, quantityText)}</p>
      {state && !state.ok ? (
        <p role="status" className="text-sm text-[var(--down-text)]" data-testid="sale-error">{state.message}</p>
      ) : null}
    </form>
  );
}
