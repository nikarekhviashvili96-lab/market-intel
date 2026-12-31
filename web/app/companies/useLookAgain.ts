"use client";

// While a company asked for is on its way, the page is read again by itself, from the database alone, and stops at the moment the server
// named. `left`: the milliseconds until then; null: nothing is on its way.
import { useRouter } from "next/navigation";
import { useEffect } from "react";

const LOOK_AGAIN_MS = 15_000;

export function useLookAgain(left: number | null) {
  const router = useRouter();
  useEffect(() => {
    if (left === null) return;
    const end = Date.now() + left;
    const look = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = setInterval(() => {
      look();
      if (Date.now() > end) clearInterval(timer); // the look after the last moment brings the sentence that says so
    }, LOOK_AGAIN_MS);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [left, router]);
}
