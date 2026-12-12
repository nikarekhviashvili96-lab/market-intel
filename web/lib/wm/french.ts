// D-065 item 9: the monthly Fama–French factors from Kenneth R. French's data library (docs/domain/fama-french-factors.md),
// fetched on the server when the Performance tab is opened and kept in memory for a day per server instance — never
// stored in the database and never shown as a table: the page shows only the portfolio's regression on them. A failed
// download is not kept (the next visit tries again) and the panel says the library could not be reached.
import { makeCache } from "../company/cache";
import { parseFrenchCsv, unzipFirst, type FactorMonth } from "./factors";

const LIBRARY = "https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/ftp";
/** The browser checks point this at their stand-in (e2e/fake-supabase.ts); never the network there. */
const base = () => process.env.E2E_FRENCH_BASE_URL ?? LIBRARY;
export const FRENCH_FILES = { FF3: "F-F_Research_Data_Factors_CSV.zip", FF5: "F-F_Research_Data_5_Factors_2x3_CSV.zip" } as const;
export const FRENCH_PAGE = "https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/data_library.html";

const cache = makeCache(24 * 60 * 60 * 1000);

async function download(file: string): Promise<FactorMonth[] | null> {
  try {
    const res = await fetch(`${base()}/${file}`, { signal: AbortSignal.timeout(8000), cache: "no-store", headers: { "User-Agent": "Mozilla/5.0 (compatible; market-intel)" } });
    if (res.status !== 200) return null;
    const text = unzipFirst(new Uint8Array(await res.arrayBuffer()));
    const rows = text ? parseFrenchCsv(text) : [];
    return rows.length ? rows : null;
  } catch {
    return null;
  }
}

/** Both monthly tables (3 factors; 5 factors 2×3), or null for one that could not be read. */
export async function frenchFactors(): Promise<{ FF3: FactorMonth[] | null; FF5: FactorMonth[] | null }> {
  const [FF3, FF5] = await Promise.all([cache.get(FRENCH_FILES.FF3, () => download(FRENCH_FILES.FF3)), cache.get(FRENCH_FILES.FF5, () => download(FRENCH_FILES.FF5))]);
  return { FF3, FF5 };
}
