"use client";

// D-064 item 1: the methodology drawer — every formula the tab uses, in one place, opened from the KPI strip. A native
// <dialog>: focus moves into it, Escape closes it, and focus returns to the button.
import { useRef } from "react";

export default function Methodology({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => ref.current?.showModal()}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl border border-ctl-border bg-ctl px-3 text-sm font-semibold shadow-[var(--btn-shadow)] hover:border-[var(--ctl-border-hover)] hover:bg-ctl-hover sm:min-h-[var(--ctl-h-sm)] dark:uppercase dark:tracking-[0.04em]"
        aria-haspopup="dialog"
      >
        Methodology
      </button>
      <dialog
        ref={ref}
        aria-labelledby="methodology-title"
        onClick={(e) => e.target === e.currentTarget && ref.current?.close()}
        className="m-0 ml-auto h-dvh max-h-dvh w-full max-w-xl overflow-y-auto border-l bg-card p-0 text-foreground backdrop:bg-[color-mix(in_srgb,var(--ink)_40%,transparent)]"
        data-testid="methodology"
      >
        <div className="flex flex-col gap-4 p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 id="methodology-title" className="font-serif text-2xl font-semibold">
              Methodology
            </h2>
            <button type="button" onClick={() => ref.current?.close()} className="inline-flex min-h-11 items-center rounded-ctl border border-ctl-border bg-ctl px-3 text-sm font-semibold hover:bg-ctl-hover">
              Close
            </button>
          </div>
          <div className="flex flex-col gap-4 text-sm leading-relaxed [&_dt]:font-semibold [&_h3]:text-xs [&_h3]:font-semibold [&_h3]:tracking-wider [&_h3]:text-muted-foreground [&_h3]:uppercase">
            {children}
          </div>
        </div>
      </dialog>
    </>
  );
}
