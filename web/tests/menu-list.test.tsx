// SPEC-0018 AC-1818, AC-1821 (unit part) — PLAN-0005 T2: the menu is one list, lib/menu.json, read by the functions of
// lib/menu-list.ts and lib/nav.ts. A section is an entry: a sixth one added to a copy comes out of every function with no code change. Who
// sees a tab is its mark; that the marks agree with the sources' sharing flags is checked on the migrated database
// (tests/db/test_menu_marks.py).
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { cleanup, render } from "@testing-library/react";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import { SectionTabList } from "@/app/components/AppNav";
import { COUNTRIES, COUNTRY_TABS, GROUP_NAMES } from "@/lib/economy/countries";
import { firstTab, MENU, menuOf, seesTab, SHARED_MENU, type MenuSection } from "@/lib/menu-list";
import { currentTab, sectionAt, tabRow } from "@/lib/nav";
import { REGIONS } from "@/lib/news-regions";
import { RADAR_IDS } from "@/lib/radar-institutions";

// the row's neighbours in AppNav.tsx ask the app's router, which a unit test has not
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({}) }));

const WEB = path.resolve(__dirname, "..");

/** The endings of a file of code, in the order an import without an ending is looked up; JSON is data, never parsed. */
const SCRIPT_ENDS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts"];
const ENDS = [...SCRIPT_ENDS, ".json"];
const isScript = (name: string) => SCRIPT_ENDS.some((end) => name.endsWith(end));

/** What holds no code of the site, at web/'s top: tests, the browser tests' setup and what tools write (dot folders too, and node_modules
 *  anywhere). A new folder is read without being named here; an import into a skipped one fails as unresolved.
 *  next-env.d.ts is written by Next, types only, and points into .next. */
const NOT_SITE = ["tests", "e2e", "playwright.config.ts", "test-results", "playwright-report", "coverage", "out", "build", "next-env.d.ts"];

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name === "node_modules" || (dir === WEB && (e.name.startsWith(".") || NOT_SITE.includes(e.name)))) return [];
    if (e.isDirectory()) return files(path.join(dir, e.name));
    return ENDS.some((end) => e.name.endsWith(end)) ? [path.join(dir, e.name)] : [];
  });
/** The site's code, read once — outside a test, so that a slow disk does not run into a test's time limit. */
const CODE = files(WEB).map((f) => ({ name: path.relative(WEB, f).replaceAll("\\", "/"), text: readFileSync(f, "utf-8") }));

type Code = readonly { name: string; text: string }[];
type CodeFile = Code[number];

/** The files that hold the whole menu, the hidden entries too: they stay on the server. */
const SERVER_ONLY = ["lib/menu-list.ts", "lib/menu.json", "lib/redirects.ts", "lib/first-tab.ts"];

/** What the search reads of a file, taken from TypeScript's own parse, so that comments and quoting do not matter. */
type Parsed = {
  /** "use client", "use server" and the like: the strings the file opens with. */
  directives: string[];
  /** Every path written as a plain string: `import … from`, `export … from`, a bare `import`, `import()`,
   *  `require()` (`module.require()` too) and a worker's `new URL(…, import.meta.url)`. Type-only imports count too. */
  asked: string[];
  /** `import()` and `require()` of a path made while running: it cannot be followed. */
  madeUp: string[];
  broken: boolean;
};

const PARSED = new WeakMap<CodeFile, Parsed>();

const isRequire = (called: ts.Expression) => (ts.isIdentifier(called) ? called.text : ts.isPropertyAccessExpression(called) ? called.name.text : "") === "require";

function parsed(file: CodeFile): Parsed {
  const known = PARSED.get(file);
  if (known) return known;
  const result: Parsed = { directives: [], asked: [], madeUp: [], broken: false };
  PARSED.set(file, result);
  if (!isScript(file.name)) return result;
  const kind = /\.[cm]?ts$/.test(file.name) ? ts.ScriptKind.TS : file.name.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.JSX;
  const source = ts.createSourceFile(file.name, file.text, ts.ScriptTarget.Latest, true, kind);
  result.broken = (source as unknown as { parseDiagnostics: unknown[] }).parseDiagnostics.length > 0;
  for (const s of source.statements) {
    if (!ts.isExpressionStatement(s) || !ts.isStringLiteral(s.expression)) break;
    result.directives.push(s.expression.text);
  }
  const ask = (at: ts.Node | undefined) => {
    if (at && ts.isStringLiteralLike(at)) result.asked.push(at.text);
  };
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) ask(node.moduleSpecifier);
    else if (ts.isExternalModuleReference(node)) ask(node.expression);
    else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) ask(node.argument.literal);
    else if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "URL" && node.arguments?.[1]?.getText(source) === "import.meta.url") {
      const to = node.arguments[0];
      // relative to the file, with or without "./"; an address with a scheme is not the site's file
      if (ts.isStringLiteralLike(to) && !/^[a-z][a-z0-9+.-]*:/i.test(to.text)) result.asked.push(/^[./]/.test(to.text) ? to.text : `./${to.text}`);
    } else if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || isRequire(node.expression))) {
      const to = node.arguments[0];
      if (to && ts.isStringLiteralLike(to)) ask(to);
      else result.madeUp.push(node.getText(source));
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return result;
}

