// The three INVENTED companies of the Companies tests (PLAN-0017 T5), as rows of the views and tables of the schema `companies`:
// tests/fixtures/companies-sample.json, which tests/companies_site_sample.py (Python) writes by running the real job on an invented
// SEC. ZZTOOL is an ordinary company with a restated revenue, a failed check, checks that could not run and empty cells; ZZBANK is a
// bank; ZZWAIT waits for its reading. ZZNONE is a ticker the SEC did not know. Read by the fake Supabase and by the unit tests.
import { readFileSync } from "node:fs";
import path from "node:path";

type Table = { columns: string[]; rows: unknown[][] };

export function companiesTables(): Record<string, Record<string, unknown>[]> {
  const file = path.resolve(__dirname, "../tests/fixtures/companies-sample.json");
  const tables = JSON.parse(readFileSync(file, "utf8")) as Record<string, Table>;
  return Object.fromEntries(Object.entries(tables).map(([name, { columns, rows }]) => [name, rows.map((row) => Object.fromEntries(columns.map((column, i) => [column, row[i]])))]));
}
