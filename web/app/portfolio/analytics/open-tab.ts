"use client";

// Which Analytics tab is open, read from the address bar itself (night N2). The tabs switch in the browser by writing
// the address with the History API; the router's own copy of the address (useSearchParams) can fall behind that —
// after a refresh and then Back it did, and the next click switched nothing. So the browser's address is the one
// truth: a click writes it and tells the listeners, Back and Forward tell them through popstate, and a move the router
// makes (another window, another portfolio) tells them once it has landed.
import { useSearchParams } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { isTab, type Tab } from "./Tabs";

const listeners = new Set<() => void>();
const tell = () => {
  for (const l of listeners) l();
};

function subscribe(l: () => void) {
  listeners.add(l);
  window.addEventListener("popstate", l);
  return () => {
    listeners.delete(l);
    window.removeEventListener("popstate", l);
  };
}

const tabOf = (v: string | null): Tab => (isTab(v) ? v : "overview");

/** Shows `href` in the address bar as a new history entry, with no request to the server. */
export function pickTab(href: string) {
  window.history.pushState(null, "", href);
  tell();
}

/** The open tab; every component that calls it changes together. */
export function useOpenTab(): Tab {
  const params = useSearchParams();
  const fromRouter = tabOf(params.get("tab"));
  useEffect(tell, [params]); // the router moved: read the address again
  return useSyncExternalStore(
    subscribe,
    () => tabOf(new URLSearchParams(window.location.search).get("tab")),
    () => fromRouter,
  );
}
