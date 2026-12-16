"use server";

// The Analytics tabs' one request (night N2, 2026-12-15): the Performance or Exposures block, asked for the first time
// that tab is opened in the browser. It changes nothing and returns only what the page itself would show this account
// (block.tsx: the same role check; null for a viewer or a signed-out request).
import { tabBlock } from "./block";

export async function loadTabBlock(tab: string, p: string, w: string, bench?: string): Promise<React.ReactNode> {
  return tabBlock(tab, p, w, bench);
}
