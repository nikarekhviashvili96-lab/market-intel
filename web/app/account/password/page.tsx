"use client";

// Change your own password (REQ-005): at least 12 characters, checked here and again by Supabase Auth.
import Link from "next/link";
import { useState } from "react";
import PendingButton from "@/app/components/PendingButton";
import { checkNewPassword, MIN_PASSWORD_LENGTH, passwordErrorMessage } from "@/lib/auth-text";

export default function ChangePasswordPage() {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const password = String(form.get("password") ?? "");
    const problem = checkNewPassword(password, String(form.get("confirm") ?? ""));
    if (problem) {
      setMessage({ ok: false, text: problem });
      return;
    }
    setBusy(true);
    let error: Parameters<typeof passwordErrorMessage>[0] | null;
    try {
      // fetched on submit, not with the page (SPEC-0016 M-1602)
      const { createClient } = await import("@/lib/supabase/browser");
      ({ error } = await createClient().auth.updateUser({ password }));
    } catch {
      error = {}; // the client could not be fetched (no network): the same sentence as any other failure
    }
    setBusy(false);
    if (error) {
      setMessage({ ok: false, text: passwordErrorMessage(error) });
      return;
    }
    formElement.reset();
    setMessage({ ok: true, text: "Your password has been changed." });
  }

  return (
    <main className="mx-auto mt-6 flex w-full max-w-sm flex-col gap-4 rounded-panel border bg-card p-[var(--card-pad)] shadow-none sm:mt-12 sm:p-[var(--card-pad-wide)]">
      <h1 className="type-page-title">Change password</h1>
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1.5 text-xs font-semibold">
          New password (at least {MIN_PASSWORD_LENGTH} characters)
          <input name="password" type="password" autoComplete="new-password" required className="h-[var(--ctl-h)] rounded-ctl border border-ctl-border bg-ctl px-3 text-sm font-normal focus-visible:border-accent focus-visible:shadow-[0_0_0_3px_var(--halo)] focus-visible:outline-none" />
        </label>
        <label className="flex flex-col gap-1.5 text-xs font-semibold">
          Repeat the new password
          <input name="confirm" type="password" autoComplete="new-password" required className="h-[var(--ctl-h)] rounded-ctl border border-ctl-border bg-ctl px-3 text-sm font-normal focus-visible:border-accent focus-visible:shadow-[0_0_0_3px_var(--halo)] focus-visible:outline-none" />
        </label>
        {message && (
          <p role={message.ok ? "status" : "alert"} className={message.ok ? "text-sm" : "text-sm text-warn"}>
            {message.text}
          </p>
        )}
        <PendingButton pending={busy} pendingText="Saving…" className="inline-flex h-[var(--ctl-h)] min-h-11 items-center justify-center gap-1.5 rounded-ctl bg-accent px-4 text-[13px] font-semibold sm:min-h-0 text-accent-on hover:bg-accent-hover active:bg-accent-press disabled:cursor-not-allowed disabled:opacity-60">
          Change password
        </PendingButton>
      </form>
      <Link href="/" className="inline-flex min-h-11 items-center text-sm underline">
        Back to Today
      </Link>
    </main>
  );
}
