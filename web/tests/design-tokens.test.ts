// SPEC-0016 AC-1611: every colour in globals.css is a design token, and the layout loads only the site's fonts.
// The allow-list is read from design/DESIGN.md and from the owner's order of 2026-12-26 that replaces it where they
// differ (design/OWNER-ORDER-2026-12-26.md, with its list of derived shades), plus the one correction (#6E6E73, which
// stays as the allocation's "Other" slot) and the Signal mark's own fixed colours.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const WEB = join(import.meta.dirname, "..");
const read = (...p: string[]) => readFileSync(join(WEB, ...p), "utf8");

const norm = (c: string) => c.toLowerCase().replace(/\s+/g, "");
const COLOUR = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g;

const MARK_COLOURS = ["#1C1C1C", "#333333", "#555555", "#E0AC79"]; // brand README: tile, edge, grid, signal amber
const CORRECTED = ["#6E6E73"]; // BRIEF.md corrections: light ink-3 and the "Other" slot

// The owner's order of 2026-12-26 (design/OWNER-ORDER-2026-12-26.md) "replaces the rules of design/DESIGN.md ... where
// they differ": its colours, word for word, are what the tokens must hold. [token, light, dark].
const ORDER: [string, string, string][] = [
  ["--bg", "#F4F5F7", "#121315"], // page
  ["--panel", "#FFFFFF", "#1B1D20"], // card
  ["--rule", "#E3E6EB", "#2E3136"], // line
  ["--hover", "#F0F2F5", "#222529"], // soft fill
  ["--ink", "#15181E", "#ECEDEF"],
  ["--ink-2", "#525966", "#B0B4BB"],
  ["--ink-3", "#666D7A", "#8F949D"],
  ["--accent", "#2B5A9E", "#E0AC79"],
  ["--on-accent", "#FFFFFF", "#141414"],
  ["--up", "#1A6B40", "#74C695"],
  ["--up-fill", "#E5F3EB", "#1D3327"],
  ["--down", "#A23D2F", "#E59A8D"],
  ["--down-text", "#A23D2F", "#E59A8D"],
  ["--down-fill", "#FAEAE7", "#3A2320"],
  ["--line-a", "#2B5A9E", "#8FB4DC"], // the three chart lines
  ["--line-b", "#C08A3E", "#E0AC79"],
  ["--line-c", "#8A93A3", "#8A93A3"],
];
// "Allocation colours stay."
const ALLOCATION: [string, string, string][] = [
  ["--cat-1", "#426d91", "#5f8bb1"],
  ["--cat-2", "#c1b176", "#ab9b61"],
  ["--cat-3", "#415277", "#516389"],
  ["--cat-4", "#8eb086", "#85a67d"],
  ["--cat-5", "#287070", "#287070"],
];

/** WCAG relative luminance and contrast of two #rrggbb colours. */
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

