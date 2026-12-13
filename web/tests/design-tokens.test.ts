// SPEC-0016 AC-1611: every colour in globals.css is a DESIGN.md token, and the layout loads only the five fonts.
// The allow-list is read from design/DESIGN.md itself, plus the one correction (#6E6E73) and the Signal mark's own
// fixed colours.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const WEB = join(import.meta.dirname, "..");
const read = (...p: string[]) => readFileSync(join(WEB, ...p), "utf8");

const norm = (c: string) => c.toLowerCase().replace(/\s+/g, "");
const COLOUR = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g;

const MARK_COLOURS = ["#1C1C1C", "#333333", "#555555", "#E0AC79"]; // brand README: tile, edge, grid, signal amber
const CORRECTED = ["#6E6E73"]; // BRIEF.md corrections: light ink-3 and the "Other" slot

describe("design tokens", () => {
  const allowed = new Set([...(read("..", "design", "DESIGN.md").match(COLOUR) ?? []), ...MARK_COLOURS, ...CORRECTED].map(norm));

  it("DESIGN.md yields a real allow-list", () => {
    expect(allowed.has("#131313")).toBe(true);
    expect(allowed.has("rgba(59,92,135,0.08)")).toBe(true);
    expect(allowed.size).toBeGreaterThan(60);
  });

  it("globals.css holds no colour outside it", () => {
    const css = read("app", "globals.css").replace(/\/\*[\s\S]*?\*\//g, ""); // comments are prose
    const found = css.match(COLOUR) ?? [];
    expect(found.length).toBeGreaterThan(60);
    expect(found.filter((c) => !allowed.has(norm(c)))).toEqual([]);
  });

  it("light ink-3 is the corrected #6E6E73", () => {
    expect(read("app", "globals.css")).toMatch(/--ink-3:\s*#6e6e73/i);
  });

  it("layout.tsx imports exactly the five fonts", () => {
    const layout = read("app", "layout.tsx");
    const m = layout.match(/import \{([^}]*)\} from "next\/font\/google"/);
    expect(m).not.toBeNull();
    const names = m![1].split(",").map((s) => s.trim()).filter(Boolean).sort();
    expect(names).toEqual(["Newsreader", "Noto_Sans_Georgian", "Noto_Serif_Georgian", "Red_Hat_Mono", "Schibsted_Grotesk"]);
    expect(layout).not.toMatch(/IBM_Plex|Source_Serif|Inter\b|Geist|Roboto/);
  });

  // SPEC-0016 REQ-1618: no colour literal and no Tailwind palette colour anywhere in app/, components/ or lib/; every colour
  // comes from a token. Allowed: globals.css (the tokens), the Signal mark (its own fixed brand colours) and the manifest
  // (the browser reads its colours as literals, so they are the light theme's).
  describe("no colour outside the tokens in app, components and lib", () => {
    const walk = (dir: string): string[] =>
      readdirSync(join(WEB, dir)).flatMap((n) => {
        const p = join(dir, n);
        return statSync(join(WEB, p)).isDirectory() ? walk(p) : /\.tsx?$/.test(n) ? [p] : [];
      });
    const ALLOWED = new Set([join("app", "globals.css"), join("app", "components", "SignalMark.tsx"), join("app", "manifest.ts")]);
    const files = ["app", "components", "lib"].flatMap(walk).filter((f) => !ALLOWED.has(f));
    const PALETTE =
      /\b(?:text|bg|border|ring|fill|stroke|from|to|via|divide|outline|decoration|shadow|accent|caret|placeholder)-(?:slate|gray|grey|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)(?:-\d{2,3})?(?:\/\d+)?(?![\w-])/g;
    const OTHER = /\b(?:hsl|hsla|oklch|oklab|lab|lch|hwb)\(/g;

    it("scans a real list of files", () => {
      expect(files.length).toBeGreaterThan(150);
      expect(files).toContain(join("app", "portfolio", "portfolios", "Allocation.tsx"));
      expect(files).toContain(join("lib", "wm", "analytics.ts"));
    });

    it("the manifest holds only the light theme's page colour", () => {
      const found = (read("app", "manifest.ts").match(COLOUR) ?? []).map(norm);
      expect(found.length).toBeGreaterThan(0);
      for (const c of found) expect(c).toBe("#f6f6f4");
    });

    it.each(files)("%s", (file) => {
      const src = read(file).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
      expect(src.match(COLOUR) ?? [], "colour literals").toEqual([]);
      expect(src.match(PALETTE) ?? [], "palette classes").toEqual([]);
      expect(src.match(OTHER) ?? [], "other colour functions").toEqual([]);
    });
  });

  // REQ-1618: the portfolio chart colours are the five allocation slots, then Other.
  it("a ticker past the fifth slot is Other", async () => {
    const { colorAt, OTHER_COLOR } = await import("../app/portfolio/portfolios/colors");
    expect([0, 1, 2, 3, 4].map(colorAt)).toEqual(["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"]);
    for (const i of [5, 6, 7, 20, -1]) expect(colorAt(i)).toBe(OTHER_COLOR);
  });
});
