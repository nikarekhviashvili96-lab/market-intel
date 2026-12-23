// SPEC-0018 AC-1818, AC-1821 (unit part) — PLAN-0005 T2: the menu is one list, lib/menu.json, read by the functions of
// lib/menu-list.ts and lib/nav.ts. A section is an entry: a sixth one added to a copy comes out of every function with no code change. Who
// sees a tab is its mark; that the marks agree with the sources' sharing flags is checked on the migrated database
// (tests/db/test_menu_marks.py).
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { COUNTRIES, COUNTRY_TABS } from "@/lib/economy/countries";
import { firstTab, MENU, menuOf, seesTab, SHARED_MENU, type MenuSection } from "@/lib/menu-list";
import { sectionAt, tabRow } from "@/lib/nav";
import { REGIONS } from "@/lib/news-regions";
import { RADAR_IDS } from "@/lib/radar-institutions";

const WEB = path.resolve(__dirname, "..");

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : /\.(tsx?|json)$/.test(e.name) ? [path.join(dir, e.name)] : []));
/** The site's code, read once — outside a test, so that a slow disk does not run into a test's time limit. */
const CODE = ["app", "lib", "components"].flatMap((f) => files(path.join(WEB, f))).map((f) => ({ name: path.relative(WEB, f).replaceAll("\\", "/"), text: readFileSync(f, "utf-8") }));

const names = (menu: readonly { name: string }[]) => menu.map((s) => s.name);
const tabsOf = (menu: ReturnType<typeof menuOf>) => Object.fromEntries(menu.map((s) => [s.name, s.tabs.map(([, name]) => name)]));

