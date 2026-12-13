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
    router.replace("/markets");
    router.refresh();
  }

  return (
    <main className="mx-auto mt-6 flex w-full max-w-sm flex-col gap-4 rounded-xl border bg-card p-6 shadow-xs sm:mt-12">
      <h1 className="font-serif text-2xl font-semibold">Log in</h1>
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm">
          Email
          <input name="email" type="email" autoComplete="email" required className="min-h-11 rounded-md border border-input bg-card px-3" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Password
          <input name="password" type="password" autoComplete="current-password" required className="min-h-11 rounded-md border border-input bg-card px-3" />
        </label>
        {error && (
          <p role="alert" className="text-sm text-warn">
            {error}
          </p>
        )}
        <PendingButton pending={busy} pendingText="Logging in…" className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md bg-primary px-3 font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60">
          Log in
        </PendingButton>
      </form>
      <p className="text-sm text-muted-foreground">Accounts are created by the site owner.</p>
    </main>
  );
}
