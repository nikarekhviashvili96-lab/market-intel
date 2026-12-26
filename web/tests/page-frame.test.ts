// The owner's order of 2026-12-26 (design/OWNER-ORDER-2026-12-26.md, which replaces design/DESIGN.md section 4): the page
// is at most 1200 px wide with 40 px side padding in both themes, 16 px on a phone. The two numbers live once, as the tokens --page-max and --page-pad in globals.css; the header and the page body
// in layout.tsx share one frame built on them, and no page sets a width of its own.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const WEB = join(import.meta.dirname, "..");
const read = (...p: string[]) => readFileSync(join(WEB, ...p), "utf8");

const css = read("app", "globals.css").replace(/\/\*[\s\S]*?\*\//g, "");
const darkAt = css.indexOf('[data-theme="dark"] {');
const light = css.slice(0, darkAt);
const dark = css.slice(darkAt, css.indexOf("}", darkAt));
const token = (block: string, name: string) => block.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1].trim();

describe("the page frame", () => {
  it("the test reads both theme blocks", () => {
    expect(darkAt).toBeGreaterThan(0);
    expect(token(light, "--ctl-h")).toBe("40px");
    expect(token(dark, "--ctl-h")).toBe("36px");
  });

  // The owner's order of 2026-12-26: "Page width 1200, side padding 40, 16 on a phone." and "both themes, same layout".
  it("1200 px wide, 40 px side padding", () => {
    expect(token(light, "--page-max")).toBe("1200px");
    expect(token(light, "--page-pad")).toBe("40px");
  });

  it("dark has the same frame: it sets no width or padding of its own", () => {
    expect(token(dark, "--page-max")).toBeUndefined();
    expect(token(dark, "--page-pad")).toBeUndefined();
    expect(css.match(/--page-max:/g) ?? []).toHaveLength(1);
    expect(css.match(/--page-pad:/g) ?? []).toHaveLength(1);
  });

  it("the header and the page body use the one frame", () => {
    const layout = read("app", "layout.tsx");
    expect(layout).toMatch(/PAGE_FRAME = "[^"]*\bpx-4\b/); // 16 px on a phone
    expect(layout.match(/max-w-\[var\(--page-max\)\]/g) ?? []).toHaveLength(1); // defined once …
    expect(layout.match(/\$\{PAGE_FRAME\}/g) ?? []).toHaveLength(2); // … used by the header and by the page
    expect(layout).toContain("lg:px-[var(--page-pad)]");
  });

  it("no file sets the old 1152 px width or a page width of its own", () => {
    const walk = (dir: string): string[] =>
      readdirSync(join(WEB, dir)).flatMap((n) => {
        const p = join(dir, n);
        return statSync(join(WEB, p)).isDirectory() ? walk(p) : /\.(tsx?|css)$/.test(n) ? [p] : [];
      });
    const files = ["app", "components", "lib"].flatMap(walk);
    expect(files.length).toBeGreaterThan(150);
    const OLD = /max-w-6xl|max-w-7xl|max-w-screen-|\b1152px|\b72rem|--page-max:/;
    const hits = files.filter((f) => f !== join("app", "globals.css") && OLD.test(read(f)));
    expect(hits).toEqual([]);
  });
});