describe("the shipped list", () => {
  it("has exactly five sections, in order, with the tabs of step A", () => {
    expect(names(MENU)).toEqual(["Markets", "Economy", "News", "Regulatory", "Portfolio"]);
    expect(menuOf("owner").map((s) => [s.name, s.href, s.tabs])).toEqual([
      ["Markets", "/markets", [["/markets", "Overview"], ["/markets/digest", "Digest"]]],
      ["Economy", "/economy", [["/economy/georgia", "Georgia"], ["/economy/united-states", "United States"]]],
      ["News", "/news", [["/news/global", "Global"], ["/news/ai", "AI"], ["/news/georgia", "Georgia"]]],
      ["Regulatory", "/regulatory", [["/regulatory/radar", "Radar"]]],
      ["Portfolio", "/portfolio", [["/portfolio", "Watchlist"], ["/portfolio/portfolios", "Portfolios"], ["/portfolio/analytics", "Analytics"]]],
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
    const browser = CODE.filter((f) => /^\s*["']use client["']/.test(f.text));
    expect(browser.map((f) => f.name)).toContain("app/components/AppNav.tsx");
    const importers = [...browser, CODE.find((f) => f.name === "lib/nav.ts")!].filter((f) => /from ["'][^"']*\/(menu-list|menu\.json|redirects|first-tab)["']/.test(f.text));
    expect(importers.map((f) => f.name)).toEqual([]);
  });

  it("Economy's tabs are the list of countries, in its order", () => {
    const economy = MENU.find((s) => s.name === "Economy")!;
    expect(economy.tabs.map((t) => [t.href, t.name])).toEqual(COUNTRY_TABS);
    expect(economy.tabs.length).toBe(COUNTRIES.length);
  });

  it("the News tabs and the Radar name the sources their pages read", () => {
    const sources = (href: string) => [...MENU.flatMap((s) => s.tabs).find((t) => t.href === href)!.sources].sort();
    for (const r of REGIONS) {
      // the AI page also reads Finnhub's headlines and keeps those about AI (app/…/page.tsx loadAi)
      const read = r.id === "ai" ? [...r.sources, "finnhub"] : [...r.sources];
      expect(sources(`/news/${r.id}`), r.id).toEqual(read.sort());
    }
    expect(sources("/regulatory/radar")).toEqual([...RADAR_IDS].sort());
  });

  it("a search of app and lib finds no section named Companies", () => {
    expect(CODE.length).toBeGreaterThan(100);
    // the News topic "Companies" (lib/news-category.ts) is a category of headlines, not a section of the site
    const found = CODE.filter((f) => /["'`]\/companies\b/.test(f.text) || (f.name !== "lib/news-category.ts" && /["'`>]Companies["'`<]/.test(f.text)));
    expect(found.map((f) => f.name)).toEqual([]);
    expect(names(MENU)).not.toContain("Companies");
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

  it("the sixth section and its tabs come out of every function with no code change", () => {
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

  it("the newsletter's two pages belong to Regulatory, and the menu has no entry for them (PLAN-0006 T11)", () => {
    const owner = menuOf("owner");
    expect(["/regulatory/newsletter", "/regulatory/newsletter/7"].map((a) => sectionAt(a, owner)?.name ?? null)).toEqual(["Regulatory", "Regulatory"]);
    expect(MENU.flatMap((s) => [s.name, ...s.tabs.flatMap((t) => [t.name, t.href])]).filter((x) => /newsletter/i.test(x))).toEqual([]);
    expect(MENU.find((s) => s.name === "Regulatory")?.tabs.map((t) => t.name)).toEqual(["Radar"]);
  });
});

describe("who sees what of the menu", () => {
  it("a viewer sees Markets and Economy; a section with no visible tab is dropped; no role sees nothing", () => {
    expect(tabsOf(menuOf("viewer"))).toEqual({ Markets: ["Overview"], Economy: ["Georgia", "United States"] });
    expect(menuOf(null)).toEqual([]);
    expect(menuOf(undefined)).toEqual([]);
    expect(menuOf("someone"), "an unknown role is no role").toEqual([]);
    for (const bare of ["/news", "/regulatory", "/portfolio"]) expect(firstTab(bare, "viewer"), bare).toBeNull();
    expect(firstTab("/markets", "viewer")).toBe("/markets");
    expect(firstTab("/economy", "viewer")).toBe("/economy/georgia");
    expect(["/news", "/regulatory", "/economy"].map((s) => firstTab(s, "owner"))).toEqual(["/news/global", "/regulatory/radar", "/economy/georgia"]);
  });

  it("before the role is known: only what both roles see", () => {
    expect(tabsOf([...SHARED_MENU])).toEqual({ Markets: ["Overview"], Economy: ["Georgia", "United States"] });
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
    for (const word of ["Digest", "News", "Radar", "Regulatory", "Portfolio", "sees", "sources", "finnhub"]) expect(text, word).not.toContain(word);
  });

  it("a section with one visible tab has no tab row", () => {
    const row = (role: string, name: string) => tabRow(menuOf(role).find((s) => s.name === name)!).map(([, label]) => label);
    expect(row("owner", "Regulatory")).toEqual([]);
    expect(row("viewer", "Markets")).toEqual([]);
    expect(row("owner", "Markets")).toEqual(["Overview", "Digest"]);
    expect(row("viewer", "Economy")).toEqual(["Georgia", "United States"]);
  });

  it("a copy with News → Georgia shared gives a viewer Markets, Economy and News with Georgia only", () => {
    const copy = MENU.map((s) => ({ ...s, tabs: s.tabs.map((t) => (t.href === "/news/georgia" ? { ...t, sees: "everyone" as const } : t)) }));
    const viewer = menuOf("viewer", copy);
    expect(names(viewer)).toEqual(["Markets", "Economy", "News"]);
    expect(viewer.at(-1)!.tabs).toEqual([["/news/georgia", "Georgia"]]);
    expect(firstTab("/news", "viewer", copy)).toBe("/news/georgia");
    expect(firstTab("/news", "owner", copy)).toBe("/news/global");
  });
});
