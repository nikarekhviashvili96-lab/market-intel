"use client";

// The button of an action that waits for the server (SPEC-0016 REQ-1623). The moment it is pressed it is disabled —
// so it cannot be sent twice — and shows the Signal mark running ("is-thinking") with a text status. Inside a
// <form action={…}> it reads the form's own pending state; elsewhere (useActionState, useTransition, a fetch) the
// caller passes `pending`. Until the page's script is ready it cannot be pressed (lib/script-ready.ts).
import { useFormStatus } from "react-dom";
import { useBusy } from "@/lib/busy";
import { useScriptReady } from "@/lib/script-ready";
import { SignalMark } from "./SignalMark";

type Props = Omit<React.ComponentProps<"button">, "children"> & {
  children: React.ReactNode;
  /** The status shown while waiting: "Adding…", "Saving…". */
  pendingText: string;
  /** The caller's own pending flag; without it the enclosing form's. */
  pending?: boolean;
  /** An icon-sized button: the status text is for screen readers only. */
  compact?: boolean;
};

export default function PendingButton({ children, pendingText, pending, compact = false, disabled, type = "submit", ...rest }: Props) {
  const form = useFormStatus();
  const busy = pending ?? form.pending;
  const ready = useScriptReady();
  useBusy(busy); // the header's mark runs too, and stops when this wait ends — saved or refused
  return (
    <button {...rest} type={type} disabled={disabled || busy || !ready} aria-busy={busy || undefined} data-pending={busy || undefined}>
      {busy ? (
        <>
          <SignalMark size={16} thinking label={pendingText} className="shrink-0" />
          <span role="status" className={compact ? "sr-only" : undefined}>
            {pendingText}
          </span>
        </>
      ) : (
        children
      )}
    </button>
  );
}
