// The price of the small card "Valuation" on a company's page (D-772 point 1, D-782 point 3): the newest stored close (./newest-close), as
// the page's other figures use it. Nothing is calculated and nothing is asked outside the database.
import type { SupabaseClient } from "@supabase/supabase-js";
import { formatDate } from "@/lib/format";
import { money } from "@/lib/money-format";
import type { Stored } from "./load";
import { canBePriced, newestClose, registered } from "./newest-close";
import { newestCountDay } from "./reprice";
import { SAY } from "./valuation-words";

/** The close with its day, both as they are read; or the one sentence that stands in its place. */
export type CardPrice = { text: string; day: string } | string;

const shown = (close: string | number, day: string): CardPrice => ({ text: money(Number(close)), day: formatDate(day) });

export async function cardPrice(supabase: SupabaseClient, stored: Stored, today?: string): Promise<CardPrice> {
  const { ticker } = stored.company;
  let close;
  try {
    close = await newestClose(supabase, ticker, newestCountDay(stored), today);
  } catch {
    // the closes cannot be read: the close the stored figures were made with, with its own day, as in the lab (./valuation-inputs)
    const made = stored.measures.filter((m) => m.close_day !== null && m.close_price !== null).sort((a, b) => b.close_day!.localeCompare(a.close_day!))[0];
    return made ? shown(made.close_price!, made.close_day!) : SAY.priceUnread;
  }
  // the card names the currency: while the registry does not answer, nobody can say that the close is in dollars
  if (close) {
    const its = await registered(supabase, ticker);
    return its === "unread" ? SAY.priceUnread : its === "other" ? SAY.noPrice : shown(close.close, close.day);
  }
  return (await canBePriced(supabase, ticker)) ? SAY.noPriceYet : SAY.noPrice;
}
