// @vitest-environment jsdom
// The owner's order of 2027-01-01, point 4 (D-781): in "Where the risk comes from" share of risk and share of value must be easy to
// tell apart in light and dark, with colours the design already has. Measured on the tokens the legend really uses.
import { cleanup, render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import Decomposition from "../app/portfolio/analytics/Decomposition";

afterEach(cleanup);

const css = readFileSync(join(import.meta.dirname, "..", "app", "globals.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const darkAt = css.indexOf('[data-theme="dark"] {');
const THEMES = { light: css.slice(0, darkAt), dark: css.slice(darkAt, css.indexOf("}", darkAt)) };
/** The colour a token stands for in a theme, through the tokens that point to another (those are written once, in light). */
function colour(theme: keyof typeof THEMES, token: string): string {
  const line = new RegExp(`${token}:\\s*([^;]+);`);
  const found = (THEMES[theme].match(line) ?? THEMES.light.match(line))![1].trim();
  const next = found.match(/^var\((--[a-z0-9-]+)\)$/);
  return next ? colour(theme, next[1]) : found;
}
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
function hue(hex: string): number {
  const [r, g, b] = rgb(hex);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  const h = max === r ? (g - b) / d : max === g ? 2 + (b - r) / d : 4 + (r - g) / d;
  return (h * 60 + 360) % 360;
}
const light = (hex: string) =>
  rgb(hex).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a: string, b: string) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);

describe("share of risk and share of value", () => {
  it.each(["light", "dark"] as const)("are two different colours, both clear on the card, in %s", (theme) => {
    const part = { symbol: "VOO", share: 0.6, weight: 0.5, volatility: 0.1, var95: 0.01, var95Usd: 100 };
    const { container } = render(<Decomposition parts={[part]} volatility={0.1} var95={0.01} var95Usd={100} />);
    const legend = [...container.querySelectorAll("li")].map((li) => [li.textContent, li.querySelector("line")!.getAttribute("stroke")!.match(/--[a-z0-9-]+/)![0]] as const);
    expect(legend.map(([label]) => label)).toEqual(["Share of risk", "Share of value"]);
    const [risk, value] = legend.map(([, token]) => colour(theme, token));
    const apart = Math.abs(hue(risk) - hue(value));
    expect(Math.min(apart, 360 - apart), `${risk} and ${value}: degrees on the colour circle`).toBeGreaterThan(90);
    for (const one of [risk, value]) expect(contrast(one, colour(theme, "--panel")), `${one} on the card`).toBeGreaterThanOrEqual(3);
  });
});