/** What Next sends to the browser with no directive. */
const BROWSER_BY_NAME = /^(src\/)?(instrumentation-client\.[cm]?[jt]sx?$|pages\/)/;

const isBrowser = (file: CodeFile) => parsed(file).directives.includes("use client") || (BROWSER_BY_NAME.test(file.name) && isScript(file.name));

/** The site's own files a file imports, and the imports of its own that lead to no file. `@/` is the site's root, a
 *  folder stands for its `index`. A style sheet holds no code: it is the one kind that may lead to no file of code. */
function importsOf(code: Code, file: CodeFile): { found: string[]; lost: string[] } {
  const all = new Set(code.map((f) => f.name));
  const found: string[] = [];
  const lost: string[] = [];
  for (const to of parsed(file).asked) {
    if (/^[#/]/.test(to)) {
      lost.push(to); // another way of naming the site's own file, which the search does not know
      continue;
    }
    if (!/^(@\/|\.)/.test(to)) continue; // a package
    const joined = to.startsWith("@/") ? path.posix.normalize(to.slice(2)) : path.posix.join(path.posix.dirname(file.name), to);
    const base = joined.replace(/^\/+|\/+$/g, "");
    const hits = [base, ...ENDS.map((end) => base + end), ...ENDS.map((end) => path.posix.join(base, `index${end}`))].filter((name) => all.has(name));
    if (hits.length > 0) found.push(...hits);
    else if (!to.endsWith(".css")) lost.push(to);
  }
  return { found, lost };
}

/** Every file a file leads to through imports, each with the way there. A file of server actions ("use server") is
 *  where the way ends: the browser calls it and never gets what it imports. */
function reached(code: Code, from: string): Map<string, string[]> {
  const byName = new Map(code.map((f) => [f.name, f]));
  const ways = new Map<string, string[]>([[from, [from]]]);
  const queue = [from];
  while (queue.length > 0) {
    const name = queue.shift()!;
    if (name !== from && parsed(byName.get(name)!).directives.includes("use server")) continue;
    for (const next of importsOf(code, byName.get(name)!).found) {
      if (ways.has(next)) continue;
      ways.set(next, [...ways.get(name)!, next]);
      queue.push(next);
    }
  }
  return ways;
}

/** Each way from a browser file ("use client", or one Next sends by its name) to a file that must stay on the server. */
function waysToTheList(code: Code): string[] {
  return code.filter(isBrowser).flatMap((f) => {
    const ways = reached(code, f.name);
    return SERVER_ONLY.filter((s) => ways.has(s)).map((s) => ways.get(s)!.join(" → "));
  });
}

/** What would make the search blind: anywhere, a file that does not parse or an own import that leads to no file; in
 *  a file the browser gets, a path made while running. */
function notFollowed(code: Code): string[] {
  const inBrowser = new Set(code.filter(isBrowser).flatMap((f) => [...reached(code, f.name).keys()]));
  const byName = new Map(code.map((f) => [f.name, f]));
  for (const name of inBrowser) if (parsed(byName.get(name)!).directives.includes("use server")) inBrowser.delete(name);
  return code.flatMap((f) => [
    ...(parsed(f).broken ? [`${f.name}: does not parse`] : []),
    ...importsOf(code, f).lost.map((to) => `${f.name}: import of ${to} leads to no file`),
    ...(inBrowser.has(f.name) ? parsed(f).madeUp.map((call) => `${f.name}: ${call} has no plain path`) : []),
  ]);
}

/** What in the site's settings would give its own files another name than `@/`, which the search does not know. */
function otherAliases(text: string): string[] {
  const config = ts.parseConfigFileTextToJson("tsconfig.json", text).config as { extends?: unknown; compilerOptions?: { baseUrl?: unknown; paths?: Record<string, string[]> } };
  const { baseUrl, paths = {} } = config.compilerOptions ?? {};
  return [
    ...(config.extends === undefined ? [] : ["extends"]),
    ...(baseUrl === undefined ? [] : ["baseUrl"]),
    ...Object.keys(paths).filter((name) => name !== "@/*").map((name) => `paths: ${name}`),
    ...(paths["@/*"] && JSON.stringify(paths["@/*"]) !== '["./*"]' ? ["paths: @/* is not the site's root"] : []),
  ];
}

const names = (menu: readonly { name: string }[]) => menu.map((s) => s.name);
const tabsOf = (menu: ReturnType<typeof menuOf>) => Object.fromEntries(menu.map((s) => [s.name, s.tabs.map(([, name]) => name)]));

describe("the shipped list", () => {
  it("has exactly six sections, in order, with their tabs", () => {
    // the owner's order of 2026-12-26 (design/OWNER-ORDER-2026-12-26.md): "Order: News, Markets, Economy, Regulatory, Portfolio"; of 2026-12-30: "Companies" is the last
    expect(names(MENU)).toEqual(["News", "Markets", "Economy", "Regulatory", "Portfolio", "Companies"]);
    expect(menuOf("owner").map((s) => [s.name, s.href, s.tabs])).toEqual([
      ["News", "/news", [["/news/global", "Global"], ["/news/investing", "Investing"], ["/news/ai", "AI"], ["/news/georgia", "Georgia"]]],
      ["Markets", "/markets", [["/markets", "Overview"], ["/markets/digest", "Digest"], ["/markets/weekly", "Weekly"]]],
      ["Economy", "/economy", [["/economy/georgia", "Georgia"], ["/economy/united-states", "United States"], ["/economy/euro-area", "Euro area"], ["/economy/united-kingdom", "United Kingdom"], ["/economy/japan", "Japan"], ["/economy/emerging-markets", "Emerging Markets", ["/economy/kazakhstan", "/economy/uzbekistan", "/economy/kyrgyzstan", "/economy/armenia", "/economy/azerbaijan"]]]],
      ["Regulatory", "/regulatory", [["/regulatory/radar", "Radar"], ["/regulatory/newsletter", "Newsletter"], ["/regulatory/research", "Research"]]],
      ["Portfolio", "/portfolio", [["/portfolio", "Watchlist"], ["/portfolio/portfolios", "Portfolios"], ["/portfolio/analytics", "Analytics"]]],
      ["Companies", "/companies", [["/companies", "Companies", ["/companies"]], ["/companies/compare", "Compare"], ["/companies/valuation", "Valuation", ["/companies/*/valuation"]]]],
    ]);
  });

  it("every mark is one of the known ones, and a tab hidden or shown for its sources names them", () => {
    const tabs = MENU.flatMap((s) => s.tabs);
    for (const t of tabs) {
      expect(["everyone", "owner"], t.href).toContain(t.sees);
      expect(["page", "sources"], t.href).toContain(t.why);
      if (t.why === "sources") expect(t.sources.length, t.href).toBeGreaterThan(0);
      if (t.why === "page") expect(t.sees, `${t.href}: a page that is the owner's alone`).toBe("owner");
      expect(new Set(t.sources).size, `${t.href}: a source named twice`).toBe(t.sources.length);
    }
    expect(new Set(tabs.map((t) => t.href)).size, "no address twice").toBe(tabs.length);
  });

  it("stays on the server: no browser file, nor lib/nav.ts that browser files import, imports the list", () => {
    const browser = CODE.filter(isBrowser);
    expect(browser.map((f) => f.name)).toContain("app/components/AppNav.tsx");
    const importers = [...browser, CODE.find((f) => f.name === "lib/nav.ts")!].filter((f) => /from ["'][^"']*\/(menu-list|menu\.json|redirects|first-tab)["']/.test(f.text));
    expect(importers.map((f) => f.name)).toEqual([]);
  });

  it("stays on the server: no browser file reaches the list through other files either", () => {
    for (const f of SERVER_ONLY) expect(CODE.map((c) => c.name), `${f} exists`).toContain(f);
    // the search does follow the site's imports: AppNav reaches lib/nav.ts, and its Link's file through a folder's own name
    const fromAppNav = [...reached(CODE, "app/components/AppNav.tsx").keys()];
    expect(fromAppNav).toEqual(expect.arrayContaining(["lib/nav.ts", "app/components/PillRow.tsx", "app/components/SignOutButton.tsx"]));
    expect(waysToTheList(CODE)).toEqual([]);
    expect(notFollowed(CODE), "every import of the site's own is followed").toEqual([]);
  });

  it("the search finds a list imported two files away, in each way of writing an import", () => {
    const menu = { name: "lib/menu.json", text: "[]" };
    const clean = [
      { name: "app/Button.tsx", text: `"use client";\nimport { a } from "@/lib/a";\nimport Other from "./Other";` },
      { name: "app/Other.tsx", text: `export default function Other() { return null; }` },
      { name: "lib/a.ts", text: `export { b as a } from "./b";` },
      { name: "lib/b.ts", text: `export const b = 1;` },
      { name: "lib/menu-list.ts", text: `export const MENU = [];` },
      menu,
    ];
    expect(waysToTheList(clean)).toEqual([]);
    const withB = (text: string) => clean.map((f) => (f.name === "lib/b.ts" ? { ...f, text } : f));
    for (const [how, text] of [
      ["import … from", `import { MENU } from "./menu-list";\nexport const b = MENU;`],
      ["import of the file alone", `import "@/lib/menu-list";\nexport const b = 1;`],
      ["export … from", `export * from "../lib/menu-list";\nexport const b = 1;`],
      ["import()", `export const b = () => import("./menu-list");`],
      ["require()", `export const b = require("./menu.json");`],
      ["over several lines", `import {\n  MENU,\n} from\n  "@/lib/menu-list";\nexport const b = MENU;`],
      ["with the file's ending", `import { MENU } from "./menu-list.ts";\nexport const b = MENU;`],
    ] as const) {
      const ways = waysToTheList(withB(text));
      expect(ways.map((w) => w.split(" → ")[0]), how).toEqual(["app/Button.tsx"]);
      expect(ways[0], how).toMatch(/^app\/Button\.tsx → lib\/a\.ts → lib\/b\.ts → lib\/(menu-list\.ts|menu\.json)$/);
    }
    // a folder's own file (index.ts), and a file that is itself a browser file further down the way
    const viaFolder = [
      { name: "app/Button.tsx", text: `"use client";\nimport { x } from "@/lib/kit";` },
      { name: "lib/kit/index.ts", text: `export { x } from "./x";` },
      { name: "lib/kit/x.tsx", text: `"use client";\nimport { firstTab } from "@/lib/first-tab";\nexport const x = firstTab;` },
      { name: "lib/first-tab.ts", text: `export const firstTab = 1;` },
    ];
    expect(waysToTheList(viaFolder)).toEqual(["app/Button.tsx → lib/kit/index.ts → lib/kit/x.tsx → lib/first-tab.ts", "lib/kit/x.tsx → lib/first-tab.ts"]);
    // a file of server actions is called from the browser, not sent to it: what it imports stays on the server
    const viaAction = [
      { name: "app/Form.tsx", text: `"use client";\nimport { save } from "./actions";` },
      { name: "app/actions.ts", text: `"use server";\nimport { MENU } from "@/lib/menu-list";\nexport async function save() { return MENU; }` },
      { name: "lib/menu-list.ts", text: `export const MENU = [];` },
    ];
    expect(waysToTheList(viaAction)).toEqual([]);
  });

  it("the search reads the site's code outside app, lib and components too", () => {
    expect(CODE.map((f) => f.name)).toEqual(expect.arrayContaining(["proxy.ts", "next.config.ts", "scripts/check-exact-versions.mjs"]));
  });

  const list = { name: "lib/menu-list.ts", text: `export const MENU = [];` };
  const button = (text = `"use client";\nimport "@/lib/b";`) => ({ name: "app/Button.tsx", text });

  it.each([
    ["a .js file on the way", "lib/c.js", `import "./c";`],
    ["a .jsx file on the way", "lib/c.jsx", `import "./c";`],
    ["a .mjs file on the way", "lib/c.mjs", `import "./c";`],
    ["a .cjs file on the way", "lib/c.cjs", `import "./c";`],
    ["a folder's index.js", "lib/c/index.js", `import "./c";`],
  ])("the search follows %s", (_how, name, text) => {
    const code = [button(), { name: "lib/b.ts", text }, { name, text: `import "@/lib/menu-list";` }, list];
    expect(waysToTheList(code)).toEqual([`app/Button.tsx → lib/b.ts → ${name} → lib/menu-list.ts`]);
  });

  it.each([
    ["a path that goes up and down again", `import "@/lib/../lib/menu-list";`],
    ["a doubled slash", `import "@//lib/menu-list";`],
    ["a dot in the path", `import "@/./lib/menu-list";`],
    ["import() of a template string", "export const b = () => import(`./menu-list`);"],
    ["require() of a template string", "export const b = require(`./menu-list`);"],
    ["a block comment inside import()", `export const b = () => import(/* x */ "./menu-list");`],
    ["a line comment inside import()", `export const b = () => import(// x\n  "./menu-list");`],
    ["a comment before the path of from", `export * from /* x */ "./menu-list";`],
    ["a type taken with import()", `export type B = import(/* x */ "./menu-list").Menu;`],
  ])("the search finds the list behind %s", (_how, text) => {
    expect(waysToTheList([button(), { name: "lib/b.ts", text }, list])).toEqual(["app/Button.tsx → lib/b.ts → lib/menu-list.ts"]);
  });

  it.each([
    ["a line comment", `// note\n"use client";`],
    ["a block comment", `/* note\n   more */ "use client";`],
    ["another directive", `"use strict";\n"use client";`],
  ])("a browser file is one with %s before \"use client\"", (_how, head) => {
    expect(waysToTheList([button(`${head}\nimport "./menu";`), { name: "app/menu.ts", text: `import "@/lib/menu-list";` }, list])).toEqual(["app/Button.tsx → app/menu.ts → lib/menu-list.ts"]);
  });

  it.each([
    ["a line comment", `// note\n"use server";`],
    ["a block comment", `/* note */ "use server";`],
  ])("a file of server actions is one with %s before \"use server\"", (_how, head) => {
    expect(waysToTheList([button(), { name: "lib/b.ts", text: `${head}\nimport "@/lib/menu-list";` }, list])).toEqual([]);
  });

  it.each([
    ["a file that is not there", `import "./gone";`, "lib/b.ts: import of ./gone leads to no file"],
    ["a folder the search does not read", `import "@/tests/x";`, "lib/b.ts: import of @/tests/x leads to no file"],
    ["a path out of the site", `export * from "../../x";`, "lib/b.ts: import of ../../x leads to no file"],
    ["a template with a part filled in", "export const b = (n: string) => import(`./${n}`);", "lib/b.ts: import(`./${n}`) has no plain path"],
    ["a variable", `export const b = (n: string) => import(n);`, "lib/b.ts: import(n) has no plain path"],
    ["require of a sum", `export const b = (n: string) => require("./" + n);`, `lib/b.ts: require("./" + n) has no plain path`],
    ["a file that does not parse", `import {`, "lib/b.ts: does not parse"],
  ])("the search fails on %s", (_how, text, said) => {
    expect(notFollowed([button(), { name: "lib/b.ts", text }, list])).toEqual([said]);
  });

  it("an unresolved import fails anywhere, a path made in the code only where the browser reaches, a style sheet never", () => {
    const code = [
      button(`"use client";\nimport "./globals.css";\nimport "a-package";\nimport "./actions";`),
      { name: "app/actions.ts", text: `"use server";\nexport const a = (n: string) => import(n);` },
      { name: "scripts/run.mjs", text: `export const b = (n) => import(n);\nimport "./gone";` },
    ];
    expect(notFollowed(code)).toEqual(["scripts/run.mjs: import of ./gone leads to no file"]);
  });

  it.each(["ts", "tsx"])("the search follows an import ending in .css that is a .%s file of code", (end) => {
    const code = [button(`"use client";\nimport "./x.css";`), { name: `app/x.css.${end}`, text: `import "@/lib/menu-list";` }, list];
    expect(waysToTheList(code)).toEqual([`app/Button.tsx → app/x.css.${end} → lib/menu-list.ts`]);
  });

  it.each([
    ["module.require()", `export const b = module.require("./menu-list");`],
    ["a worker's file", `export const b = () => new Worker(new URL("./menu-list", import.meta.url));`],
    ["a worker's file named with no dot", `export const b = new URL("menu-list.ts", import.meta.url);`],
  ])("the search finds the list behind %s", (_how, text) => {
    expect(waysToTheList([button(), { name: "lib/b.ts", text }, list])).toEqual(["app/Button.tsx → lib/b.ts → lib/menu-list.ts"]);
  });

  it("an address of another site is no import", () => {
    const text = `export const a = new URL("https://example.org/a", import.meta.url);\nexport const b = (base: string) => new URL("./gone", base);`;
    expect(notFollowed([button(), { name: "lib/b.ts", text }, list])).toEqual([]);
  });

  it.each(["instrumentation-client.ts", "src/instrumentation-client.js", "pages/index.tsx", "src/pages/a/b.ts"])("%s goes to the browser with no \"use client\"", (name) => {
    expect(waysToTheList([{ name, text: `import "@/lib/menu-list";` }, list])).toEqual([`${name} → lib/menu-list.ts`]);
  });

  it.each([
    ["a package's own alias", "#menu"],
    ["a path from the root", "/lib/menu-list"],
  ])("the search fails on %s", (_how, to) => {
    expect(notFollowed([button(), { name: "lib/b.ts", text: `import "${to}";` }, list])).toEqual([`lib/b.ts: import of ${to} leads to no file`]);
  });

  it("`@/` is the only other name the site's settings give a file", () => {
    const config = (options: object, more: object = {}) => JSON.stringify({ compilerOptions: options, ...more });
    expect(otherAliases(config({ paths: { "@/*": ["./*"] } }))).toEqual([]);
    expect(otherAliases(config({ paths: { "@/*": ["./*"], "~/*": ["./lib/*"] } }))).toEqual(["paths: ~/*"]);
    expect(otherAliases(config({ paths: { "@/*": ["./lib/*"] } }))).toEqual(["paths: @/* is not the site's root"]);
    expect(otherAliases(config({ baseUrl: "." }))).toEqual(["baseUrl"]);
    expect(otherAliases(config({}, { extends: "./base.json" }))).toEqual(["extends"]);
    expect(otherAliases(readFileSync(path.join(WEB, "tsconfig.json"), "utf-8"))).toEqual([]);
  });

  it("Economy's tabs are every country outside a group, in the list's order, then one tab per group that owns its countries' addresses", () => {
    const economy = MENU.find((s) => s.name === "Economy")!;
    const groups = [...new Set(COUNTRIES.flatMap((c) => c.group ?? []))];
    expect(groups, "the check itself: the list has a group").toEqual(["emerging-markets"]);
    expect(economy.tabs.map((t) => [t.href, t.name])).toEqual([...COUNTRY_TABS, ...groups.map((g) => [`/economy/${g}`, GROUP_NAMES[g]])]);
    expect(economy.tabs.map((t) => t.owns ?? [])).toEqual([
      ...COUNTRY_TABS.map(() => []),
      ...groups.map((g) => COUNTRIES.filter((c) => c.group === g).map((c) => `/economy/${c.slug}`)),
    ]);
  });

  it("a tab with addresses of its own is open on each of them and on no other; one without keeps the old rule", () => {
    const tabs = [["/testland/one", "One"], ["/testland/many", "Many", ["/testland/a", "/testland/b"]]] as const;
    for (const at of ["/testland/many", "/testland/a", "/testland/b", "/testland/b/7"]) expect(currentTab(at, tabs), at).toBe("/testland/many");
    expect(currentTab("/testland/one", tabs)).toBe("/testland/one");
    for (const at of ["/testland/c", "/testland/ab", "/testland", null]) expect(currentTab(at, tabs), String(at)).toBeNull();
    // the row marks it with no other drawing code: the link leads to the tab's own address
    render(<SectionTabList path="/testland/a" label="Testland" tabs={tabs} />);
    expect([...document.querySelectorAll('nav[aria-label="Testland"] a')].map((a) => [a.getAttribute("href"), a.getAttribute("aria-current")])).toEqual([["/testland/one", null], ["/testland/many", "page"]]);
    cleanup();
  });

  it("the News tabs and the Radar name the sources their pages read", () => {
    const sources = (href: string) => [...MENU.flatMap((s) => s.tabs).find((t) => t.href === href)!.sources].sort();
    for (const r of REGIONS) {
      // the AI page also reads Finnhub's headlines and keeps those about AI (app/…/page.tsx loadAi), and Investing's
      // keeps those the rule sends to it (loadSplit); Global reads Investing's feeds for its "left out" count alone
      const read = r.id === "ai" || r.id === "investing" ? [...r.sources, "finnhub"] : [...r.sources];
      expect(sources(`/news/${r.id}`), r.id).toEqual(read.sort());
    }
    expect(sources("/regulatory/radar")).toEqual([...RADAR_IDS].sort());
  });

  it("a search of app and lib finds no way to Companies outside its own two folders but the menu", () => {
    expect(CODE.length).toBeGreaterThan(100);
    // the menu, whose list stays on the server, is the one way in: a page every reader opens never names the section
    const own = (name: string) => /^(app|lib)\/companies\//.test(name);
    expect(CODE.filter((f) => own(f.name)).length).toBeGreaterThan(0);
    // the News topic "Companies" (lib/news-category.ts, and lib/news-topic.ts since D-739) is a category of headlines, not a section of the site
    const found = CODE.filter((f) => !own(f.name)).filter((f) => /["'`]\/companies\b/.test(f.text) || (!["lib/news-category.ts", "lib/news-topic.ts"].includes(f.name) && /["'`>]Companies["'`<]/.test(f.text)));
    expect(found.map((f) => f.name)).toEqual(["lib/menu.json"]);
  });
});

describe("a section is an entry", () => {
  const SIXTH: MenuSection = {
    name: "Testland",
    href: "/testland",
    owns: ["/testland", "/test-item"],
    tabs: [
      { href: "/testland/private", name: "Private", sees: "owner", why: "page", sources: [] },
      { href: "/testland/open", name: "Open", sees: "everyone", why: "sources", sources: ["fred"] },
    ],
  };
  const COPY: readonly MenuSection[] = [...MENU, SIXTH];

  it("one more section and its tabs come out of every function with no code change", () => {
    const owner = menuOf("owner", COPY);
    expect(names(owner)).toEqual([...names(MENU), "Testland"]);
    expect(owner.at(-1)).toEqual({ name: "Testland", href: "/testland", owns: ["/testland", "/test-item"], tabs: [["/testland/private", "Private"], ["/testland/open", "Open"]] });
    expect(tabRow(owner.at(-1)!)).toEqual([["/testland/private", "Private"], ["/testland/open", "Open"]]);
    // a viewer sees one of its two tabs: the section is there, with no tab row
    const viewer = menuOf("viewer", COPY);
    expect(viewer.at(-1)!.tabs).toEqual([["/testland/open", "Open"]]);
    expect(tabRow(viewer.at(-1)!)).toEqual([]);
    expect(names(MENU), "the shipped list is not touched").not.toContain("Testland");
  });

  it("it is current on its own addresses and on no other, and no other section is current there", () => {
    const owner = menuOf("owner", COPY);
    for (const address of ["/testland", "/testland/open", "/testland/private/x", "/test-item/7"]) expect(sectionAt(address, owner)?.name, address).toBe("Testland");
    for (const address of ["/", "/markets", "/economy/georgia", "/news/ai", "/regulatory/radar", "/portfolio", "/testlandia", "/account/password"]) {
      expect(sectionAt(address, owner)?.name, address).not.toBe("Testland");
    }
  });

  it("its bare address leads to its first visible tab", () => {
    expect(firstTab("/testland", "owner", COPY)).toBe("/testland/private");
    expect(firstTab("/testland", "viewer", COPY)).toBe("/testland/open");
    expect(firstTab("/testland", null, COPY)).toBeNull();
    expect(firstTab("/testland", "owner"), "not in the shipped list").toBeNull();
  });
});

describe("the current section of an address", () => {
  it("each address belongs to its section, the home page to none", () => {
    const owner = menuOf("owner");
    const at = (address: string) => sectionAt(address, owner)?.name ?? null;
    expect(["/markets", "/markets/digest", "/series/DGS10"].map(at)).toEqual(["Markets", "Markets", "Markets"]);
    expect(["/economy", "/economy/georgia"].map(at)).toEqual(["Economy", "Economy"]);
    expect(["/news", "/news/ai"].map(at)).toEqual(["News", "News"]);
    expect(["/regulatory", "/regulatory/radar"].map(at)).toEqual(["Regulatory", "Regulatory"]);
    expect(["/portfolio", "/portfolio/analytics/factsheet", "/company/MSFT"].map(at)).toEqual(["Portfolio", "Portfolio", "Portfolio"]);
    expect(["/", "/login", "/account/password", "/newsletter"].map(at)).toEqual([null, null, null, null]);
  });

  it("the newsletter's two pages belong to Regulatory, whose second tab is the Newsletter — the owner's alone (PLAN-0006 T20)", () => {
    const owner = menuOf("owner");
    expect(["/regulatory/newsletter", "/regulatory/newsletter/7"].map((a) => sectionAt(a, owner)?.name ?? null)).toEqual(["Regulatory", "Regulatory"]);
    expect(MENU.flatMap((s) => s.tabs).filter((t) => /newsletter/i.test(t.name + t.href))).toEqual([
      { href: "/regulatory/newsletter", name: "Newsletter", sees: "owner", why: "page", sources: [] },
    ]);
    expect(MENU.find((s) => s.name === "Regulatory")?.tabs.map((t) => t.name)).toEqual(["Radar", "Newsletter", "Research"]);
    // a viewer, an account without a role and the part every page holds before the role is known: no word of it
    for (const seen of [menuOf("viewer"), menuOf(null), menuOf("someone"), [...SHARED_MENU]]) expect(JSON.stringify(seen)).not.toMatch(/newsletter|regulatory/i);
    expect(["owner", "viewer", null].map((role) => seesTab("/regulatory/newsletter", role))).toEqual([true, false, false]);
  });

  // the owner's order of 2026-12-28 (PLAN-0016, deviations): the tab now, before the first report; Start and Delete stay in T8
  it("Research's two pages belong to Regulatory, whose third tab is Research — the owner's alone", () => {
    const owner = menuOf("owner");
    expect(["/regulatory/research", "/regulatory/research/7"].map((a) => sectionAt(a, owner)?.name ?? null)).toEqual(["Regulatory", "Regulatory"]);
    expect(MENU.flatMap((s) => s.tabs).filter((t) => /research/i.test(t.name + t.href))).toEqual([
      { href: "/regulatory/research", name: "Research", sees: "owner", why: "page", sources: [] },
    ]);
    // the open tab: on the list and on one report's own page, and not on an address that only begins the same
    const row = tabRow(owner.find((s) => s.name === "Regulatory")!);
    expect(row).toEqual([["/regulatory/radar", "Radar"], ["/regulatory/newsletter", "Newsletter"], ["/regulatory/research", "Research"]]);
    expect(["/regulatory/research", "/regulatory/research/7", "/regulatory/researches", "/regulatory/newsletter/7"].map((a) => currentTab(a, row))).toEqual(["/regulatory/research", "/regulatory/research", null, "/regulatory/newsletter"]);
    // a viewer, an account without a role and the part every page holds before the role is known: no word of it
    for (const seen of [menuOf("viewer"), menuOf(null), menuOf("someone"), [...SHARED_MENU]]) expect(JSON.stringify(seen)).not.toMatch(/research|regulatory/i);
    expect(["owner", "viewer", null, "someone"].map((role) => seesTab("/regulatory/research", role))).toEqual([true, false, false, false]);
    expect(firstTab("/regulatory", "owner"), "the section still opens on the Radar").toBe("/regulatory/radar");
  });
});

describe("who sees what of the menu", () => {
  it("a viewer sees Markets and Economy; a section with no visible tab is dropped; no role sees nothing", () => {
    expect(tabsOf(menuOf("viewer"))).toEqual({ Markets: ["Overview"], Economy: ["Georgia", "United States", "Emerging Markets"] });
    expect(menuOf(null)).toEqual([]);
    expect(menuOf(undefined)).toEqual([]);
    expect(menuOf("someone"), "an unknown role is no role").toEqual([]);
    for (const bare of ["/news", "/regulatory", "/portfolio"]) expect(firstTab(bare, "viewer"), bare).toBeNull();
    expect(firstTab("/markets", "viewer")).toBe("/markets");
    expect(firstTab("/economy", "viewer")).toBe("/economy/georgia");
    expect(["/news", "/regulatory", "/economy"].map((s) => firstTab(s, "owner"))).toEqual(["/news/global", "/regulatory/radar", "/economy/georgia"]);
  });

  // the owner's order of 2026-12-30: a section of its own, the last one, with two tabs, for him alone (PLAN-0017, deviations)
  it("Companies is the owner's alone; a company's own page is under the tab Companies, the older company page under Portfolio", () => {
    const owner = menuOf("owner");
    const at = (address: string) => sectionAt(address, owner)?.name ?? null;
    expect(["/companies", "/companies/MSFT", "/companies/BRK-B", "/companies/compare"].map(at)).toEqual(["Companies", "Companies", "Companies", "Companies"]);
    expect(["/company/MSFT", "/portfolio"].map(at)).toEqual(["Portfolio", "Portfolio"]);
    const row = tabRow(owner.at(-1)!);
    expect(["/companies", "/companies/MSFT", "/companies/compare", "/companiesx", "/company/MSFT"].map((a) => currentTab(a, row))).toEqual(["/companies", "/companies", "/companies/compare", null, null]);
    // the lab of a company lies under Companies and is named by Valuation more exactly: Valuation is the open tab there, and on its own page
    expect(["/companies/valuation", "/companies/MSFT/valuation", "/companies/BRK-B/valuation", "/companies/00000000-0000-4000-8000-0000d0000001/valuation", "/companies/MSFT/valuations", "/companies/MSFT/other"].map((a) => currentTab(a, row))).toEqual(["/companies/valuation", "/companies/valuation", "/companies/valuation", "/companies/valuation", "/companies", "/companies"]);
    expect(MENU.at(-1)!.tabs.map((t) => [t.sees, t.why])).toEqual([["owner", "page"], ["owner", "page"], ["owner", "page"]]);
    // a viewer, an account without a role and the part every page holds before the role is known: no word of it
    for (const seen of [menuOf("viewer"), menuOf(null), menuOf("someone"), [...SHARED_MENU]]) expect(JSON.stringify(seen)).not.toMatch(/compan|compare|valuation/i);
    for (const href of ["/companies", "/companies/compare", "/companies/valuation"]) expect(["owner", "viewer", null].map((role) => seesTab(href, role)), href).toEqual([true, false, false]);
  });

  it("before the role is known: only what both roles see", () => {
    expect(tabsOf([...SHARED_MENU])).toEqual({ Markets: ["Overview"], Economy: ["Georgia", "United States", "Emerging Markets"] });
    const owner = menuOf("owner").flatMap((s) => s.tabs.map(([href]) => href));
    const viewer = menuOf("viewer").flatMap((s) => s.tabs.map(([href]) => href));
    for (const [href] of SHARED_MENU.flatMap((s) => s.tabs)) expect([owner.includes(href), viewer.includes(href)], href).toEqual([true, true]);
  });

  it("a page's own link to a tab is for a reader whose menu has the tab", () => {
    expect(["owner", "viewer", null].map((role) => seesTab("/news/global", role))).toEqual([true, false, false]);
    expect(["owner", "viewer", null].map((role) => seesTab("/economy/georgia", role))).toEqual([true, true, false]);
    expect(seesTab("/nowhere", "owner"), "an address that is no tab").toBe(false);
  });

  it("what is handed on for a role holds the marks and the sources of no entry, and nothing hidden from it", () => {
    const text = JSON.stringify(menuOf("viewer"));
    for (const word of ["Digest", "Weekly", "News", "Radar", "Regulatory", "Newsletter", "Research", "Portfolio", "sees", "sources", "finnhub"]) expect(text, word).not.toContain(word);
  });

  it("a section with one visible tab has no tab row", () => {
    const row = (role: string, name: string) => tabRow(menuOf(role).find((s) => s.name === name)!).map(([, label]) => label);
    expect(row("owner", "Regulatory")).toEqual(["Radar", "Newsletter", "Research"]);
    expect(row("viewer", "Markets")).toEqual([]);
    expect(row("owner", "Markets")).toEqual(["Overview", "Digest", "Weekly"]);
    expect(row("viewer", "Economy")).toEqual(["Georgia", "United States", "Emerging Markets"]);
  });

  it("a copy with News → Georgia shared gives a viewer News with Georgia only, Markets and Economy", () => {
    const copy = MENU.map((s) => ({ ...s, tabs: s.tabs.map((t) => (t.href === "/news/georgia" ? { ...t, sees: "everyone" as const } : t)) }));
    const viewer = menuOf("viewer", copy);
    expect(names(viewer)).toEqual(["News", "Markets", "Economy"]);
    expect(viewer[0].tabs).toEqual([["/news/georgia", "Georgia"]]);
    expect(firstTab("/news", "viewer", copy)).toBe("/news/georgia");
    expect(firstTab("/news", "owner", copy)).toBe("/news/global");
  });
});
