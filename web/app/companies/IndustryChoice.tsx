"use client";

// "Change" beside a company's industry (SPEC-0026 REQ-2611): the five playbooks and "No playbook" in a window of their own, and a
// second playbook for a company of two very different businesses. Saved by a server action that asks who is there; the page is
// read again by itself. A native <dialog>, as the window of a measure (Explain.tsx).
import { useEffect, useId, useRef, useState, useTransition } from "react";
import PendingButton from "@/app/components/PendingButton";
import { buttonClass } from "@/app/portfolio/ui";
import { chooseIndustry } from "./actions";

export type Option = { name: string; title: string; about: string };
type Props = { company: string; playbook: string | null; second: string | null; options: Option[]; none: string };

export default function IndustryChoice(props: Props) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDialogElement | null>(null);
  const title = useId();
  useEffect(() => {
    if (open && !box.current?.open) box.current?.showModal();
  }, [open]);
  const close = () => box.current?.close();
  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-label="Change the industry" onClick={() => setOpen(true)} className={buttonClass("outline")}>
        Change
      </button>
      <dialog
        ref={box}
        aria-labelledby={title}
        onClose={() => setOpen(false)}
        onClick={(e) => e.target === e.currentTarget && close()}
        className="m-auto max-h-[80dvh] w-[min(560px,calc(100vw-32px))] overflow-y-auto overscroll-contain rounded-panel border bg-card p-0 text-foreground backdrop:bg-[color-mix(in_srgb,var(--ink)_40%,transparent)] max-sm:mb-4"
        data-testid="industry-choice"
      >
        {/* drawn anew each time it opens: it starts from what is stored, not from what was tapped and never saved */}
        {open ? <Choice {...props} title={title} close={close} /> : null}
      </dialog>
    </>
  );
}

function Choice({ company, playbook, second, options, none, title, close }: Props & { title: string; close: () => void }) {
  const [first, setFirst] = useState(playbook);
  const [other, setOther] = useState(second);
  const [refused, setRefused] = useState<string | null>(null);
  const [saving, start] = useTransition();

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (first === null) return setRefused("Choose one first.");
    setRefused(null);
    start(async () => {
      const answer = await chooseIndustry(company, first, other).catch(() => ({ ok: false as const, message: "Not saved: the site did not answer. Try again in a minute." }));
      if (answer.ok) close();
      else setRefused(answer.message);
    });
  };
  const choose = (name: string) => {
    setFirst(name);
    if (name === none || name === other) setOther(null);
  };
  const radio = (group: string, name: string | null, text: string, about: string | null, chosen: string | null, take: () => void) => (
    <label key={name ?? ""} className="flex min-h-11 cursor-pointer items-start gap-3 py-2.5">
      <input type="radio" name={group} checked={chosen === name} onChange={take} className="mt-0.5 size-4 shrink-0 accent-[var(--accent)]" />
      <span className="flex flex-col">
        <span>{text}</span>
        {about ? <span className="type-meta text-ink-2">{about}</span> : null}
      </span>
    </label>
  );

  return (
    <form onSubmit={save} className="type-body flex flex-col gap-3 p-[var(--card-pad)] sm:p-[var(--card-pad-wide)]">
      <h2 id={title} className="type-card-title">
        Industry
      </h2>
      <fieldset className="flex flex-col divide-y divide-[var(--rule)]">
        <legend className="sr-only">Playbook</legend>
        {options.map((one) => radio("playbook", one.name, one.title, one.about, first, () => choose(one.name)))}
        {radio("playbook", none, "No playbook", null, first, () => choose(none))}
      </fieldset>
      {first !== null && first !== none ? (
        <details open={second !== null} className="group/second border-t">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-semibold [&::-webkit-details-marker]:hidden">
            <span aria-hidden="true" className="inline-block w-3 text-ink-2 group-open/second:rotate-90">
              ›
            </span>
            A second playbook
          </summary>
          <fieldset className="flex flex-col divide-y divide-[var(--rule)]">
            <legend className="sr-only">Second playbook</legend>
            {radio("second", null, "No second one", null, other, () => setOther(null))}
            {options.filter(({ name }) => name !== first).map((one) => radio("second", one.name, one.title, null, other, () => setOther(one.name)))}
          </fieldset>
        </details>
      ) : null}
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
