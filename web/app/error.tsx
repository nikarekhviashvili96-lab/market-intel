"use client";

// Any failure while loading a page shows this English message instead of a framework default (REQ-009).
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="flex flex-col gap-4">
      <p>Something went wrong while loading the data.</p>
      <button type="button" onClick={reset} className="min-h-11 w-fit rounded-md border border-input bg-card px-3 text-sm font-medium hover:bg-accent">
        Try again
      </button>
    </main>
  );
}