describe("design tokens", () => {
  const sources = read("..", "design", "DESIGN.md") + read("..", "design", "OWNER-ORDER-2026-12-26.md");
  const allowed = new Set([...(sources.match(COLOUR) ?? []), ...MARK_COLOURS, ...CORRECTED].map(norm));

  it("DESIGN.md and the owner's order yield a real allow-list", () => {
    expect(allowed.has("#131313")).toBe(true);
    expect(allowed.has("rgba(59,92,135,0.08)")).toBe(true);
    expect(allowed.has("#f4f5f7")).toBe(true);
    expect(allowed.size).toBeGreaterThan(60);
  });

  describe("the tokens hold the owner's order of 2026-12-26, in both themes", () => {
    const css = read("app", "globals.css").replace(/\/\*[\s\S]*?\*\//g, "");
    const darkAt = css.indexOf('[data-theme="dark"] {');
    const themes = { light: css.slice(0, darkAt), dark: css.slice(darkAt, css.indexOf("}", darkAt)) };
    const token = (theme: "light" | "dark", name: string) => themes[theme].match(new RegExp(`${name}:\\s*([^;]+);`))?.[1].trim().toLowerCase();

    it.each([...ORDER, ...ALLOCATION])("%s", (name, light, dark) => {
      expect(token("light", name), "light").toBe(light.toLowerCase());
      expect(token("dark", name), "dark").toBe(dark.toLowerCase());
    });

    it("the order's text pairs reach 4.5:1 as the tokens stand", () => {
      const low: string[] = [];
      for (const theme of ["light", "dark"] as const) {
        const t = (name: string) => token(theme, name)!;
        const pairs: [string, string][] = [["--on-accent", "--accent"], ["--up", "--up-fill"], ["--down", "--down-fill"]];
        for (const text of ["--ink", "--ink-2", "--ink-3", "--accent", "--up", "--down"]) for (const ground of ["--bg", "--panel", "--hover"]) pairs.push([text, ground]);
        for (const [text, ground] of pairs) {
          const ratio = contrast(t(text), t(ground));
          if (ratio < 4.5) low.push(`${theme}: ${text} on ${ground} = ${ratio.toFixed(2)}`);
        }
      }
      expect(low).toEqual([]);
    });

    // review C6 of pull request 2: a chart line is a graphic, 3:1 against the card it is drawn on (WCAG 1.4.11). The
    // comparison chart's fourth line has a token of its own, so that the allocation colour it started from "stays".
    it("the comparison chart's four lines reach 3:1 on the card, in both themes", () => {
      const low: string[] = [];
      for (const theme of ["light", "dark"] as const) {
        for (const line of ["--line-a", "--line-b", "--line-c", "--line-d"]) {
          const value = token(theme, line);
          expect(value, `${theme} ${line}`).toMatch(/^#[0-9a-f]{6}$/);
          const ratio = contrast(value!, token(theme, "--panel")!);
          if (ratio < 3) low.push(`${theme}: ${line} on --panel = ${ratio.toFixed(2)}`);
        }
      }
      expect(low).toEqual([]);
      expect(token("light", "--line-d")).toBe("#287070"); // the allocation's own shade, where it is dark enough
      expect(read("app", "components", "CompareChart.tsx")).toContain("var(--line-d)");
      expect(read("app", "components", "CompareChart.tsx")).not.toContain("--cat-");
    });

    it("no black section line: the strong rule is the line, and no heading carries a thick one", () => {
      expect(token("light", "--rule-strong")).toBe("var(--rule)");
      expect(token("dark", "--rule-strong")).toBe("var(--rule)");
      expect(css).not.toMatch(/border(?:-top|-bottom)?:\s*[2-9]px/);
    });

    // review C1 of pull request 1: "Page title 28/700, card title 16/600, big figure 30/600, body 14, meta 12.
    // Headline of Today's main story 34/700."
    it.each([
      ["type-page-title", "28px", "700"],
      ["type-card-title", "16px", "600"],
      ["type-figure", "30px", "600"],
      ["type-body", "14px", undefined],
      ["type-meta", "12px", undefined],
      ["type-headline", "34px", "700"],
    ] as const)("the type scale: %s is %s / %s", (name, size, weight) => {
      const rule = css.match(new RegExp(`@utility ${name} \\{([^}]*)\\}`))?.[1] ?? "";
      expect(rule.match(/font-size:\s*([^;]+);/)?.[1].trim()).toBe(size);
      expect(rule.match(/font-weight:\s*([^;]+);/)?.[1].trim()).toBe(weight);
    });

    it("the card: radius 14, padding 20 to 22 px, 16 px between cards", () => {
      expect(css).toMatch(/--radius-panel:\s*14px/);
      expect(token("light", "--card-pad")).toBe("20px");
      expect(token("light", "--card-pad-wide")).toBe("22px");
      expect(token("light", "--card-gap")).toBe("16px");
    });
  });

  it("globals.css holds no colour outside it", () => {
    const css = read("app", "globals.css").replace(/\/\*[\s\S]*?\*\//g, ""); // comments are prose
    const found = css.match(COLOUR) ?? [];
    expect(found.length).toBeGreaterThan(60);
    expect(found.filter((c) => !allowed.has(norm(c)))).toEqual([]);
  });

  // "One typeface: Schibsted Grotesk for everything. Newsreader goes out of the site and is no longer loaded. Red Hat
  // Mono stays for numbers inside dark tables only." Noto Sans Georgian carries the Georgian letters Schibsted lacks.
  it("no serif anywhere: no serif stack, and headings use the one typeface in both themes", () => {
    const css = read("app", "globals.css").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(css).not.toMatch(/newsreader|noto-serif|stack-serif|Georgia, serif/i);
    expect(css.match(/--font-heading:\s*var\(--stack-sans\)/g) ?? []).toHaveLength(css.match(/--font-heading:/g)!.length);
    expect(css.match(/var\(--stack-mono\)/g) ?? [], "mono: the font-mono name and the dark tables' numbers only").toHaveLength(2);
    expect(css).toMatch(/\[data-theme="dark"\] table td:is\([^)]*\)\s*\{\s*font-family: var\(--stack-mono\)/);
  });

  it("layout.tsx imports exactly the three fonts", () => {
    const layout = read("app", "layout.tsx");
    const m = layout.match(/import \{([^}]*)\} from "next\/font\/google"/);
    expect(m).not.toBeNull();
    const names = m![1].split(",").map((s) => s.trim()).filter(Boolean).sort();
    expect(names).toEqual(["Noto_Sans_Georgian", "Red_Hat_Mono", "Schibsted_Grotesk"]);
    expect(layout).not.toMatch(/Newsreader|Noto_Serif|IBM_Plex|Source_Serif|Inter\b|Geist|Roboto/);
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
      for (const c of found) expect(c).toBe("#f4f5f7"); // the order's light page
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
