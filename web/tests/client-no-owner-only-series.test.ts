// PLAN-0010, security review S1: what every reader's browser downloads names no series of a source that is not shareable.
// The series and the sharing flags are read from the migrations; the browser's code is every "use client" file and every
// file of the site it leads to through imports. (tests/menu-list.test.tsx walks the same way for the menu's list, with
// more ways of writing an import; this walk stops with an error at an import it cannot follow.)
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const WEB = path.resolve(__dirname, "..");
const MIGRATIONS = path.resolve(WEB, "../supabase/migrations");

/** Older cases, on main before PLAN-0010 and left as they are here (D-147): well-known funds in the Portfolio section's
 *  code, which is for the owner only on screen but whose files are not secret, and two exchange-rate ids. They are ids,
 *  never values. A line is taken out when its case is mended — the test fails on a line that is no longer true — and
 *  none is added for a new series. */
const KNOWN_OLDER: string[] = [
  "app/portfolio/analytics/Shocks.tsx: SPY",
  "app/portfolio/portfolios/BenchmarkChart.tsx: SPY",
  "lib/fx.ts: ECBEURUSD",
  "lib/fx.ts: NBGGELUSD",
  ...["AGG", "BIL", "BNO", "EFA", "EMB", "EWJ", "EWU", "GLD", "HYG", "IEMG", "IEUR", "IWM", "QQQ", "SPY", "TLT"].map((id) => `lib/wm/classes.ts: ${id}`),
  "lib/wm/risk.ts: SPY",
];

// ── the registry, as the migrations write it ────────────────────────────────────────────────────────────────────────
const SQL = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort().map((f) => readFileSync(path.join(MIGRATIONS, f), "utf-8")).join("\n");
const TEXT = "'(?:[^']|'')*'";
/** source → shareable: (id, name, terms_url, shareable, … */
const SHAREABLE = new Map([...SQL.matchAll(new RegExp(`\\(\\s*'([a-z0-9_-]+)',\\s*${TEXT},\\s*${TEXT},\\s*(true|false)\\b`, "g"))].map((m) => [m[1], m[2] === "true"]));
/** series → source: (id, source_id, title, … */
const SOURCE_OF = new Map([...SQL.matchAll(/\(\s*'([A-Z0-9][A-Z0-9.^=-]*)',\s*'([a-z0-9_-]+)',\s*'/g)].filter((m) => SHAREABLE.has(m[2])).map((m) => [m[1], m[2]]));
const OWNER_ONLY = [...SOURCE_OF].filter(([, source]) => !SHAREABLE.get(source)).map(([id]) => id);

// ── the browser's code ──────────────────────────────────────────────────────────────────────────────────────────────
const ENDS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".json", "/index.ts", "/index.tsx"];
const NOT_SITE = new Set(["tests", "e2e", "node_modules", "test-results", "playwright-report", "public"]);

const scripts = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name.startsWith(".") || NOT_SITE.has(e.name)) return [];
    const full = path.join(dir, e.name);
    return e.isDirectory() ? scripts(full) : /\.(tsx?|jsx?|mjs)$/.test(e.name) && !e.name.endsWith(".d.ts") ? [full] : [];
  });

/** A file's code without comments and without types, as the build sends it: an import of types alone is gone too. */
const codeOf = (name: string, text: string) =>
  name.endsWith(".json") ? text : ts.transpileModule(text, { fileName: name, compilerOptions: { target: ts.ScriptTarget.Latest, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.Preserve, removeComments: true } }).outputText;

const directive = (code: string, word: string) => new RegExp(`^\\s*["']${word}["']`).test(code);

/** The paths a file imports: `import … from`, `export … from`, a bare `import` and `import("…")`. */
function importsOf(code: string): string[] {
  const out: string[] = [];
  const visit = (node: ts.Node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) out.push(node.moduleSpecifier.text);
    else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) out.push(ts.isStringLiteralLike(node.arguments[0]) ? node.arguments[0].text : "./a path made while running");
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile("a.jsx", code, ts.ScriptTarget.Latest, true, ts.ScriptKind.JSX));
  return out;
}

function fileOf(to: string, from: string): string | null {
  const base = to.startsWith("@/") ? path.join(WEB, to.slice(2)) : path.join(path.dirname(from), to);
  return [base, ...ENDS.map((end) => base + end)].find((f) => existsSync(f) && statSync(f).isFile()) ?? null;
}

/** Every file the browser gets, with its code, and the imports that lead to no file. A file of server actions ("use
 *  server") is called by the browser and never sent to it. */
function browserCode(): { sent: Map<string, string>; lost: string[] } {
  const sent = new Map<string, string>();
  const lost: string[] = [];
  const read = (f: string) => codeOf(f, readFileSync(f, "utf-8"));
  const queue = scripts(WEB).filter((f) => directive(read(f), "use client"));
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (sent.has(file)) continue;
    const code = read(file);
    if (directive(code, "use server")) continue;
    sent.set(file, code);
    if (file.endsWith(".json")) continue;
    for (const to of importsOf(code)) {
      if (!/^(@\/|\.)/.test(to) || to.endsWith(".css")) continue; // a package, a style sheet
      const next = fileOf(to, file);
      if (next) queue.push(next);
      else lost.push(`${path.relative(WEB, file)}: ${to}`);
    }
  }
  return { sent, lost };
}

const nameOf = (file: string) => path.relative(WEB, file).replaceAll("\\", "/");
const escaped = (id: string) => id.replace(/[.^$*+?()[\]{}|\\]/g, "\\$&");

/** `file: id` for each id that stands as a word of its own in a file's code. */
function named(sent: Map<string, string>, ids: readonly string[]): string[] {
  const words = new RegExp(`(?<![A-Za-z0-9_])(${ids.map(escaped).join("|")})(?![A-Za-z0-9_])`, "g");
  return [...sent].flatMap(([file, code]) => [...new Set([...code.matchAll(words)].map((m) => `${nameOf(file)}: ${m[1]}`))]).sort();
}

describe("the browser's code", () => {
  const { sent, lost } = browserCode();

  it("the check itself: the registry was read, and the walk follows imports", () => {
    expect([SHAREABLE.get("cbu"), SHAREABLE.get("fmp"), SHAREABLE.get("imf"), SHAREABLE.get("nbk")]).toEqual([false, false, true, true]);
    expect(OWNER_ONLY).toEqual(expect.arrayContaining(["CBUUZSUSD", "NBKRKGSUSD", "CBARAZNUSD", "SPY"]));
    expect(OWNER_ONLY).not.toContain("NBKKZTUSD");
    // SeriesView is a "use client" file; the other two are reached from it only through imports, one of them import()
    expect([...sent.keys()].map(nameOf)).toEqual(expect.arrayContaining(["app/components/SeriesView.tsx", "lib/headline.ts", "app/components/SeriesChart.tsx"]));
    expect(lost, "an import that leads to no file").toEqual([]);
  });

  it("names no series of a source that is not shareable", () => {
    expect(named(sent, OWNER_ONLY)).toEqual(KNOWN_OLDER);
  });
});
