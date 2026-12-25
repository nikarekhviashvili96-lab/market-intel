// The main story of the page Today (SPEC-0023 REQ-2304): which news item the digest cites as the cause, the first two
// whole sentences of its Market read, and whether another site's address may stand as a link.
import { SECTION_KEYS, type Digest } from "./load-digest";

/** The item the Market read cites; if it cites none, the first of the four sections, in the digest's order, that
 *  cites one; else none (§4.2). */
export function storyCause(digest: Digest): { title: string; link: string } | null {
  const { market_read, sections, engine } = digest.body;
  const id = [market_read, ...SECTION_KEYS.map((k) => sections[k])].map((block) => block?.cause_id).find(Boolean);
  return id && Object.hasOwn(engine.causes ?? {}, id) ? engine.causes[id] : null;
}

// Words whose full stop never ends a sentence …
const NEVER_ENDS = /^(?:vs|e\.g|i\.e|cf|mr|mrs|ms|dr|st|no|approx|est|gov|sen|rep|gen|prof|jr|sr|bros|cos)\.$/i;
// … and those whose full stop may or may not: "in the U.S. Stocks rose" is two sentences, "the U.S. Senate" is one.
const MAY_END = /^(?:(?:[a-z]\.){1,}|inc\.|corp\.|co\.|ltd\.|etc\.|jan\.|feb\.|mar\.|apr\.|jun\.|jul\.|aug\.|sept?\.|oct\.|nov\.|dec\.)$/i;
const COUNTRY = /^(?:U\.S|U\.K|E\.U|U\.N)\.$/;
/** What follows a country's initials inside one sentence. */
const OF_THE_COUNTRY = /^(?:Treasur|Federal|Fed\b|Congress|Senate|House|President|Supreme|Census|Bureau|Labor|Commerce|Department|Dollar|Steel)/;

/** The first two whole sentences. A full stop inside a number or an abbreviation ends none; a text that cannot be split
 *  with certainty is given back whole (§10 A2). */
export function firstTwoSentences(text: string): string {
  const whole = text.trim();
  let ended = 0;
  let from = 0;
  // an end mark, closing quotes or brackets, a space, then something a sentence may start with
  for (const m of whole.matchAll(/[.!?…]+["'”’)\]]*(\s+)(?=["'“‘([]*[A-Z0-9])/g)) {
    const word = whole.slice(0, m.index + 1).split(/\s/).at(-1)!.replace(/^["'“‘([]+/, "");
    const next = whole.slice(m.index + m[0].length);
    if (NEVER_ENDS.test(word)) continue;
    if (MAY_END.test(word)) {
      // the first word of its sentence, or a known pair, does not end it; otherwise nobody can tell
      if (whole.slice(from, m.index + 1).trim() === word || (COUNTRY.test(word) && OF_THE_COUNTRY.test(next))) continue;
      return whole;
    }
    ended += 1;
    from = m.index + m[0].length;
    if (ended === 2) return whole.slice(0, m.index + m[0].length).trim();
  }
  return whole;
}

/** Another site's address, only when it is a whole https one; otherwise its title stands without a link (AC-2324). */
export function wholeHttps(link: string | null | undefined): string | null {
  if (!link || !/^https:\/\//i.test(link)) return null;
  try {
    const url = new URL(link);
    return url.protocol === "https:" && url.hostname ? link : null;
  } catch {
    return null;
  }
}
