// "Is this part of the page alive?" — false in the server's HTML and while React takes it over, true from then on, and
// true at once for whatever the browser draws later. A button that sends a form waits for it (PLAN-0005 T6): pressed
// earlier, the browser would send the form the plain way, and Next.js answers that on a partly prerendered page without
// the page's beginning — the change is saved, but the screen stays blank until a reload.
import { useSyncExternalStore } from "react";

const never = () => () => {};

export const useScriptReady = () => useSyncExternalStore(never, () => true, () => false);
