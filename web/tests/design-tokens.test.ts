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

// The owner's order of 2026-12-26, HOW point 3: "every other page ..., so that no old look is left", and LOOK: "No thick
// black section lines anywhere. Every block is a card: card fill, 1 px line on all four sides, radius 14, padding 20-22
// px, no shadow." and "One typeface". A scan of every source file of app/ and components/: the old look's class names
// may not come back.
describe("no old look is left in app and components", () => {
  const walk = (dir: string): string[] =>
    readdirSync(join(WEB, dir)).flatMap((n) => {
      const p = join(dir, n);
      return statSync(join(WEB, p)).isDirectory() ? walk(p) : /\.(tsx?|css)$/.test(n) ? [p] : [];
    });
  const files = ["app", "components"].flatMap(walk);
  const slash = (f: string) => f.replace(/\\/g, "/");

  // A shadow that is not the old look, each with its reason:
  // - a focus ring ("focus rings exempt"): the halo a field shows while the keyboard is on it;
  // - a button's own 1 px lift in light (--btn-shadow; none in dark): a control, not a card or a pill — the order's
  //   "no shadow" is said of the card; the look of controls waits for the owner;
  // - a layer that floats over the page and is no block of it: a chart's tooltip and the ticker search's list.
  const FLOATS = new Set(["app/components/DigestTrends.tsx", "components/ui/chart.tsx", "app/portfolio/TickerSearch.tsx"]);
  const shadowAllowed = (file: string, token: string) =>
    /(^|:)shadow-none$/.test(token) || /^focus-visible:shadow-/.test(token) || /(^|:)shadow-[[(](var\()?--btn-shadow\)?[\])]$/.test(token) || FLOATS.has(file);
  // The Radar's "no feed" tile is dashed on purpose: it says "this institution has no feed a script can read", a state
  // of the tile and not the frame of a section.
  const DASHED = new Set(["app/components/RadarFilters.tsx"]);

  /** What the scan finds in one file's text: "<kind>: <token>". */
  const oldLook = (file: string, text: string): string[] => {
    const src = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
    const found: string[] = [];
    for (const token of src.split(/[\s"'`{}(),;]+/)) {
      const name = token.split(":").pop()!;
      if (/^font-serif$/.test(name) || /--font-serif/.test(token)) found.push(`serif: ${token}`);
      if (/^\.?section-title$/.test(name) || /\.section-title\b/.test(token)) found.push(`section-title: ${token}`);
      if (/^border(-[trblxyse])?-([2-9]|\[\d[^\]]*\])$/.test(name) && !/^1px\]?$/.test(name.split("[").pop()!) && !/focus/.test(token)) found.push(`wide border: ${token}`);
      if (name === "border-dashed" && !DASHED.has(file)) found.push(`dashed: ${token}`);
    }
    // a shadow class keeps its bracket or parenthesis value, so it is read from the text itself
    for (const m of src.matchAll(/(?<![\w-])((?:[\w-]+:)*shadow-(?:\[[^\]]*\]|\([^)]*\)|[\w-]+))/g)) {
      if (/^(?:[\w-]+:)*shadow-/.test(m[1]) && !/^--/.test(m[1]) && !shadowAllowed(file, m[1])) found.push(`shadow: ${m[1]}`);
    }
    return found;
  };

  it("scans a real list of files", () => {
    expect(files.length).toBeGreaterThan(150);
    expect(files.map(slash)).toContain("app/globals.css");
    expect(files.map(slash)).toContain("app/components/issues/WeeklyIssueView.tsx");
  });

  it("the scan itself sees each kind of old look, and lets the exempt ones through", () => {
    const seen = (text: string, file = "app/x.tsx") => oldLook(file, text).map((f) => f.split(":")[0]);
    expect(seen('<h1 className="font-serif text-xl">')).toEqual(["serif"]);
    expect(seen('<h2 className="section-title">')).toEqual(["section-title"]);
    expect(seen(".section-title {\n  font-size: 24px;\n}", "app/globals.css")).toEqual(["section-title"]);
    expect(seen('<section className="border-t-2 pt-4">')).toEqual(["wide border"]);
    expect(seen('<div className="border-[3px]">')).toEqual(["wide border"]);
    expect(seen('<div className="dark:border-4">')).toEqual(["wide border"]);
    expect(seen('<section className="border border-dashed">')).toEqual(["dashed"]);
    expect(seen('<div className="rounded-full shadow-xs">')).toEqual(["shadow"]);
    expect(seen('<div className="hover:shadow-[0_1px_2px_var(--rule)]">')).toEqual(["shadow"]);
    expect(seen('<div className="border border-ctl-border border-[var(--rule)] shadow-none focus-visible:shadow-[0_0_0_3px_var(--halo)] focus-visible:border-2">')).toEqual([]);
    expect(seen('<button className="shadow-[var(--btn-shadow)] shadow-(--btn-shadow)">')).toEqual([]);
    expect(seen('<span className="border-dashed">', "app/components/RadarFilters.tsx")).toEqual([]);
  });

  it("no serif class, no section-title, no border wider than 1 px, no dashed frame, no shadow", () => {
    const found = files.flatMap((f) => oldLook(slash(f), read(f)).map((line) => `${slash(f)} — ${line}`));
    expect(found).toEqual([]);
  });

  it("the old page parts are gone: one title, one card, one sources line, one 'no access' card", () => {
    const page = read("app", "components", "Page.tsx");
    for (const name of ["PageHeader", "ChartCard", "TileGrid", "TILE_COLUMNS", "SourcesFooter", "NoAccessBody", "NoAccess"]) {
      expect(page, name).not.toMatch(new RegExp(`export (?:function|const) ${name}\\b`));
    }
    const users = files.filter((f) => /from "@\/app\/components\/Page"|from "\.\/Page"/.test(read(f)));
    for (const f of users) expect(read(f).match(/import \{([^}]*)\} from "(?:@\/app\/components|\.)\/Page"/)?.[1].trim(), slash(f)).toBe("NoData");
  });
});
