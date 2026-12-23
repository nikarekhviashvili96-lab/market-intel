// The one list of old addresses and where each leads (SPEC-0017 REQ-1702, SPEC-0018 REQ-1817): straight to its final
// address — no destination is itself a source — with anything after "?" kept. next.config.ts reads it, so the answers
// come before the sign-in check (proxy.ts): a signed-out old bookmark keeps its target.
import { MENU } from "./menu-list";

export type Redirect = { source: string; destination: string; permanent: boolean };

/** Economy's first tab, from the menu's list. */
const ECONOMY = MENU.find((s) => s.href === "/economy")!.tabs[0].href;

export const REDIRECTS: Redirect[] = [
  // the two country pages moved out of Markets; /georgia is older still (SPEC-0017)
  { source: "/markets/us-economy", destination: "/economy/united-states", permanent: true },
  { source: "/markets/georgia", destination: "/economy/georgia", permanent: true },
  { source: "/georgia", destination: "/economy/georgia", permanent: true },
  // News and the Radar are sections of their own (SPEC-0018)
  { source: "/markets/news", destination: "/news/global", permanent: true },
  { source: "/markets/radar", destination: "/regulatory/radar", permanent: true },
  // every reader sees Economy's first tab, so its bare address needs no role; temporary, because the first tab may
  // change. /news and /regulatory depend on the reader: lib/first-tab.ts
  { source: "/economy", destination: ECONOMY, permanent: false },
];
