// "The site is working": one count for the whole page, read by the header's Signal mark (owner's decision, 2026-12-15;
// design/DESIGN.md section 5, "Thinking"). Whatever waits for the server — a move to another page, a form being saved,
// the automatic refresh — calls begin() and later the function it got back. The mark starts only after DELAY_MS, so a
// fast answer never makes it flicker, and stops the moment the count is back at zero. Used by client components only.
import { useEffect, useSyncExternalStore, useTransition } from "react";

export const DELAY_MS = 150;

let count = 0;
let shown = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function show(value: boolean) {
  if (shown === value) return;
  shown = value;
  for (const tell of listeners) tell();
}

/** Something started waiting. Returns its end, safe to call more than once. */
export function begin(): () => void {
  let open = true;
  if (++count === 1) timer = setTimeout(() => show(true), DELAY_MS);
  return () => {
    if (!open) return;
    open = false;
    if (--count === 0) {
      clearTimeout(timer);
      show(false);
    }
  };
}

/** Reports a component's own pending flag; it ends when the flag drops or the component goes away, whatever the outcome. */
export function useBusy(pending: boolean) {
  useEffect(() => (pending ? begin() : undefined), [pending]);
}

/** For a move a script starts itself (a picker's router.push): `go(() => router.push(href))` reports its wait. */
export function useBusyStart() {
  const [pending, start] = useTransition();
  useBusy(pending);
  return start;
}

const subscribe =(tell: () => void) => {
  listeners.add(tell);
  return () => void listeners.delete(tell);
};

/** True while something has been waiting for longer than DELAY_MS. */
export const useThinking = () => useSyncExternalStore(subscribe, () => shown, () => false);
