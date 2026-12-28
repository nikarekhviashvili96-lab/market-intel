// D-739, point 1: which stored picture is a story's own. Finnhub sends one with its headlines, and for some publishers it
// is the publisher's logo (every Reuters item's, as the owner saw on 2026-12-28). Nobody building this can read the live
// rows, and Finnhub's public pages do not name the logos' addresses, so the rule is about use, not about names: one address
// on three or more different stories of one publisher is no story's picture.
//   - The whole address is compared, its query too: on some hosts the query alone says which photo it is.
//   - A second sign, on Finnhub's own picture host only: a file with "logo" in its name. On a publisher's own host such a
//     file may be a real photo (a company's sign on a building), so there the name says nothing.
import { isAllowedImage } from "./logos";

export const LOGO_FROM = 3;
type Pictured = { link: string; publisher: string; image_url: string | null };

const FINNHUB_LOGO = /^https:\/\/static\d*\.finnhub\.io\/(?:[^?]*\/)?[^/?]*logo[^/?]*(?:\?|$)/i;

/** `stories`: how many different stories of its publisher carry this address. */
export function isOwnPicture(url: string | null, stories: number): url is string {
  return isAllowedImage(url) && !FINNHUB_LOGO.test(url) && stories < LOGO_FROM;
}

/** The items, with `image_url` kept only where it is the story's own picture on a host the site may show. `read` is
 *  everything read for the page, before the split into tabs, the filter and the pages: those cannot change the answer. */
export function withOwnPictures<T extends Pictured>(items: readonly T[], read: readonly Pictured[] = items): T[] {
  const stories = new Map<string, Set<string>>();
  const same = (it: Pictured) => JSON.stringify([it.publisher, it.image_url]);
  for (const it of read) stories.set(same(it), (stories.get(same(it)) ?? new Set()).add(it.link));
  return items.map((it) => (isOwnPicture(it.image_url, stories.get(same(it))?.size ?? 0) ? it : { ...it, image_url: null }));
}
