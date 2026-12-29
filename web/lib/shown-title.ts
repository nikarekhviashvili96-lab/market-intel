// D-739, point 3: a stored headline as it is shown — without its publisher's name at the end ("… - Reuters"), which stands
// beside it anyway. The stored title, the search and the keys of news-investing.ts keep the whole text.

/** Lower case, without punctuation: the form a name or a title is compared in. */
export const plainText = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();

/** The title without an ending " - Publisher" (also with – — |), cut only when that is the item's own publisher. */
export function shownTitle(title: string, publisher: string): string {
  const own = plainText(publisher) ? /^(.*\S)\s+[-–—|]\s+(.+)$/u.exec(title.trim()) : null;
  return own && plainText(own[1]) && plainText(own[2]) === plainText(publisher) ? own[1] : title;
}

const WIRES = ["Reuters", "CNBC", "MarketWatch", "Bloomberg"];

/** The same for a headline stored without its publisher (the digest's have a title and an address only): cut only for a
 *  wire whose own site the address is on. "… - Bloomberg" on another site names a source, and stays. */
export function shownByAddress(title: string, link: string): string {
  if (!URL.canParse(link)) return title;
  const { hostname } = new URL(link);
  const wire = WIRES.find((w) => `.${hostname}`.endsWith(`.${w.toLowerCase()}.com`));
  return wire ? shownTitle(title, wire) : title;
}
