"use client";

// The Supabase browser client is fetched when the button is pressed, not with every page (SPEC-0016 M-1602: it was
// 68 KB gzip of every page's first load).
import { useRouter } from "next/navigation";
import { useState } from "react";
import PendingButton from "./PendingButton";

export default function SignOutButton() {
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  return (
    <PendingButton
      type="button"
      pending={leaving}
      pendingText="Signing out…"
      className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-3 text-sm text-muted-foreground hover:bg-hover hover:text-foreground"
      onClick={async () => {
        setLeaving(true); // stays on until the login page replaces this one
        const { createClient } = await import("@/lib/supabase/browser");
        await createClient().auth.signOut();
        router.replace("/login");
        router.refresh();
      }}
    >
      Sign out
    </PendingButton>
  );
}
