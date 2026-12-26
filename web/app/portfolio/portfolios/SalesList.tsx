"use client";

// The "Sales" list (SPEC-0015 REQ-1510, REQ-1517; PLAN-0003 T22): every recorded sale, newest first, with its money
// lines — cost paid, proceeds, price gain, "Dividends and adjustments (approx.)" and realised — edit and delete, and
// the note for a sale dated after the latest stored close ("sale pending": the holding is unchanged until that close
// arrives). Every number comes from lib/wm/fifo.ts; this component only lays them out.
import { useActionState, useState } from "react";
import { CARD } from "@/app/components/CardBlock";
import PendingButton from "@/app/components/PendingButton";
import { CARD_BLEED } from "@/app/components/SectionCard";
import { formatDate } from "@/lib/format";
import { localMoney } from "@/lib/fx";
import { quantity } from "@/lib/money-format";
import { BASIS_UNAVAILABLE } from "@/lib/wm/basis";
import { returnLabel, type SaleResult } from "@/lib/wm/fifo";
import { deleteSale, type ActionState } from "../actions";
import { buttonClass } from "../ui";
import { MoneyCells, MoneyHeads } from "./HoldingsTable";
import SellForm, { type SellContext } from "./SellForm";

const TH = "px-3 py-3 font-medium";
const TD = "px-3 py-3 text-right whitespace-nowrap tabular-nums";
const COLUMNS = 10;

export default function SalesList({ sales, context }: { sales: SaleResult[]; context: SellContext }) {
  const waiting = sales.filter((s) => s.status === "pending");
  return (
    <section aria-label="Sales" className={`${CARD} flex flex-col gap-3`}>
      <h2 className="type-card-title">Sales</h2>
      <div className={CARD_BLEED}>
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[1100px] text-sm" data-testid="sales-list">
            <thead className="border-b text-xs text-muted-foreground">
              <tr>
                <th scope="col" className={`${TH} pl-4 text-left`}>Sale date</th>
                <th scope="col" className={`${TH} text-left`}>Ticker</th>
                <th scope="col" className={`${TH} text-right`}>Quantity</th>
                <th scope="col" className={`${TH} text-right`}>Sale price</th>
                <MoneyHeads value="Proceeds" total="Realised" />
                <th scope="col" className="px-2 py-3"><span className="sr-only">Edit or delete</span></th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {sales.map((s) => <SaleLine key={s.sale.id} result={s} context={context} />)}
            </tbody>
          </table>
        </div>
      </div>
      {waiting.length ? (
        <p className="text-xs text-muted-foreground" data-testid="sale-pending">
          Sale pending: {waiting.map((s) => `${s.sale.symbol} (${formatDate(s.sale.saleDate)})`).join(", ")} — dated after the
          latest stored close. The holding and the figures are unchanged until that day&apos;s close arrives.
        </p>
      ) : null}
    </section>
  );
}

function SaleLine({ result, context }: { result: SaleResult; context: SellContext }) {
  const { sale } = result;
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleted, remove, removing] = useActionState<ActionState, FormData>(deleteSale, null);
  const currency = context.currencies[sale.symbol] ?? "USD";
  if (editing) {
    return (
      <tr className="bg-muted/30">
        <td colSpan={COLUMNS} className="px-4 py-3">
          <SellForm context={context} symbols={[sale.symbol]} symbol={sale.symbol} quantity={sale.quantity} sale={sale} onDone={() => setEditing(false)} />
        </td>
      </tr>
    );
  }
  const note =
    result.status === "pending" ? "sale pending"
    : result.status === "unavailable" ? `${BASIS_UNAVAILABLE}${result.date ? ` (${formatDate(result.date)})` : ""}`
    : result.status === "no rate" ? "no exchange rate on its date"
    : result.status === "unmatched" || !result.lines ? "not applied: its holding has an entry without a number"
    : null;
  return (
    <tr data-testid="sale-row">
      <td className="px-3 py-3 pl-4 text-left whitespace-nowrap">{formatDate(sale.saleDate)}</td>
      <th scope="row" className="px-3 py-3 text-left font-semibold">{sale.symbol}</th>
      <td className={TD}>{quantity(sale.quantity)}</td>
      <td className={TD}>{localMoney(sale.salePrice, currency)}</td>
      <MoneyCells
        lines={result.lines}
        cell={TD}
        under={
          <span className="mt-0.5 block max-w-44 text-xs whitespace-normal text-muted-foreground">
            {note ?? returnLabel(result.lines?.totalReturn ?? null)}
            {deleted && !deleted.ok ? <span className="block text-[var(--down-text)]" role="status">{deleted.message}</span> : null}
          </span>
        }
      />
      <td className="px-2 py-3 text-right">
        {confirming ? (
          <form action={remove} className="inline-flex gap-1">
            <input type="hidden" name="id" value={sale.id} />
            <PendingButton pending={removing} pendingText="Deleting…" className={buttonClass("danger", "px-3 text-xs")}>Delete sale</PendingButton>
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
