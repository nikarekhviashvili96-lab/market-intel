"use client";

// The title of Regulatory → Research with a small "i" beside it (the owner's order of 2026-12-30, A3): a press opens "How it
// works" under the title, another closes it. Closed when the page opens, and nothing is kept. The text comes from the page
// as children (HowText.tsx), so it is in no script a viewer's browser may load.
import { useEffect, useId, useState } from "react";
import { ask } from "@/app/components/GenerateNewsletter";
import { PageTitle } from "@/app/components/PageTitle";
import type { ResearchState } from "@/lib/research-live";

export default function HowItWorks({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="flex flex-col gap-3">
      <PageTitle
        title={title}
        after={
          // 44 px to touch, and hardly higher than the title's own line
          <button
            type="button"
            aria-label="How it works"
            aria-expanded={open}
            aria-controls={open ? id : undefined}
            onClick={() => setOpen(!open)}
            className="-my-2 -ml-1.5 inline-flex size-11 shrink-0 items-center justify-center rounded-ctl text-muted-foreground hover:text-primary aria-expanded:text-primary"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              <circle cx="10" cy="10" r="8.25" />
              <path d="M10 9.25v4.5M10 6.25v.01" strokeWidth="1.8" />
            </svg>
          </button>
        }
      />
      {open ? (
        <section id={id} aria-label="How it works" className="rounded-panel border bg-card p-[var(--card-pad)] sm:p-[var(--card-pad-wide)]" data-testid="research-how">
          {children}
        </section>
      ) : null}
    </div>
  );
}

/** The usual minutes as the form and the card say them: worked out from the last runs, so asked when the text opens. */
export function Usual({ first }: { first: number }) {
  const [minutes, setMinutes] = useState(first);
  useEffect(() => {
    let live = true;
    void ask<ResearchState>("/api/research/state").then(({ body }) => {
      if (live && body.error === undefined) setMinutes(body.usual);
    });
    return () => {
      live = false;
    };
  }, []);
  return <>{minutes}</>;
}
