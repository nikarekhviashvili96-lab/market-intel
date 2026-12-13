// SPEC-0016 M-1602 / AC-1602: no page's first-load JavaScript is above 200 KB gzip. Reads the build the webServer step
// has just made (e2e/js-budget.ts). A page that is above the budget today is a KNOWN MISS: it is listed here with the
// size it had when it was recorded, printed on every run, and may not grow; a page that is not listed fails the check
// the moment it crosses 200 KB. The limit itself is never raised. When a known miss gets under the budget, the check
// fails until its line is removed — the list only shrinks.
import { writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { LIMIT_BYTES, routeSizes } from "./js-budget";

const BUILD = path.resolve(__dirname, "../.next");

/** route → first-load bytes (gzip) when recorded, with the reason. Empty is the goal. */
export const KNOWN_MISSES: Record<string, { bytes: number; why: string }> = {};
/** A known miss may wobble by this much between builds before it counts as growth. */
const SLACK_BYTES = 2_000;

test("no page's first-load JavaScript is above 200 KB gzip (M-1602)", () => {
  const sizes = routeSizes(BUILD);
  expect(sizes.length).toBeGreaterThan(10); // a check that saw no pages is no pass
  writeFileSync(path.resolve(__dirname, "../test-results/js-budget.json"), JSON.stringify({ limitBytes: LIMIT_BYTES, sizes }, null, 1));
  const kb = (b: number) => `${(b / 1000).toFixed(1)} KB`;
  const problems: string[] = [];
  for (const { route, bytes } of sizes) {
    const known = KNOWN_MISSES[route];
    if (known) {
      console.log(`KNOWN MISS ${route}: ${kb(bytes)} first-load JS gzip, budget ${kb(LIMIT_BYTES)} — ${known.why}`);
      if (bytes > known.bytes + SLACK_BYTES) problems.push(`${route}: a known miss grew from ${kb(known.bytes)} to ${kb(bytes)}`);
      if (bytes <= LIMIT_BYTES) problems.push(`${route}: now ${kb(bytes)}, under the budget — remove it from KNOWN_MISSES`);
    } else if (bytes > LIMIT_BYTES) {
      problems.push(`${route}: ${kb(bytes)} first-load JS gzip, above the ${kb(LIMIT_BYTES)} budget`);
    }
  }
  for (const route of Object.keys(KNOWN_MISSES)) {
    if (!sizes.some((s) => s.route === route)) problems.push(`${route}: listed as a known miss but not in the build`);
  }
  expect(problems).toEqual([]);
});
