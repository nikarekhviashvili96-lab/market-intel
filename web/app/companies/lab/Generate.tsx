"use client";

// "Generate valuation" (D-772 point 2): the methods and the depth. A method that does not fit is grey with the reason. Only the button at the
// end starts a calculation.
import { useState } from "react";
import { CARD } from "@/app/components/CardBlock";
import { buttonClass } from "@/app/portfolio/ui";
import { LAB, METHOD_WORDS, METHODS, type Method } from "@/lib/companies/lab-words";
import { cn } from "@/lib/utils";

const FIRST: readonly Method[] = ["dcf", "economic_profit", "implied"];

type Props = { name: string; bank: boolean; confirmed: boolean; /** What was chosen last. */ before: Method[] | null; onCancel: (() => void) | null; onGenerate: (methods: Method[]) => void };

export default function Generate({ name, bank, confirmed, before, onCancel, onGenerate }: Props) {
  const grey = (one: Method): string | null => (bank ? LAB.bank : one === "peers" && !confirmed ? LAB.noPeers : null);
  const fits = METHODS.filter((one) => grey(one) === null);
  const [on, setOn] = useState<Method[]>(() => (before ?? [...FIRST, "peers" as const]).filter((one) => fits.includes(one)));
  const all = fits.length > 0 && fits.every((one) => on.includes(one));
  return (
    <form
      className={cn(CARD, "flex flex-col gap-4")}
      aria-label={`${LAB.generate}: ${name}`}
      onSubmit={(event) => {
        event.preventDefault();
        if (on.length) onGenerate(METHODS.filter((one) => on.includes(one)));
      }}
      data-testid="lab-generate"
    >
      <h2 className="type-card-title">
        {LAB.generate}: {name}
      </h2>
      <div className="grid gap-x-8 gap-y-5 lg:grid-cols-2">
        <fieldset className="min-w-0">
          <legend className="type-body font-semibold">
            Methods <span className="type-meta font-normal text-ink-2">one, several or all</span>
          </legend>
          {METHODS.map((one) => (
            <Choice key={one} {...METHOD_WORDS[one]} about={grey(one) ?? METHOD_WORDS[one].about} grey={grey(one) !== null} checked={on.includes(one)} onCheck={(yes) => setOn(yes ? [...on, one] : on.filter((other) => other !== one))} />
          ))}
          {fits.length > 1 ? (
            <button type="button" onClick={() => setOn(all ? [] : [...fits])} className="type-body inline-flex min-h-11 min-w-11 items-center font-semibold text-primary underline underline-offset-2">
              {all ? "None" : "All"}
            </button>
          ) : null}
        </fieldset>
        <fieldset className="flex min-w-0 flex-col">
          <legend className="type-body font-semibold">{LAB.depth}</legend>
          <Choice {...LAB.calculation} radio checked onCheck={() => {}} />
          <Choice {...LAB.deep} radio grey checked={false} onCheck={() => {}} />
          <div className="mt-auto flex flex-wrap items-center justify-end gap-3 pt-4">
            {on.length || bank ? null : <p className="type-body text-down-text">{LAB.noMethod}</p>}
            {onCancel ? (
              <button type="button" onClick={onCancel} className={buttonClass("outline")}>
                Cancel
              </button>
            ) : null}
            <button type="submit" disabled={!on.length} className={buttonClass("primary")} data-testid="lab-start">
              Generate
            </button>
          </div>
        </fieldset>
      </div>
    </form>
  );
}

function Choice({ name, about, grey = false, radio = false, checked, onCheck }: { name: string; about: string; grey?: boolean; radio?: boolean; checked: boolean; onCheck: (yes: boolean) => void }) {
  return (
    <label className={cn("flex min-h-11 gap-3 border-t py-2.5", grey ? "text-ink-3" : "cursor-pointer")}>
      <input type={radio ? "radio" : "checkbox"} name={radio ? "depth" : undefined} checked={checked} disabled={grey} onChange={(event) => onCheck(event.target.checked)} className="mt-0.5 size-[18px] shrink-0 accent-[var(--accent)]" />
      <span className="type-body">
        <span className="font-semibold">{name}</span>
        <span className={cn("type-meta block", !grey && "text-ink-2")}>{about}</span>
      </span>
    </label>
  );
}
