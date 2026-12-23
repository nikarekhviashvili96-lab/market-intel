// SPEC-0017 AC-1708 / M-002 (PLAN-0004 T5): nothing in the site's own code — a link, a tab, a button, a test, a
// comment — names an old address of the two economy pages. And AC-1702: the redirect list itself, read from
// next.config.ts — every old address goes to its final address in one step.
//
// The old addresses may stand only where they must:
//   - next.config.ts, the redirect list (it is outside the four searched folders);
//   - e2e/economy.spec.ts, which requests each old address and checks its redirect;
//   - tests/fixtures/economy-before.json, the committed record of the old pages — a historical record, written once
//     before the move and never regenerated, whose keys are the addresses the pages had then;
//   - e2e/economy-record.ts and tests/economy-before.test.ts, which read that record by those keys;
//   - this file.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import nextConfig from "../next.config";

const WEB = path.resolve(__dirname, "..");
const FOLDERS = ["app", "lib", "e2e", "tests"];
const ALLOWED = new Set([
  "e2e/economy.spec.ts",
  "e2e/economy-record.ts",
  "tests/economy-before.test.ts",
  "tests/fixtures/economy-before.json",
  "tests/no-old-address.test.ts",
]);
/** The two moved pages, and the older Georgia address as a quoted path ("/georgia", '/georgia?…', `/georgia/…`). */
/** A slash may be written escaped, as inside a pattern (\/markets\/georgia). */
const OLD = [/\/markets\\?\/us-economy/, /\/markets\\?\/georgia/, /["'`]\/georgia(?=["'`?#/])/];
/** SPEC-0018 REQ-1817 (PLAN-0005 T3a): News and the Radar left Markets. Their old addresses stand in the record of the
 *  old pages and the files that read it, and in the tests of the redirects. */
const OLD_A1 = /\/markets\\?\/(news|radar)\b/;
const ALLOWED_A1 = new Set([
  "e2e/economy-record.ts",
  "tests/economy-before.test.ts",
  "tests/fixtures/economy-before.json",
  "tests/no-old-address.test.ts",
]);

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return files(full);
    return /\.(ts|tsx|mts|mjs|js|jsx|json|css|md)$/.test(e.name) ? [full] : [];
  });
}

describe("no old address is left in the site's code", () => {
  const all = FOLDERS.flatMap((f) => files(path.join(WEB, f)));

  it("the search reads the four folders", () => {
    expect(all.length).toBeGreaterThan(100);
    for (const f of FOLDERS) expect(all.some((p) => path.relative(WEB, p).startsWith(f)), f).toBe(true);
  });

  it("finds /markets/us-economy, /markets/georgia and a quoted /georgia only in the redirect test and the record", () => {
    const found: string[] = [];
    for (const file of all) {
      const name = path.relative(WEB, file).replaceAll("\\", "/");
      if (ALLOWED.has(name)) continue;
      readFileSync(file, "utf-8")
        .split("\n")
        .forEach((line, i) => {
          if (OLD.some((re) => re.test(line))) found.push(`${name}:${i + 1}: ${line.trim().slice(0, 120)}`);
        });
    }
    expect(found).toEqual([]);
  });

  it("finds /markets/news and /markets/radar only in the redirect tests and the record (SPEC-0018 REQ-1817)", () => {
    const found: string[] = [];
    for (const file of all) {
      const name = path.relative(WEB, file).replaceAll("\\", "/");
      if (ALLOWED_A1.has(name)) continue;
      readFileSync(file, "utf-8")
        .split("\n")
        .forEach((line, i) => {
          if (OLD_A1.test(line)) found.push(`${name}:${i + 1}: ${line.trim().slice(0, 120)}`);
        });
    }
    expect(found).toEqual([]);
    expect(OLD_A1.test(String.raw`toHaveURL(/\/markets\/radar\?page=2$/)`)).toBe(true);
    expect(OLD_A1.test('"/markets/newsletter"'), "another address that only begins the same").toBe(false);
  });

  it("the search itself works: the record, which may hold them, does", () => {
    const record = readFileSync(path.join(WEB, "tests/fixtures/economy-before.json"), "utf-8");
    expect(OLD[0].test(record) && OLD[1].test(record)).toBe(true);
    expect(OLD[2].test('href="/georgia"')).toBe(true);
    expect(OLD[1].test(String.raw`toHaveURL(/\/markets\/georgia$/)`)).toBe(true);
    expect(OLD[2].test('"/economy/georgia"')).toBe(false);
    expect(OLD[2].test('"/markets/news?region=georgia"')).toBe(false);
  });
});

describe("the redirect list (next.config.ts)", () => {
  it("sends every old address to its final address in one step; /economy only for now", async () => {
    const list = await nextConfig.redirects!();
    expect(list).toEqual([
      { source: "/markets/us-economy", destination: "/economy/united-states", permanent: true },
      { source: "/markets/georgia", destination: "/economy/georgia", permanent: true },
      { source: "/georgia", destination: "/economy/georgia", permanent: true },
      { source: "/markets/news", destination: "/news/global", permanent: true },
      { source: "/markets/radar", destination: "/regulatory/radar", permanent: true },
      { source: "/economy", destination: "/economy/united-states", permanent: false },
    ]);
    // one step: no destination is itself a source
    const sources = new Set(list.map((r) => r.source));
    for (const r of list) expect(sources.has(r.destination), `${r.source} → ${r.destination} would go on`).toBe(false);
  });
});
