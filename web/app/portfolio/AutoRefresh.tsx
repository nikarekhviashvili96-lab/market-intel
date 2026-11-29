"use client";

// While a ticker is still "loading prices…" (SPEC-0005 REQ-503), the page asks the server again every 20 s, for at
// most 15 minutes; it stops as soon as nothing is loading.
import { useRouter } from "next/navigation";
import { useEffect } from "react";

export default function AutoRefresh({ active, every = 20_000, forMs = 15 * 60_000 }: { active: boolean; every?: number; forMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const started = Date.now();
    const id = window.setInterval(() => {
      if (Date.now() - started > forMs) window.clearInterval(id);
      else router.refresh();
    }, every);
    return () => window.clearInterval(id);
  }, [active, every, forMs, router]);
  return null;
}
