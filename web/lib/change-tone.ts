// The owner's order of 2026-12-26: "Colour of a change: green and red only for prices of things one can own (stocks,
// funds, gold, portfolio). Economy figures and exchange rates are neutral grey with their sign, because higher is not
// better there." The one place that says which badge a change gets; the sign in the text stays in both.
import type { SectionKey } from "./load-digest";

export type ChangeTone = "owned" | "neutral";

/** The badge of a change: the colour of its sign for a thing one can own, grey for everything else. */
export const badgeOf = (tone: ChangeTone, sign: 1 | -1 | 0 | null): "up" | "down" | "flat" => (tone === "neutral" || sign === null || sign === 0 ? "flat" : sign === 1 ? "up" : "down");

/** A ticker of the watchlist: a stock or a fund can be owned; an index (^FTSE) is a level, not a price one can buy. */
export const tickerTone = (isIndex: boolean | undefined): ChangeTone => (isIndex ? "neutral" : "owned");

/** The digest's sections: equities and commodities hold prices of things one can own; rates, exchange rates and macro
 *  figures do not. */
export const digestTone = (section: SectionKey): ChangeTone => (section === "equities" || section === "commodities" ? "owned" : "neutral");
