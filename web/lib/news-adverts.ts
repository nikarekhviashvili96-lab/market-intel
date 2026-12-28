// D-739, point 4: an item that is an advertisement is not shown, where its address or its title says so. Display only: the
// stored row stays. It is better to miss one than to hide news, so nothing is guessed from what a title praises.
//
// What the outlets do (their public feeds, read 2026-12-28): Netgazeti files its paid posts under /commercial/ (every post
// of that address in the feed carried its tag "რეკლამა", advertisement, and no post of another address did). OC Media and
// Forbes Georgia tag theirs, and ingest/feeds.py leaves those out before they are stored. JAMnews marks none in its feed.

/** A whole part of an address that names a paid post, on any site. */
const PAID_PATH = /\/(?:sponsored(?:-(?:content|posts?))?|sponsor-content|partner-content|paid-(?:content|posts?)|advertorials?|promoted-content)(?:\/|$)/i;
/** … and one that names it on this site only: elsewhere "commercial" may be property news. */
const NETGAZETI_PAID = /^\/commercial\//i;

// A label, not a word of the story ("Parliament bans gambling advertising" is news): at the start before a colon or a
// bar, at the end after a dash or a bar, or in brackets. "რეკლამა" after a dash is none: a Georgian title says "is" with a
// dash ("the casinos' main tool – advertising").
const AFTER_A_DASH = "advertorial|sponsored(?: content| post)?|promoted content|promo|paid (?:post|content)|partner content|პრომო|პარტნიორის კონტენტი";
const LABEL = `(?:${AFTER_A_DASH}|რეკლამა)`;
const LABELLED = new RegExp(`^\\s*${LABEL}\\s*[:|]|\\s[|]\\s*${LABEL}\\s*$|\\s[–—-]\\s*(?:${AFTER_A_DASH})\\s*$|[([]\\s*${LABEL}\\s*[)\\]]`, "iu");
/** "(R)" marks a paid text in the Georgian press; in an English title it is a Republican. */
const GEORGIAN_R = /^\s*\(R\).*[ა-ჰ]|[ა-ჰ].*\(R\)\s*$/u;

export function isAdvert({ title, link }: { title: string; link: string }): boolean {
  if (LABELLED.test(title) || GEORGIAN_R.test(title)) return true;
  if (!URL.canParse(link)) return false;
  const { hostname, pathname } = new URL(link);
  return PAID_PATH.test(pathname) || (/^(?:www\.)?netgazeti\.ge$/.test(hostname) && NETGAZETI_PAID.test(pathname));
}

export const withoutAdverts = <T extends { title: string; link: string }>(items: readonly T[]): T[] => items.filter((it) => !isAdvert(it));
