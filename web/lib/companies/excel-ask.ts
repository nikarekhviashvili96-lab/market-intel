// How the page asks for the Excel file of a valuation (app/api/companies/valuation/excel). It sends no figure and reads none.
import { LAB_PARTS, type Mine } from "./valuation";

export const EXCEL_PATH = "/api/companies/valuation/excel";
const PATIENCE_MS = 60_000; // as the route's own limit
/** What is to be saved: the kept valuation of this number, or what stands on the screen, known by its print. */
export type ExcelOf = { company: string; mine: Mine; /** The number of a kept valuation. */ kept: string | null; print: string | null };

/** The file with its name, or why there is none. Never throws. */
export async function askExcel({ company, mine, kept, print }: ExcelOf): Promise<{ ok: true; file: Blob; name: string } | { ok: false; why: string }> {
  try {
    const answer = await fetch(EXCEL_PATH, {
      method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", signal: AbortSignal.timeout(PATIENCE_MS),
      body: JSON.stringify(kept ? { company, mine: {}, kept } : { company, mine, lab: LAB_PARTS, print }),
    });
    if (!answer.ok) {
      const sent: unknown = await answer.json().catch(() => null);
      return { ok: false, why: typeof sent === "object" && sent !== null && "error" in sent && typeof sent.error === "string" ? sent.error : "the site did not answer" };
    }
    const name = /filename="([A-Za-z0-9.-]+\.xlsx)"/.exec(answer.headers.get("content-disposition") ?? "")?.[1];
    return name ? { ok: true, file: await answer.blob(), name } : { ok: false, why: "the site did not answer" };
  } catch {
    return { ok: false, why: "the site did not answer" };
  }
}
