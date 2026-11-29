"use client";

// The Watchlist's ticker box (SPEC-0005 REQ-502, REQ-504): the server checks the ticker with Yahoo before saving it.
import { useActionState } from "react";
import { addToWatchlist, type ActionState } from "./actions";
import { ActionMessage, buttonClass, inputClass } from "./ui";

export default function AddTickerForm() {
  const [state, action, pending] = useActionState<ActionState, FormData>(addToWatchlist, null);
  return (
    <form action={action} className="flex flex-col gap-2">
      <div className="flex gap-2">
        <label htmlFor="watch-ticker" className="sr-only">
          Ticker
        </label>
        <input
          id="watch-ticker"
          name="ticker"
          placeholder="Add a ticker, e.g. MSFT"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={20}
          required
          aria-invalid={state?.ok === false || undefined}
          className={`${inputClass} uppercase placeholder:normal-case sm:max-w-xs`}
        />
        <button type="submit" disabled={pending} className={buttonClass("primary")}>
          {pending ? "Checking…" : "Add"}
        </button>
      </div>
      <ActionMessage state={state} />
    </form>
  );
}
