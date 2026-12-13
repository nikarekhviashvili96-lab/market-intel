// SPEC-0016 AC-1611: every colour in globals.css is a DESIGN.md token, and the layout loads only the five fonts.
// The allow-list is read from design/DESIGN.md itself, plus the one correction (#6E6E73) and the Signal mark's own
// fixed colours.
import { readFileSync } from "node:fs";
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
});
