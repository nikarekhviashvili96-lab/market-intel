"use client";

// Login (REQ-005): email and password only; accounts are made by the owner, there is no sign-up link.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { loginErrorMessage } from "@/lib/auth-text";
import { createClient } from "@/lib/supabase/browser";

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    const { error: failure } = await createClient().auth.signInWithPassword({
      email: String(form.get("email") ?? ""),
      password: String(form.get("password") ?? ""),
    });
    setBusy(false);
    if (failure) {
      setError(loginErrorMessage(failure));
      return;
    }
    router.replace("/");
    router.refresh();
  }

  return (
    <main className="flex flex-col gap-4">
      <h1 className="text-lg font-semibold">Log in</h1>
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm">
          Email
          <input name="email" type="email" autoComplete="email" required className="min-h-11 rounded-md border border-line bg-background px-3" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Password
          <input name="password" type="password" autoComplete="current-password" required className="min-h-11 rounded-md border border-line bg-background px-3" />
        </label>
        {error && (
          <p role="alert" className="text-sm text-warn">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className="min-h-11 rounded-md bg-accent px-3 font-medium text-on-accent">
          {busy ? "Logging in…" : "Log in"}
        </button>
      </form>
      <p className="text-sm text-muted">Accounts are created by the site owner.</p>
    </main>
  );
}
