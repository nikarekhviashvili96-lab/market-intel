"use client";

// "Confirm" and "Correct" beside one value of "What this company is" (SPEC-0028 REQ-2806). Saved by a server action that asks who is there; the page is
// read again by itself. The field opens in its own place, so nothing covers the sentence that says where the value comes from.
import { useId, useState, useTransition } from "react";
import PendingButton from "@/app/components/PendingButton";
import { buttonClass, inputClass } from "@/app/portfolio/ui";
import { cn } from "@/lib/utils";
import { sayTrait } from "./actions";

/** `choices` null: free words. `confirm`: the value stands and waits for his word. */
type Props = { company: string; trait: string; name: string; value: string | null; shown: string; confirm: boolean; choices: [string, string][] | null };

export default function SayTrait({ company, trait, name, value, shown, confirm, choices }: Props) {
  const [open, setOpen] = useState(false);
  const [other, setOther] = useState(value ?? "");
  const [refused, setRefused] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const field = useId();

  const say = (word: string) => {
    if (!word.trim()) return setRefused("Choose one first.");
    setRefused(null);
    start(async () => {
      const answer = await sayTrait(company, trait, word).catch(() => ({ ok: false as const, message: "Not saved: the site did not answer. Try again in a minute." }));
      if (answer.ok) setOpen(false);
      else setRefused(answer.message);
    });
  };
  // 16 px letters on the phone: under that it zooms into the field
  const input = { id: field, value: other, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setOther(e.target.value), className: cn(inputClass, "min-h-11 w-full text-[16px] sm:min-h-0 sm:text-sm") };
  return (
    <div className="flex shrink-0 flex-col gap-2 sm:w-64 sm:items-end print:hidden">
      {open ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            say(other);
          }}
          className="flex w-full flex-col gap-2"
        >
          <label htmlFor={field} className="sr-only">
            {name}
          </label>
          {choices ? (
            <select {...input}>
              {value === null ? <option value="">Choose</option> : null}
              {choices.map(([id, title]) => (
                <option key={id} value={id}>
                  {title}
                </option>
              ))}
            </select>
          ) : (
            <input {...input} type="text" maxLength={100} autoComplete="off" />
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} className={buttonClass("ghost")}>
              Cancel
            </button>
            <PendingButton pending={saving} pendingText="Saving…" className={buttonClass()}>
              Save
            </PendingButton>
          </div>
        </form>
      ) : (
        <div className="flex gap-2">
          {confirm && value !== null ? (
            <PendingButton type="button" pending={saving} pendingText="Saving…" onClick={() => say(value)} aria-label={`Confirm ${name}: ${shown}`} className={buttonClass()}>
              Confirm
            </PendingButton>
          ) : null}
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              setOther(value ?? "");
              setRefused(null);
              setOpen(true);
            }}
            aria-label={`${value === null ? "Set" : "Correct"} ${name}`}
            className={buttonClass("outline")}
          >
            {value === null ? "Set" : "Correct"}
          </button>
        </div>
      )}
      {refused ? (
        <p role="alert" className="text-sm text-down-text">
          {refused}
        </p>
      ) : null}
    </div>
  );
}
