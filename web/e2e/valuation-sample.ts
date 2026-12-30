// The answers of the valuation's tests and pictures: tests/fixtures/valuation-sample.json, which tests/valuation_page_sample.py (Python)
// writes with the real rules and the real engine on INVENTED companies. Given out in the form of the site's own answer.
import { readFileSync } from "node:fs";
import path from "node:path";
import { forPage, type StoredInputs } from "../lib/companies/valuation-service";

type Mine = Record<string, Record<string, string>>;
type Company = { stored: StoredInputs; answers: { mine: Mine; answer: object }[] };
export const SAMPLE = (JSON.parse(readFileSync(path.resolve(__dirname, "../tests/fixtures/valuation-sample.json"), "utf8")) as { companies: Record<string, Company> }).companies;

const same = (a: Mine, b: Mine) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

/** A new copy each time. Throws for values the sample has no answer to: a test never gets the answer of another question. */
export function sampleAnswer(ticker: string, mine: Mine = {}): object {
  const { stored, answers } = SAMPLE[ticker];
  const found = answers.find((one) => same(one.mine, mine));
  if (!found) throw new Error(`no answer in the sample: ${ticker} ${JSON.stringify(mine)}`);
  return structuredClone(forPage(stored, found.answer));
}
