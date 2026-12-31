"use client";

// The owner's own peers (SPEC-0026 REQ-2613): up to six places, each a list of the companies on the site, in a window of its own as the
// choice of the industry is (IndustryChoice.tsx). It opens with the set that stands, so "Save" alone confirms a proposal.
import { useEffect, useId, useRef, useState, useTransition } from "react";
import PendingButton from "@/app/components/PendingButton";
import { buttonClass, inputClass } from "@/app/portfolio/ui";
import type { Peers } from "@/lib/companies/peers";
import { cn } from "@/lib/utils";
import { choosePeers } from "./actions";

type Props = { company: string; now: string[]; chosen: boolean; /** The places of a set. */ most: number; options: Peers["options"] };

export default function PeersChoice(props: Props) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDialogElement | null>(null);
  const title = useId();
  useEffect(() => {
    if (open && !box.current?.open) box.current?.showModal();
  }, [open]);
  const close = () => box.current?.close();
  const text = !props.now.length ? "Choose" : props.chosen ? "Change" : "Confirm or change";
  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-label={`${text} the peers`} onClick={() => setOpen(true)} className={buttonClass("outline", "print:hidden")}>
        {text}
      </button>
      <dialog
        ref={box}
        aria-labelledby={title}
        onClose={() => setOpen(false)}
        onClick={(e) => e.target === e.currentTarget && close()}
        className="m-auto max-h-[80dvh] w-[min(560px,calc(100vw-32px))] overflow-y-auto overscroll-contain rounded-panel border bg-card p-0 text-foreground backdrop:bg-[color-mix(in_srgb,var(--ink)_40%,transparent)] max-sm:mb-4"
        data-testid="peers-choice"
      >
        {/* drawn anew each time it opens: it starts from what is stored */}
        {open ? <Choice {...props} title={title} close={close} /> : null}
      </dialog>
    </>
  );
}

function Choice({ company, now, most, options, title, close }: Props & { title: string; close: () => void }) {
  const [places, setPlaces] = useState(() => Array.from({ length: Math.min(most, options.length) }, (_, i) => now[i] ?? ""));
  const [refused, setRefused] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const save = (event: React.FormEvent) => {
    event.preventDefault();
    const peers = places.filter(Boolean);
    if (!peers.length) return setRefused("Choose at least one company.");
    setRefused(null);
    start(async () => {
      const answer = await choosePeers(company, peers).catch(() => ({ ok: false as const, message: "Not saved: the site did not answer. Try again in a minute." }));
      if (answer.ok) close();
      else setRefused(answer.message);
    });
  };
  const list = (same: boolean, place: string) =>
    options.filter((one) => one.same === same).map((one) => (
      <option key={one.id} value={one.id} disabled={one.id !== place && places.includes(one.id)}>
        {one.text}
      </option>
    ));
  return (
    <form onSubmit={save} className="type-body flex flex-col gap-3 p-[var(--card-pad)] sm:p-[var(--card-pad-wide)]">
      <h2 id={title} className="type-card-title">
        Peers
      </h2>
      <p className="text-ink-2">Four to six companies of this site, in your order.</p>
      {places.map((place, i) => (
        <label key={i} className="flex items-center gap-3">
          <span className="w-4 shrink-0 tabular-nums text-ink-2" aria-hidden="true">
            {i + 1}
          </span>
          <select aria-label={`Peer ${i + 1}`} value={place} onChange={(e) => setPlaces(places.map((one, at) => (at === i ? e.target.value : one)))} className={cn(inputClass, "min-h-11 sm:min-h-0")}>
            <option value="">Empty</option>
            {options.some((one) => one.same) ? <optgroup label="The same industry">{list(true, place)}</optgroup> : null}
            {options.some((one) => !one.same) ? <optgroup label="Other companies">{list(false, place)}</optgroup> : null}
          </select>
        </label>
      ))}
      {refused ? (
        <p role="alert" className="text-down-text">
          {refused}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={close} className={buttonClass("ghost")}>
          Cancel
        </button>
        <PendingButton pending={saving} pendingText="Saving…" className={buttonClass()}>
          Save
        </PendingButton>
      </div>
    </form>
  );
}
