// Today's official rate for a currency the site has no stored rate for yet (owner, 2026-12-11: a new-currency ticker
// shows its USD value at once). Asks the National Bank of Georgia — the same source the daily job stores
// (ingest/georgia.py) — once, 4 s at most; a currency NBG does not publish (the ECB fallback) waits for the job.
// Server-only. Never throws.
import { NBG_CURRENCIES, nbgTodayUsdPer } from "./fx";
import type { FetchLike } from "./ticker";

const nbgBase = () => process.env.E2E_NBG_BASE_URL ?? "https://nbg.gov.ge";

export async function nbgUsdRateToday(currency: string, fetchFn: FetchLike = fetch): Promise<number | null> {
  if (currency === "USD") return 1;
  if (!NBG_CURRENCIES.has(currency)) return null;
  const url = `${nbgBase()}/gw/api/ct/monetarypolicy/currencies/en/json/?currencies=${encodeURIComponent(currency)}&currencies=USD`;
  try {
    const res = await fetchFn(url, { signal: AbortSignal.timeout(4000), cache: "no-store" });
    return res.status === 200 ? nbgTodayUsdPer(await res.json(), currency) : null;
  } catch {
    return null;
  }
}
