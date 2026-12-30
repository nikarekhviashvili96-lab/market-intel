"use client";

// On the page of a company that was read for a comparison only (the owner's order of 2026-12-30): one press puts it on his list. It sets a
// mark and reads nothing again.
import { useState, useTransition } from "react";
import { CARD } from "@/app/components/CardBlock";
import PendingButton from "@/app/components/PendingButton";
import { buttonClass } from "@/app/portfolio/ui";
import { cn } from "@/lib/utils";
import { addToList } from "./actions";

export default function AddToList({ company }: { company: string }) {
  const [why, setWhy] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const press = () =>
    startSaving(async () => {
      const saved = await addToList(company).catch(() => ({ ok: false as const, message: "Not saved: the site did not answer. Try again in a minute." }));
      setWhy(saved.ok ? null : saved.message);
    });
  return (
    <div className={cn(CARD, "flex flex-wrap items-center gap-x-4 gap-y-2")} data-testid="comparison-only">
      <p className="type-body min-w-0 flex-1 basis-60">Read for a comparison only: it is not on your list.</p>
      <PendingButton type="button" onClick={press} pending={saving} pendingText="Adding…" className={buttonClass("primary", "transition-none")}>
        Add to my list
      </PendingButton>
      {why ? (
        <p role="alert" className="type-meta basis-full text-down-text">
          {why}
        </p>
      ) : null}
    </div>
  );
}
