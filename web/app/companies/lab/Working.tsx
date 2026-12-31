"use client";

// How a figure of the lab is made (D-772, view d: "every figure opens its formula"): a press on it opens one window with the formula in
// words, the same with the engine's own figures, and what goes into it. One native <dialog>: Escape or a press beside it closes it, and the
// place goes back to the figure.
import { createContext, useContext, useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useOnPaper } from "./on-paper";

export type Made = {
  name: string;
  /** The figure as it is shown, with its unit. */
  value: string;
  /** The formula in words. */
  words: string;
  /** The same with the figures in it. */
  figures?: string;
  lines?: [name: string, value: string][];
  notes?: string[];
};
const Open = createContext<(made: Made) => void>(() => {});

export function WorkingFrame({ children }: { children: React.ReactNode }) {
  const [made, setMade] = useState<Made | null>(null);
  const box = useRef<HTMLDialogElement | null>(null);
  const title = useId();
  useEffect(() => {
    if (made && !box.current?.open) box.current?.showModal();
  }, [made]);
  return (
    <Open value={setMade}>
      {children}
      <dialog
        ref={box}
        aria-labelledby={title}
        onClose={() => setMade(null)}
        onClick={(e) => e.target === e.currentTarget && box.current?.close()}
        className="m-auto max-h-[80dvh] w-[min(520px,calc(100vw-32px))] overflow-y-auto overscroll-contain rounded-panel border bg-card p-0 text-foreground backdrop:bg-[color-mix(in_srgb,var(--ink)_40%,transparent)] max-sm:mb-4"
        data-testid="lab-working"
      >
        {made ? (
          <div className="type-body flex flex-col gap-3 p-[var(--card-pad)]">
            <div className="flex items-start justify-between gap-3">
              <h2 id={title} className="type-card-title pt-1.5">
                {made.name}
              </h2>
              <button type="button" onClick={() => box.current?.close()} className="inline-flex min-h-11 shrink-0 items-center rounded-ctl border border-ctl-border bg-ctl px-3 text-[13px] font-semibold hover:bg-ctl-hover sm:min-h-[var(--ctl-h-sm)]">
                Close
              </button>
            </div>
            <p className="type-figure">{made.value}</p>
            <p>{made.words}</p>
            {made.figures ? (
              <p className="rounded-ctl bg-soft px-4 py-3 font-medium break-words" data-testid="lab-working-figures">
                {made.figures}
              </p>
            ) : null}
            {made.lines?.length ? (
              <dl className="flex flex-col divide-y divide-[var(--rule)] border-t">
                {made.lines.map(([name, value]) => (
                  <div key={name} className="flex justify-between gap-4 py-2">
                    <dt className="text-ink-2">{name}</dt>
                    <dd className="text-right font-medium">{value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
            {made.notes?.map((note) => (
              <p key={note} className="type-meta break-words text-ink-2">
                {note}
              </p>
            ))}
          </div>
        ) : null}
      </dialog>
    </Open>
  );
}

/** A figure that a press opens. `shown`: what stands in its place where the unit is told beside it. */
export function Figure({ made, shown, className }: { made: Made; shown?: string; className?: string }) {
  const open = useContext(Open);
  if (useOnPaper()) return <span className={cn("whitespace-nowrap", className, "my-0")}>{shown ?? made.value}</span>;
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-label={`${made.name}: ${made.value}`}
      onClick={() => open(made)}
      data-made=""
      className={cn("inline-flex min-h-11 min-w-11 items-center justify-end whitespace-nowrap underline decoration-ctl-border decoration-dotted underline-offset-4 hover:decoration-solid sm:min-h-8", className)}
    >
      {shown ?? made.value}
    </button>
  );
}
