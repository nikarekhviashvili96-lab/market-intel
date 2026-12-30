// PLAN-0018 T0 (a), ADR-0120 point 2: the site's server side of the trial. It signs a request to the Python calculation
// beside the site (web/api/valuation_proof.py), measures it, and sends four requests that must be refused. Server only:
// it reads the base value. Neither the value, a signature nor a body is ever logged or put into the report.
import { createHmac } from "node:crypto";
import { WARM_CALLS, WARM_LIMIT_MS, type Line, type Report } from "./valuation-proof-text";

export const SERVICE_PATH = "/api/valuation_proof";
/** The base value's name in the hosting account; the same in the Python file. */
export const BASE_NAME = "VALUATION_BASE_KEY";
const LABEL = "valuation-service/request-signature/v1";
const LEAST_BASE = 43; // characters: 32 random bytes in base64
const TIMEOUT_MS = 8_000; // 25 calls stay under the function's 300 seconds
const NUMBERS = { numbers: ["0.1", "0.2", "1234567.885"] };
const EXPECTED = { value: "1234568.185", text: "1234568.19" };

export function baseValue(): string | null {
  const base = process.env[BASE_NAME]?.trim() ?? "";
  return base.length >= LEAST_BASE ? base : null;
}

export function sign(base: string, time: string, body: string): string {
  const key = createHmac("sha256", base).update(LABEL).digest();
  return createHmac("sha256", key).update(`${time}.${body}`).digest("hex");
}

/** The reader's cookies without the site's own session: the host's sign-in wall on previews needs its cookie passed on
 *  (vercel.com/docs/deployment-protection, "Standard Protection"); the calculation must not get a person's session. */
export function otherCookies(header: string): string {
  return header.split(";").map((c) => c.trim()).filter((c) => c && !c.startsWith("sb-")).join("; ");
}

type Got = { ms: number; status: number | null; text: string };

async function call(to: { origin: string; cookie: string }, body: string, time: string, signature: string | null): Promise<Got> {
  const headers: Record<string, string> = { "content-type": "application/json", "x-valuation-time": time };
  if (signature !== null) headers["x-valuation-signature"] = signature;
  if (to.cookie) headers.cookie = to.cookie;
  const start = performance.now();
  try {
    const answer = await fetch(`${to.origin}${SERVICE_PATH}`, { method: "POST", headers, body, cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) });
    const text = await answer.text();
    return { ms: Math.round(performance.now() - start), status: answer.status, text };
  } catch {
    return { ms: Math.round(performance.now() - start), status: null, text: "" };
  }
}

/** What came instead of the calculation's own answer. */
const instead = (got: Got) => (got.status === null ? "no answer came" : `something else answered (code ${got.status}), not the calculation`);

function judgeAnswer(name: string, got: Got, limit: number): Line {
  let answer: { value?: unknown; text?: unknown; calls?: unknown } | null = null;
  try {
    answer = got.status === 200 ? JSON.parse(got.text) : null;
  } catch {
    // not the calculation's answer
  }
  if (!answer) return { name, pass: false, said: got.status === 403 && got.text === "refused" ? "the calculation refused a request it should answer" : instead(got) };
  if (answer.value !== EXPECTED.value || answer.text !== EXPECTED.text) return { name, pass: false, said: "the number is wrong" };
  const woke = answer.calls === 1 ? ", the calculation was asleep and had to start" : "";
  return { name, pass: got.ms <= limit, said: `right number, ${got.ms} thousandths of a second${woke}${got.ms <= limit ? "" : ", too slow"}` };
}

function judgeRefusal(name: string, got: Got): Line {
  // only the calculation's own word counts: the host's sign-in wall also answers with a refusal
  if (got.status === 403 && got.text === "refused") return { name, pass: true, said: "refused, no number given" };
  return { name, pass: false, said: got.status === 200 ? "it was answered and should have been refused" : instead(got) };
}

export async function runProof({ origin, cookie, base }: { origin: string; cookie: string; base: string }): Promise<Report> {
  const to = { origin, cookie };
  const body = JSON.stringify(NUMBERS);
  const now = (ago = 0) => String(Math.floor(Date.now() / 1000) - ago);
  const good = () => {
    const time = now();
    return call(to, body, time, sign(base, time, body));
  };
  const first = judgeAnswer("First call", await good(), Infinity);
  const warm: Line[] = [];
  for (let i = 1; i <= WARM_CALLS; i++) warm.push(judgeAnswer(`Call ${i}`, await good(), WARM_LIMIT_MS));
  const time = now();
  const old = now(90);
  const refusals = [
    judgeRefusal("No signature", await call(to, body, time, null)),
    judgeRefusal("A wrong signature", await call(to, body, time, "0".repeat(64))),
    judgeRefusal("A right signature put on other numbers", await call(to, JSON.stringify({ numbers: ["1", "2"] }), time, sign(base, time, body))),
    judgeRefusal("A right signature older than 60 seconds", await call(to, body, old, sign(base, old, body))),
  ];
  return { first, warm, refusals };
}
