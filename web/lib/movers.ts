// The watchlist's movers on the page Today (SPEC-0023 REQ-2306): the biggest rise and the biggest fall by the Watchlist
// page's own day change (lib/portfolio-math.ts dayMove), and one stored headline that names the company — or none.
import { easternDate, isStale } from "./business-days";
import { baseSymbol, shortName } from "./company/parse";
import type { Point } from "./observations";
import { signOf } from "./money-format";
import { dayMove } from "./portfolio-math";

export type Company = { symbol: string; name: string | null; fundFamily: string | null };
export type Watched = Company & { points: Point[]; staleAfter: number; currency?: string; isIndex?: boolean };
export type Mover = Watched & { pct: number; close: number; date: string };

/** By percent, among the tickers with two closes whose latest is not stale by its registry rule. */
export function biggestMoves(list: readonly Watched[], now: Date): { up: Mover | null; down: Mover | null } {
  const today = easternDate(now);
  const moves = list.flatMap((w): Mover[] => {
    const { price, changePct } = dayMove(w.points);
    const date = w.points.at(-1)?.date;
    if (price === null || changePct === null || !date || isStale(date, today, w.staleAfter)) return [];
    return [{ ...w, pct: changePct, close: price, date }];
  });
  // signOf: a move shown as 0.00% is neither a rise nor a fall
  const best = (sign: 1 | -1) => moves.filter((m) => signOf(m.pct) === sign).sort((a, b) => sign * (b.pct - a.pct) || (a.symbol < b.symbol ? -1 : 1))[0] ?? null;
  return { up: best(1), down: best(-1) };
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const EXCHANGES = "NASDAQ|Nasdaq|NYSE|NYSE American|NYSE Arca|NYSEARCA|NYSEAMERICAN|AMEX|CBOE|LSE|LON|TSX|ASX|HKEX|SEHK|TSE|Euronext|XETRA|ETR|FRA|SIX";

/** Does this title name the company (§4.4)? Its short name as whole words, case ignored; or its ticker in capitals in
 *  brackets, after a dollar sign or after an exchange's name — a bare capital word (ON, ALL, IT) is not enough; never
 *  the fund issuer's name. */
export function namesCompany(title: string, { symbol, name, fundFamily }: Company): boolean {
  const base = baseSymbol(symbol);
  const short = shortName(name);
  const issuer = fundFamily?.trim().toLowerCase() ?? null;
  const isName = short && short !== symbol && short !== base && short.toLowerCase() !== issuer && short.toLowerCase() !== issuer?.split(/\s+/)[0];
  if (isName && new RegExp(`(?:^|[^\\p{L}\\p{N}])${escape(short)}(?:$|[^\\p{L}\\p{N}])`, "iu").test(title)) return true;
  const ticker = [...new Set([symbol, base])].map(escape).join("|");
  return new RegExp(`\\((?:${ticker})\\)|\\$(?:${ticker})(?![A-Za-z0-9])|\\b(?:${EXCHANGES})\\s?:\\s?(?:${ticker})(?![A-Za-z0-9])`).test(title);
}

export const HEADLINE_DAYS = 3;

/** The newest headline of the last three days whose title names the company, or null. */
export function headlineFor<T extends { title: string; published_at: string }>(company: Company, items: readonly T[], now: Date): T | null {
  const since = now.getTime() - HEADLINE_DAYS * 86_400_000;
  let newest: T | null = null;
  for (const it of items) {
    const at = Date.parse(it.published_at);
    if (at >= since && (!newest || at > Date.parse(newest.published_at)) && namesCompany(it.title, company)) newest = it;
  }
  return newest;
}
