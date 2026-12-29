"use client";

// Delete on Research (SPEC-0025 REQ-2509; PLAN-0016 T8 and its deviations of 2026-12-29), the owner's alone: at the end of a
// report, on the newest attempt when it failed, and inside the closed line of the earlier ones. Confirmed first, in the words of the portfolio's own
// confirmation; the server decides again.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ask } from "@/app/components/GenerateNewsletter";
import PendingButton from "@/app/components/PendingButton";
import { buttonClass } from "@/app/portfolio/ui";

/** No colour fade: half-way through a change of theme a button's text would be unreadable (as lib/nav.ts SEGMENT). */
const SMALL = "px-3 text-xs transition-none";

type Props = {
  /** The request's id; it goes with its report. */
  request: string;
  /** "Country — topic", so that a screen reader tells one Delete from another. */
  title: string;
  what: "report" | "attempt";
  /** Where to go once it is deleted; without it the page is read again. */
  leaveTo?: string;
  onDeleted?: () => void;
};

export default function DeleteResearch({ request, title, what, leaveTo, onDeleted }: Props) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function remove() {
    setBusy(true); // the button answers at once and cannot be sent twice
    setProblem(null);
    const { status, body } = await ask("/api/research/delete", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ request }) });
    if (status !== 200) {
      setBusy(false);
      return setProblem(body.error ?? "It could not be deleted.");
    }
    if (leaveTo) router.push(leaveTo);
    onDeleted?.();
    router.refresh();
  }
  const show = (next: boolean) => {
    setProblem(null);
    setAsking(next);
  };

  return (
    <div role="group" aria-label={title} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm" data-testid="research-delete">
      {asking ? (
        <>
          <p role="status" className="w-full">
            Delete this {what}? This cannot be undone.
          </p>
          <PendingButton type="button" pending={busy} pendingText="Deleting…" onClick={remove} className={buttonClass("danger", SMALL)}>
            {`Delete ${what}`}
          </PendingButton>
          <button type="button" className={buttonClass("outline", SMALL)} disabled={busy} onClick={() => show(false)}>
            Keep
          </button>
        </>
      ) : (
        <PendingButton type="button" pending={false} pendingText="" onClick={() => show(true)} className={buttonClass("ghost", `${SMALL} -ml-3`)}>
          Delete
        </PendingButton>
      )}
      {problem ? (
        <p role="alert" className="w-full text-down-text">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
