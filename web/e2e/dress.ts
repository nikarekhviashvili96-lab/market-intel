import type { Page } from "@playwright/test";

/** The theme, and the end of the colour fades it starts: half-way through one a text is paler than it is in either theme, and the scan of
 *  the contrast would judge a moment nobody reads. */
export const dress = (page: Page, theme: string) => page.evaluate(async (t) => {
  document.documentElement.dataset.theme = t;
  await new Promise((painted) => requestAnimationFrame(painted));
  await Promise.allSettled(document.getAnimations().flatMap((a) => (a instanceof CSSTransition ? [a.finished] : [])));
}, theme);
