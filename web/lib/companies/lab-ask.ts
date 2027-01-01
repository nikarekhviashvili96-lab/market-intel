// One calculation for the valuation lab (D-772): the block's own question with the lab's views beside the answer, read as strictly
// (./valuation.ts). Every part is asked in one request, so that one change of a slider stays one request.
import { LAB_PARTS, readLab, readValuation, Unreadable, VALUATION_PATH, type Lab, type Mine, type Num, type Valuation } from "./valuation";

/** `lab`: null where the company has no working to show. `impliedAt`: the figure the price implies, where exactly one gives it. */
export type LabValuation = Valuation & { lab: Lab | null; impliedAt: { driver: string; at: Num } | null; /** The print of the whole answer, by which the server knows it again when it is to be kept (./valuation-service, `printOf`). */ print?: string | null };

/** The name under which the site's answer carries its print. */
export const PRINT_HEADER = "x-valuation-print";
const PATIENCE_MS = 15_000; // as the block waits
const isRecord = (raw: unknown): raw is Record<string, unknown> => typeof raw === "object" && raw !== null && !Array.isArray(raw);
const isNum = (raw: unknown): raw is Num => isRecord(raw) && typeof raw.exact === "string" && typeof raw.text === "string" && /^\u2212?\d[\d,]*(\.\d+)?$/.test(raw.text);

/** The engine's own answer on the price: one figure gives it, or none is shown on the strip and the sentence says why. */
function impliedAt(sent: unknown): LabValuation["impliedAt"] {
  const implied = isRecord(sent) && isRecord(sent.answer) ? sent.answer.implied : null;
  if (!isRecord(implied) || implied.outcome !== "one") return null;
  const [at, second] = Array.isArray(implied.solutions) ? (implied.solutions as unknown[]) : [];
  if (typeof implied.driver !== "string" || second !== undefined || !isNum(at)) throw new Unreadable("implied.solutions");
  return { driver: implied.driver, at };
}

export function readLabValuation(sent: unknown): LabValuation {
  const valuation = readValuation(sent);
  const raw = isRecord(sent) ? sent.lab : undefined;
  if (valuation.cases && (raw === undefined || raw === null)) throw new Unreadable("lab");
  return { ...valuation, lab: raw === undefined || raw === null ? null : readLab(raw), impliedAt: impliedAt(sent) };
}

export async function askLab(company: string, mine: Mine, stop: AbortSignal): Promise<{ ok: true; valuation: LabValuation } | { ok: false; why: string }> {
  let answer: Response;
  let sent: unknown;
  try {
    answer = await fetch(VALUATION_PATH, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ company, mine, lab: LAB_PARTS }), cache: "no-store", signal: AbortSignal.any([stop, AbortSignal.timeout(PATIENCE_MS)]) });
    sent = await answer.json();
  } catch {
    return { ok: false, why: "the site did not answer" };
  }
  if (!answer.ok) return { ok: false, why: isRecord(sent) && typeof sent.error === "string" ? sent.error : "the site did not answer" };
  try {
    return { ok: true, valuation: { ...readLabValuation(sent), print: answer.headers.get(PRINT_HEADER) } };
  } catch {
    return { ok: false, why: "the answer was not in the expected form" };
  }
}
