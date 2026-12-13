"use client";

// "Add to Watchlist" on the company page (SPEC-0011 REQ-1111): the Watchlist's own add action (app/portfolio/actions.ts)
// into the General list; the page is read again afterwards, so the button becomes the "In Watchlist" badge.
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import PendingButton from "@/app/components/PendingButton";
import { addToWatchlist } from "@/app/portfolio/actions";
import { buttonClass } from "@/app/portfolio/ui";

export default function WatchButton({ symbol }: { symbol: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  return (
    <span className="flex flex-col items-start gap-1">
      <PendingButton
        type="button"
        className={buttonClass("outline")}
        pending={pending}
        pendingText="Adding…"
        onClick={() =>
          start(async () => {
            const r = await addToWatchlist("", symbol);
            setMessage(r.ok ? null : r.message);
            if (r.ok) router.refresh();
          })
        }
      >
        + Add to Watchlist
      </PendingButton>
      {message ? (
        <span role="status" className="text-xs text-[var(--down-text)]">
          {message}
        </span>
      ) : null}
    </span>
  );
}
