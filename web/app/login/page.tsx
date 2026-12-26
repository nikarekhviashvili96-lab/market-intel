"use client";

// Login (REQ-005): email and password only; accounts are made by the owner, there is no sign-up link.
import { useRouter } from "next/navigation";
import { useState } from "react";
import PendingButton from "@/app/components/PendingButton";
import { loginErrorMessage } from "@/lib/auth-text";

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    // fetched on submit, not with the page (SPEC-0016 M-1602): the form shows and answers before the client arrives
    let failure: Parameters<typeof loginErrorMessage>[0] | null;
    try {
      const { createClient } = await import("@/lib/supabase/browser");
      ({ error: failure } = await createClient().auth.signInWithPassword({
        email: String(form.get("email") ?? ""),
        password: String(form.get("password") ?? ""),
      }));
    } catch {
      failure = {}; // the client could not be fetched (no network): the same sentence as any other failure
    }
    setBusy(false);
    if (failure) {
      setError(loginErrorMessage(failure));
      return;
    }
    router.replace("/"); // the home page, Today (SPEC-0016 REQ-1631)
    router.refresh();
  }

  return (
    <main className="mx-auto mt-6 flex w-full max-w-sm flex-col gap-4 rounded-panel border bg-card p-[var(--card-pad)] shadow-none sm:mt-12 sm:p-[var(--card-pad-wide)]">
      <h1 className="type-page-title">Log in</h1>
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1.5 text-xs font-semibold">
          Email
          <input name="email" type="email" autoComplete="email" required className="h-[var(--ctl-h)] rounded-ctl border border-ctl-border bg-ctl px-3 text-sm font-normal focus-visible:border-accent focus-visible:shadow-[0_0_0_3px_var(--halo)] focus-visible:outline-none" />
        </label>
        <label className="flex flex-col gap-1.5 text-xs font-semibold">
          Password
          <input name="password" type="password" autoComplete="current-password" required className="h-[var(--ctl-h)] rounded-ctl border border-ctl-border bg-ctl px-3 text-sm font-normal focus-visible:border-accent focus-visible:shadow-[0_0_0_3px_var(--halo)] focus-visible:outline-none" />
        </label>
        {error && (
          <p role="alert" className="text-sm text-warn">
            {error}
          </p>
        )}
        <PendingButton pending={busy} pendingText="Logging in…" className="inline-flex h-[var(--ctl-h)] min-h-11 items-center justify-center gap-1.5 rounded-ctl bg-accent px-4 text-[13px] font-semibold sm:min-h-0 text-accent-on hover:bg-accent-hover active:bg-accent-press disabled:cursor-not-allowed disabled:opacity-60">
          Log in
        </PendingButton>
      </form>
      <p className="type-meta text-ink-2">Accounts are created by the site owner.</p>
    </main>
  );
}
