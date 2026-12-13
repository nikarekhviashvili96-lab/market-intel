"use client";

// The link in the password-recovery email (REQ-005): stores the session it carries, then opens the change-password
// page. A used, expired or foreign link shows a plain message and a way back to login.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { readRecoveryHash, RECOVERY_LANDING } from "@/lib/auth-confirm";

export default function ConfirmRecoveryPage() {
  const router = useRouter();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const tokens = readRecoveryHash(window.location.hash);
    window.history.replaceState(null, "", window.location.pathname); // the tokens leave the address bar at once
    // the client is fetched only when the link carried tokens (SPEC-0016 M-1602); a failed fetch reads as a failed link
    const stored: Promise<{ error: unknown }> = tokens
      ? import("@/lib/supabase/browser").then(({ createClient }) => createClient().auth.setSession(tokens)).catch(() => ({ error: true }))
      : Promise.resolve({ error: true });
    stored.then(({ error }) => {
      if (error) setFailed(true);
      else router.replace(RECOVERY_LANDING);
    });
  }, [router]);

  return (
    <main className="mx-auto mt-6 flex w-full max-w-sm flex-col gap-4 rounded-panel border bg-card p-6 sm:mt-12">
      <h1 className="font-serif text-3xl font-semibold dark:text-lg dark:font-bold dark:text-accent">Set your password</h1>
      {failed ? (
        <>
          <p role="alert" className="text-sm text-warn">
            This link is used or has expired. Ask the site owner for a new one.
          </p>
          <Link href="/login" className="inline-flex min-h-11 items-center text-sm underline">
            Go to login
          </Link>
        </>
      ) : (
        <p role="status" className="text-sm">
          Checking the link…
        </p>
      )}
    </main>
  );
}
