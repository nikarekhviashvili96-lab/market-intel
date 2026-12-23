// SPEC-0017 AC-1708 / M-002 (PLAN-0004 T5): nothing in the site's own code — a link, a tab, a button, a test, a
// comment — names an old address of the two economy pages, nor (SPEC-0018 AC-1820, PLAN-0005 T3) of News and the Radar.
// And AC-1702, AC-1820: the redirect list itself — every old address goes to its final address in one step.
//
// The old addresses may stand only where they must:
//   - lib/redirects.ts, the redirect list, which next.config.ts reads;
//   - e2e/menu.spec.ts, which requests every old address and checks its redirect;
//   - e2e/economy.spec.ts, which requests each old address and checks its redirect;
//   - tests/fixtures/economy-before.json, the committed record of the old pages — a historical record, written once
//     before the move and never regenerated, whose keys are the addresses the pages had then;
//   - e2e/economy-record.ts and tests/economy-before.test.ts, which read that record by those keys;
//   - this file.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MENU } from "@/lib/menu-list";
import { oldNews, REDIRECTS } from "@/lib/redirects";
import { NextRequest } from "next/server";
import nextConfig from "../next.config";
import { proxy } from "../proxy";

const WEB = path.resolve(__dirname, "..");
const FOLDERS = ["app", "lib", "e2e", "tests"];
const ALLOWED = new Set([
  "lib/redirects.ts",
  "e2e/menu.spec.ts",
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
  "lib/redirects.ts",
  "e2e/menu.spec.ts",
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

/** Every file of the four folders, read once — outside a test, so that a slow disk does not run into a test's time limit. */
const ALL = FOLDERS.flatMap((f) => files(path.join(WEB, f))).map((file) => ({ name: path.relative(WEB, file).replaceAll("\\", "/"), lines: readFileSync(file, "utf-8").split("\n") }));

/** Every line that holds one of the patterns, in a file that may not. */
const found = (patterns: readonly RegExp[], allowed: ReadonlySet<string>) =>
  ALL.filter((f) => !allowed.has(f.name)).flatMap((f) =>
    f.lines.flatMap((line, i) => (patterns.some((re) => re.test(line)) ? [`${f.name}:${i + 1}: ${line.trim().slice(0, 120)}`] : [])),
  );

describe("no old address is left in the site's code", () => {
  it("the search reads the four folders", () => {
    expect(ALL.length).toBeGreaterThan(100);
    for (const f of FOLDERS) expect(ALL.some((p) => p.name.startsWith(`${f}/`)), f).toBe(true);
  });

  it("finds /markets/us-economy, /markets/georgia and a quoted /georgia only in the redirect test and the record", () => {
    expect(found(OLD, ALLOWED)).toEqual([]);
  });

  it("finds /markets/news and /markets/radar only in the redirect list, its tests and the record (SPEC-0018 REQ-1817)", () => {
    expect(found([OLD_A1], ALLOWED_A1)).toEqual([]);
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

describe("the redirect list (lib/redirects.ts)", () => {
  it("sends every old address to its final address in one step; /economy, to the first tab, only for now", async () => {
    const list = await nextConfig.redirects!();
    expect(list, "the site's configuration reads its entries from the one list").toEqual(REDIRECTS);
    expect(list).toEqual([
      { source: "/markets/us-economy", destination: "/economy/united-states", permanent: true },
      { source: "/markets/georgia", destination: "/economy/georgia", permanent: true },
      { source: "/georgia", destination: "/economy/georgia", permanent: true },
      { source: "/markets/radar", destination: "/regulatory/radar", permanent: true },
      { source: "/economy", destination: "/economy/georgia", permanent: false },
    ]);
    // one step: no destination is itself a source, nor a section's bare address, which leads on to its first tab
    const sources = new Set([...list.map((r) => r.source), ...MENU.map((s) => s.href).filter((href) => !MENU.some((s) => s.tabs.some((t) => t.href === href)))]);
    expect([...sources]).toEqual(expect.arrayContaining(["/markets/radar", "/economy", "/news", "/regulatory"]));
    for (const r of list) expect(sources.has(r.destination), `${r.source} → ${r.destination} would go on`).toBe(false);
  });
});

describe("the old News address and its region= (lib/redirects.ts oldNews, answered by proxy.ts before the sign-in check)", () => {
  const SITE = "https://site.example";
  const NEWS = ["/news/global", "/news/ai", "/news/georgia"];
  const ask = (address: string, headers: Record<string, string> = {}) => proxy(new NextRequest(address.startsWith("http") ? address : SITE + address, { headers }));

  it.each([
    ["", "/news/global"],
    ["?region=ai", "/news/ai"],
    ["?region=georgia", "/news/georgia"],
    ["?region=ai&c=x&page=2", "/news/ai?c=x&page=2"],
    ["?c=Economy%20%26%20finance&region=georgia&d=sentiment", "/news/georgia?c=Economy%20%26%20finance&d=sentiment"],
    ["?c=x&page=2", "/news/global?c=x&page=2"],
    ["?region=zz", "/news/global"],
    ["?region=zz&page=3", "/news/global?page=3"],
    ["?region=", "/news/global"],
    ["?region", "/news/global"],
    ["?region=ai&region=georgia", "/news/global"],
    ["?region=ai&region=ai", "/news/global"],
    ["?region=AI", "/news/global"],
    ["?%72egion=ai&c=x", "/news/ai?c=x"],
    ["?subregion=ai", "/news/global?subregion=ai"],
  ])("/markets/news%s → %s, for good, in one step", async (query, target) => {
    const answer = await ask(`/markets/news${query}`);
    expect(answer.status).toBe(308);
    expect(answer.headers.get("location")).toBe(SITE + target);
  });

  it("answers for that one address only", () => {
    for (const path of ["/", "/markets", "/markets/newsletter", "/markets/news/x", "/news/ai", "//evil.example/markets/news", "/evil.example/markets/news", "/markets//news", "/MARKETS/NEWS", "/markets/news%2f..%2f", "https://evil.example/markets/news", ""]) {
      expect(oldNews(path, "?region=ai"), path).toBeNull();
    }
  });

  it("is no open redirect: whatever is sent, the target is one of the three pages, on the site's own origin", async () => {
    const values = ["https://evil.example", "//evil.example", "/\\evil.example", "%2F%2Fevil.example", "ai/../../evil", "ai%00", "ai%0d%0aLocation:%20https://evil.example", "ai#x", "constructor", "__proto__"];
    for (const query of [...values.map((v) => `?region=${v}`), ...values.map((v) => `?region=ai&next=${v}`), ...values.map((v) => `?${v}`), "?//evil.example", "?region=ai&?//evil.example"]) {
      const answer = await ask(`/markets/news${query}`);
      const to = new URL(answer.headers.get("location")!);
      expect(to.origin, query).toBe(SITE);
      expect(NEWS, query).toContain(to.pathname);
      expect(to.searchParams.has("region"), query).toBe(false);
    }
    // a value that holds an address travels on as a query only
    expect((await ask("/markets/news?region=ai&next=https://evil.example/x")).headers.get("location")).toBe(`${SITE}/news/ai?next=https://evil.example/x`);
    // headers that name another host change nothing
    const forged = await ask("/markets/news?region=ai", { host: "evil.example", "x-forwarded-host": "evil.example", "x-forwarded-proto": "http", forwarded: "host=evil.example" });
    expect(forged.headers.get("location")).toBe(`${SITE}/news/ai`);
  });
});
