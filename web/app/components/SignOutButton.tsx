"use client";

// The Supabase browser client is fetched when the button is pressed, not with every page (SPEC-0016 M-1602: it was
// 68 KB gzip of every page's first load).
import { useRouter } from "next/navigation";

export default function SignOutButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      className="inline-flex min-h-11 items-center rounded-md px-3 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
      onClick={async () => {
        const { createClient } = await import("@/lib/supabase/browser");
        await createClient().auth.signOut();
        router.replace("/login");
        router.refresh();
      }}
    >
      Sign out
    </button>
  );
}
