// PLAN-0001 T8 (REQ-008): the built site holds no server secret — neither a value in a secret's shape nor the name of
// one of the project's secret variables (INGEST_DATABASE_URL included). The webServer step has just built .next.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const BUILD = path.resolve(__dirname, "../.next");
// The project's own secret variables: nowhere in the build, source maps included.
const NAMES = ["FRED_API_KEY", "INGEST_DATABASE_URL", "SUPABASE_DB_PASSWORD", "SUPABASE_ACCESS_TOKEN"];
// Supabase's generic words: nowhere the browser receives, nor in server code. supabase-js's own source comments warn
// about them, and those comments survive only in the server's source maps (2026-11-28), which are never served.
const LIBRARY_WORDS = ["SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY", "service_role"];
// The site's one server secret (SPEC-0005 REQ-503): its name is in server code by design, never in what the browser gets.
// The second is the base of the calculation's signature (ADR-0120 point 2).
const SERVER_ONLY = ["GITHUB_DISPATCH_TOKEN", "VALUATION_BASE_KEY"];
const SHAPES = [/sb_secret_[A-Za-z0-9_-]{10,}/, /sbp_[a-f0-9]{20,}/, /postgres(ql)?:\/\/[^\s"']+@/];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (name === "cache") return [];
    return statSync(full).isDirectory() ? files(full) : [full];
  });
}

test("the build output holds no secret value and no secret variable name (REQ-008)", () => {
  const scanned = ["static", "server"].flatMap((part) => files(path.join(BUILD, part)));
  expect(scanned.length).toBeGreaterThan(20); // a scan that saw nothing is no pass
  const hits: string[] = [];
  for (const file of scanned) {
    const text = readFileSync(file, "latin1");
    const serverMap = file.startsWith(path.join(BUILD, "server")) && file.endsWith(".map");
    const browser = file.startsWith(path.join(BUILD, "static"));
    const words = serverMap ? NAMES : [...NAMES, ...LIBRARY_WORDS, ...(browser ? SERVER_ONLY : [])];
    for (const name of words) if (text.includes(name)) hits.push(`${path.relative(BUILD, file)}: ${name}`);
    for (const shape of SHAPES) if (shape.test(text)) hits.push(`${path.relative(BUILD, file)}: ${shape.source}`);
  }
  expect(hits).toEqual([]);
});
