"use client";

// Any failure while loading a page shows this English message instead of a framework default (REQ-009).
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="flex flex-col gap-4">
      <p>Something went wrong while loading the data.</p>
      <button type="button" onClick={reset} className="inline-flex h-[var(--ctl-h)] min-h-11 w-fit items-center justify-center rounded-ctl border border-ctl-border bg-ctl px-4 text-[13px] font-semibold shadow-[var(--btn-shadow)] hover:border-[var(--ctl-border-hover)] hover:bg-ctl-hover active:bg-ctl-press sm:min-h-0">
        Try again
      </button>
    </main>
  );
}
