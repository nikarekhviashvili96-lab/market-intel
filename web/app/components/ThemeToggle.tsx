"use client";

// Light / dark switch. The choice is kept in this browser only; without one the page follows the phone's setting.
// The inline script in layout.tsx sets the theme before the first paint, so there is no flash.
import { useSyncExternalStore } from "react";

type Theme = "light" | "dark";

function currentTheme(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

/** The saved choice, else the device's setting — what layout.tsx's script sets before the first paint. */
function chosenTheme(): Theme {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem("theme");
  } catch {
    // storage blocked (private window): the device's setting decides
  }
  if (saved === "light" || saved === "dark") return saved;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** A page that is not found is drawn again in the browser, and <html> loses the theme the script gave it: the reader's
 *  dark page would turn light. The theme is put back whenever it is missing (D-714). */
function restoreTheme() {
  if (!document.documentElement.dataset.theme) document.documentElement.dataset.theme = chosenTheme();
}

function subscribe(onChange: () => void) {
  restoreTheme();
  const observer = new MutationObserver(() => {
    restoreTheme();
    onChange();
  });
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

export default function ThemeToggle() {
  const theme = useSyncExternalStore<Theme>(subscribe, currentTheme, () => "light");
  const next: Theme = theme === "dark" ? "light" : "dark";

  function toggle() {
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("theme", next);
    } catch {
      // storage blocked (private window): the switch still works for this visit
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={`Switch to ${next} mode`}
      title={`Switch to ${next} mode`}
      className="inline-flex size-11 items-center justify-center rounded-ctl border border-ctl-border bg-ctl text-ink-2 shadow-(--btn-shadow) transition-colors hover:border-ctl-border-hover hover:bg-ctl-hover hover:text-ink active:translate-y-px active:bg-ctl-press"
    >
      {theme === "dark" ? (
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
          <path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401" />
        </svg>
      )}
    </button>
  );
}
