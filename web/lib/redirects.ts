// The one list of old addresses and where each leads (SPEC-0017 REQ-1702, SPEC-0018 REQ-1817): straight to its final
// address — no destination is itself a source — with anything after "?" kept. next.config.ts reads the list and proxy.ts
// asks oldNews() first, so both answer before the sign-in check: a signed-out old bookmark keeps its target.
import { MENU } from "./menu-list";

export type Redirect = { source: string; destination: string; permanent: boolean };

/** Economy's first tab, from the menu's list. */
const ECONOMY = MENU.find((s) => s.href === "/economy")!.tabs[0].href;

export const REDIRECTS: Redirect[] = [
  // the two country pages moved out of Markets; /georgia is older still (SPEC-0017)
  { source: "/markets/us-economy", destination: "/economy/united-states", permanent: true },
  { source: "/markets/georgia", destination: "/economy/georgia", permanent: true },
  { source: "/georgia", destination: "/economy/georgia", permanent: true },
  // the Radar and News are sections of their own (SPEC-0018); the old News address is oldNews() below
  { source: "/markets/radar", destination: "/regulatory/radar", permanent: true },
  // every reader sees Economy's first tab, so its bare address needs no role; temporary, because the first tab may
  // change. /news and /regulatory depend on the reader: lib/first-tab.ts
  { source: "/economy", destination: ECONOMY, permanent: false },
];

/** The old News page, whose region stood after "?" and is an address of its own now: where a request for it leads, for
 *  good, or null for any other address. An unknown, empty or repeated region is Global, as it was; `region` is dropped
 *  and every other part of the query is kept as it was sent. Not in the list above, because next.config.ts cannot say
 *  it: its redirects pass a matched `region` on and take the last one of a repeated value. proxy.ts answers with it.
 *
 *  No open redirect: the path is one of three fixed strings, and what was sent travels on as a query only. */
export function oldNews(pathname: string, search: string): { pathname: "/news/global" | "/news/ai" | "/news/georgia"; search: string } | null {
  if (pathname !== "/markets/news") return null;
  const parts = search.replace(/^\?/, "").split("&").filter(Boolean);
  const isRegion = (part: string) => new URLSearchParams(part).has("region");
  const kept = parts.filter((part) => !isRegion(part));
  const asked = parts.filter(isRegion).map((part) => new URLSearchParams(part).get("region"));
  const region = asked.length === 1 ? asked[0] : null;
  return {
    pathname: region === "ai" ? "/news/ai" : region === "georgia" ? "/news/georgia" : "/news/global",
    search: kept.length ? `?${kept.join("&")}` : "",
  };
}
