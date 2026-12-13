"use client";

// Add a lot to the selected portfolio (SPEC-0005 REQ-505): ticker, quantity, buy price in the ticker's own currency
// (SPEC-0010 REQ-1015: pounds for BGEO.L, not pence), buy date. A new ticker is
// checked with Yahoo on the server first; the same ticker may be added again as another lot.
import { useActionState, useRef } from "react";
import PendingButton from "@/app/components/PendingButton";
import { addLot, type ActionState } from "../actions";
import { ActionMessage, Field, buttonClass, inputClass } from "../ui";

export default function AddLotForm({ portfolioId, today }: { portfolioId: string; today: string }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState<ActionState, FormData>(async (prev, form) => {
    const r = await addLot(prev, form);
    if (r?.ok) formRef.current?.reset();
    return r;
  }, null);
  return (
    <form ref={formRef} action={action} className="flex flex-col gap-2" aria-label="Add a lot">
      <input type="hidden" name="portfolioId" value={portfolioId} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(4,minmax(0,1fr))_auto] sm:items-end">
        <Field label="Ticker">
          <input name="ticker" placeholder="MSFT" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={20} required className={`${inputClass} uppercase placeholder:normal-case`} />
        </Field>
        <Field label="Quantity">
          <input name="quantity" inputMode="decimal" placeholder="10" required className={inputClass} />
        </Field>
        <Field label="Buy price (its currency)">
          <input name="buyPrice" inputMode="decimal" placeholder="412.50" required className={inputClass} />
        </Field>
        <Field label="Buy date">
          <input name="buyDate" type="date" max={today} defaultValue={today} required className={inputClass} />
        </Field>
        <PendingButton pending={pending} pendingText="Checking…" className={buttonClass("primary", "col-span-2 sm:col-span-1")}>
          Add lot
        </PendingButton>
      </div>
      <ActionMessage state={state} />
    </form>
  );
}
