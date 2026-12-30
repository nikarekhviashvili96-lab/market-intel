// The answers of the valuation's tests and pictures: tests/fixtures/valuation-sample.json, which tests/valuation_page_sample.py (Python)
// writes with the real rules and the real engine on INVENTED companies. Given out in the form of the site's own answer.
import { readFileSync } from "node:fs";
import path from "node:path";
import { forPage, type StoredInputs } from "../lib/companies/valuation-service";

type Mine = Record<string, Record<string, string>>;
type Company = { request: StoredInputs; /** The rules' suggestions, the same whatever the owner sets. */ suggestions: object[]; /** Why the others have none. */ reasons: object[]; answers: { mine: Mine; answer: object; /** What alone would give the price: of the slower question with the searches. */ reach?: object }[] };
export const SAMPLE = (JSON.parse(readFileSync(path.resolve(__dirname, "../tests/fixtures/valuation-sample.json"), "utf8")) as { companies: Record<string, Company> }).companies;

const inOrder = (mine: Mine) => JSON.stringify(Object.entries(mine).map(([part, values]) => [part, Object.entries(values).sort()]).sort());
const same = (a: Mine, b: Mine) => inOrder(a) === inOrder(b);

/** The calculation's own answer, as Python wrote it into the file. A new copy each time. Throws for values the sample has no answer to: a test never gets the answer of another question. */
export function wholeAnswer(ticker: string, mine: Mine = {}, searches = false): { answer: object } {
  const { answers, suggestions, reasons } = SAMPLE[ticker];
  const found = answers.find((one) => same(one.mine, mine));
  if (!found) throw new Error(`no answer in the sample: ${ticker} ${JSON.stringify(mine)}`);
  if (searches && !found.reach) throw new Error(`no answer with the searches in the sample: ${ticker} ${JSON.stringify(mine)}`);
  const whole = structuredClone({ ...(found.answer as { answer: object }), suggestions, reasons });
  if (searches) (whole.answer as { gap: { reach?: object } }).gap.reach = found.reach;
  return whole;
}
/** The same in the form of the site's answer to the page. */
export const sampleAnswer = (ticker: string, mine: Mine = {}, searches = false): object => forPage(wholeAnswer(ticker, mine, searches));
