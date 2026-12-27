// Pictures and measurements for the eye (D-697; PLAN-0014 T8), taken only on request — LEFTOVERS=1 — against the
// production build and the fake Supabase (sample data, never the live site). Nothing here is a check of the site:
//   1. pictures of the block "What is happening" on a country page: Kazakhstan with a stored text, Uzbekistan with
//      the note that figures have changed, Armenia before the first Generate, and Kazakhstan as a viewer (no block) —
//      375 and 1440 px, light and dark — into test-results/leftovers/analysis-block/
//   2. the height of every kind of control at 1440 and 375 px — test-results/leftovers/control-heights.json
//   3. each main page's height with its skeleton and with its data — test-results/leftovers/skeleton-heights.json
//
//   LEFTOVERS=1 ./node_modules/.bin/playwright test design-leftovers-shots
import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { FAKE_URL, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const OUT = "test-results/leftovers";
const DEMO = "00000000-0000-4000-8000-0000000000d1";
const WIDTHS = [375, 1440] as const;
const IDLE = { remaining: 9, nextAt: null, reason: "ok", phase: null };

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}
const post = (path: string) => fetch(`${FAKE_URL}${path}`, { method: "POST" });

test.skip(!process.env.LEFTOVERS, "pictures and measurements are taken on request: LEFTOVERS=1");
test.describe.configure({ mode: "serial" });

for (const width of WIDTHS) {
  for (const theme of ["light", "dark"] as const) {
    test(`the analysis block ${width} ${theme}`, async ({ browser }) => {
      test.setTimeout(300_000);
      mkdirSync(`${OUT}/analysis-block`, { recursive: true });
      const context = await browser.newContext({ viewport: { width, height: width === 375 ? 812 : 900 } });
      await context.addInitScript((t) => localStorage.setItem("theme", t), theme);
      const page = await context.newPage();
      // the Generate control's state, answered in place of the site's route (which would ask GitHub)
      await page.route("**/api/economy/analysis**", (route) => (route.request().method() === "GET" ? route.fulfill({ json: IDLE }) : route.fulfill({ status: 405, json: {} })));
      await post("/__fake/economy?emerging=1&analysis=pictures");
      try {
        await logIn(page);
        const shoot = async (name: string, path: string, block: boolean) => {
          await page.goto(path, { waitUntil: "load" });
          await expect(page.locator('main [data-block="key"]')).toBeVisible({ timeout: 30_000 });
          await expect(page.getByTestId("skeleton")).toHaveCount(0, { timeout: 30_000 });
          await page.waitForLoadState("networkidle");
          await page.evaluate(() => document.fonts.ready);
          await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
          const analysis = page.locator('main [data-block="analysis"]');
          if (block) {
            await expect(analysis.getByTestId("generate")).toBeVisible({ timeout: 30_000 });
            await analysis.screenshot({ path: `${OUT}/analysis-block/${name}-block-${width}-${theme}.png` });
          } else await expect(analysis).toHaveCount(0);
          // the picture of the block scrolled the page: back to the top, so that the header is drawn where it stands
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.screenshot({ path: `${OUT}/analysis-block/${name}-${width}-${theme}.png`, fullPage: true });
          expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${name}: no sideways scroll`).toBeLessThanOrEqual(0);
        };
        await shoot("kazakhstan-text", "/economy/kazakhstan", true);
        await expect(page.locator('main [data-block="analysis"]')).not.toContainText("Figures have changed");
        await shoot("uzbekistan-figures-changed", "/economy/uzbekistan", true);
        await expect(page.locator('main [data-block="analysis"]')).toContainText("Figures have changed since this was written");
        await shoot("armenia-no-text-yet", "/economy/armenia", true);
        await expect(page.getByTestId("analysis-none")).toBeVisible();
        await post("/__fake/today?role=viewer");
        await shoot("kazakhstan-viewer", "/economy/kazakhstan", false);
      } finally {
        await post("/__fake/today?role=owner");
        await post("/__fake/economy");
        await context.close();
      }
    });
  }
}

// ---- the United States page, as it is, for the same folder (PLAN-0014 T8): the page whole, and its block "What is
// happening" when the page has one — test-results/leftovers/analysis-block/united-states-… and a line in
// united-states.json that says whether the block was there ----
for (const width of WIDTHS) {
  for (const theme of ["light", "dark"] as const) {
    test(`the United States page ${width} ${theme}`, async ({ browser }) => {
      test.setTimeout(300_000);
      mkdirSync(`${OUT}/analysis-block`, { recursive: true });
      const context = await browser.newContext({ viewport: { width, height: width === 375 ? 812 : 900 } });
      await context.addInitScript((t) => localStorage.setItem("theme", t), theme);
      const page = await context.newPage();
      await page.route("**/api/economy/analysis**", (route) => (route.request().method() === "GET" ? route.fulfill({ json: IDLE }) : route.fulfill({ status: 405, json: {} })));
      await post("/__fake/economy?us=1&emerging=1&analysis=pictures");
      try {
        await logIn(page);
        await page.goto("/economy/united-states", { waitUntil: "load" });
        await expect(page.locator('section[aria-label="Payrolls and unemployment"]')).toBeVisible({ timeout: 30_000 });
        await expect(page.getByTestId("skeleton")).toHaveCount(0, { timeout: 30_000 });
        await page.waitForLoadState("networkidle");
        await page.evaluate(() => document.fonts.ready);
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        const analysis = page.locator('main [data-block="analysis"]');
        const blocks = await analysis.count();
        if (blocks) await analysis.first().screenshot({ path: `${OUT}/analysis-block/united-states-block-${width}-${theme}.png` });
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: `${OUT}/analysis-block/united-states-${width}-${theme}.png`, fullPage: true });
        writeFileSync(`${OUT}/united-states.json`, JSON.stringify({ analysisBlocks: blocks, blockText: blocks ? (await analysis.first().innerText()).slice(0, 400) : null }, null, 2));
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "no sideways scroll").toBeLessThanOrEqual(0);
      } finally {
        await post("/__fake/economy");
        await context.close();
      }
    });
  }
}

// ---- the heights of the controls: measured, nothing changed (the owner decides) ----
const CONTROL_PAGES = ["/", "/markets", "/economy/georgia", "/news/global", "/regulatory/radar", "/regulatory/newsletter", "/portfolio", "/portfolio/portfolios", `/portfolio/analytics?p=${DEMO}`, `/portfolio/analytics?p=${DEMO}&tab=scenarios`, `/portfolio/analytics?p=${DEMO}&tab=planning`, "/series/DGS10", "/company/MSFT", "/account/password"];

test("the heights of the controls at 1440 and 375 px", async ({ browser }) => {
  test.setTimeout(600_000);
  mkdirSync(OUT, { recursive: true });
  const result: Record<string, Record<string, { count: number; min: number; max: number; smallest: string; heights: Record<string, number> }>> = {};
  const under: Record<string, string[]> = {};
  for (const width of WIDTHS) {
    const context = await browser.newContext({ viewport: { width, height: width === 375 ? 812 : 900 } });
    const page = await context.newPage();
    await logIn(page);
    const kinds: (typeof result)[string] = {};
    const small: string[] = [];
    for (const path of CONTROL_PAGES) {
      await page.goto(path, { waitUntil: "load" });
      await expect(page.getByTestId("skeleton")).toHaveCount(0, { timeout: 60_000 });
      await page.waitForLoadState("networkidle");
      const found = await page.evaluate(() => {
        const out: { kind: string; height: number; text: string }[] = [];
        const kindOf = (el: Element): string | null => {
          const tag = el.tagName;
          const type = (el.getAttribute("type") ?? "").toLowerCase();
          if (tag === "INPUT") return ["hidden", "range", "checkbox", "radio", "file"].includes(type) ? null : "input";
          if (tag === "SELECT") return "select";
          if (tag === "TEXTAREA") return "input";
          if (el.hasAttribute("data-pill-arrow")) return null;
          const nav = el.closest("nav");
          const name = nav?.getAttribute("aria-label") ?? "";
          if (nav && name === "Sections") return "menu item";
          if (nav && name === "Account") return "footer link";
          if (nav) return `tab (${name || "unnamed row"})`;
          if (el.closest("[data-pill-row]")) return "chip";
          if (tag === "BUTTON") return "button";
          return tag === "A" && el.closest("main") ? "link in the page" : null;
        };
        for (const el of document.querySelectorAll("a, button, input, select, textarea")) {
          const kind = kindOf(el);
          const box = el.getBoundingClientRect();
          if (!kind || box.width === 0 || box.height === 0 || getComputedStyle(el).visibility === "hidden") continue;
          out.push({ kind, height: Math.round(box.height * 10) / 10, text: (el.getAttribute("aria-label") ?? el.textContent ?? el.getAttribute("name") ?? "").trim().slice(0, 40) });
        }
        return out;
      });
      for (const f of found) {
        if (f.height < 44) small.push(`${f.kind} · ${f.height} px · ${f.text || "(no text)"} · ${path.split("?")[0]}${path.includes("tab=") ? ` (${path.split("tab=")[1]})` : ""}`);
        const k =(kinds[f.kind] ??= { count: 0, min: Infinity, max: 0, smallest: "", heights: {} });
        k.count++;
        k.heights[String(f.height)] = (k.heights[String(f.height)] ?? 0) + 1;
        if (f.height < k.min) {
          k.min = f.height;
          k.smallest = `${f.text} (${path.split("?")[0]})`;
        }
        if (f.height > k.max) k.max = f.height;
      }
    }
    result[String(width)] = kinds;
    under[String(width)] = [...new Set(small)].sort();
    await context.close();
  }
  writeFileSync(`${OUT}/control-heights.json`, JSON.stringify({ kinds: result, under44: under }, null, 2));
});

// ---- each main page's height with its skeleton and with its data (e2e/skeleton.spec.ts is the judge of the rule) ----
const SKELETON_PAGES: [string, string][] = [
  ["/", '[data-testid="today-footer"]'],
  ["/markets", '[data-testid="tile"]'],
  ["/economy/united-states", 'section[aria-label="Payrolls and unemployment"]'],
  ["/economy/georgia", '[data-testid="tile"]'],
  ["/news/global", '[data-testid="news-donut"]'],
  ["/regulatory/radar", '[data-testid="radar-count"]'],
  ["/markets/digest", '[data-testid="digest-full"]'],
  ["/portfolio", '[data-testid="watchlist"]'],
  ["/portfolio/portfolios", '[data-testid="holdings"]'],
  [`/portfolio/analytics?p=${DEMO}`, '[data-testid="kpi-strip"]'],
  [`/portfolio/analytics/factsheet?p=${DEMO}`, '[data-testid="factsheet"]'],
  ["/series/DGS10", '[data-testid="series-chart"]'],
  ["/company/MSFT", '[data-testid="company-header"]'],
];

test("each main page's height with its skeleton and with its data", async ({ browser }) => {
  test.setTimeout(600_000);
  mkdirSync(OUT, { recursive: true });
  const result: Record<string, Record<string, unknown>[]> = {};
  try {
    for (const width of WIDTHS) {
      const context = await browser.newContext({ viewport: { width, height: width === 375 ? 812 : 900 } });
      const page = await context.newPage();
      await logIn(page);
      await post("/__fake/latency?ms=1200");
      const rows: Record<string, unknown>[] = [];
      for (const [path, ready] of SKELETON_PAGES) {
        await page.goto(path, { waitUntil: "commit" });
        await expect(page.getByTestId("skeleton").first()).toBeVisible({ timeout: 20_000 });
        const measure = () =>
          page.evaluate(() => ({
            main: Math.round(document.querySelector("main")?.getBoundingClientRect().height ?? 0),
            skeletons: [...document.querySelectorAll('[data-testid="skeleton"]')].map((s) => `${s.getAttribute("aria-label")}: ${Math.round(s.getBoundingClientRect().height)}`),
          }));
        const first = await measure();
        await expect(page.locator(ready).first()).toBeVisible({ timeout: 60_000 });
        await expect(page.getByTestId("skeleton")).toHaveCount(0, { timeout: 60_000 });
        await page.waitForLoadState("networkidle");
        const loaded = await measure();
        rows.push({ path: path.split("?")[0], withSkeleton: first.main, withData: loaded.main, difference: loaded.main - first.main, skeletons: first.skeletons });
      }
      result[String(width)] = rows;
      await context.close();
    }
  } finally {
    await post("/__fake/latency");
  }
  writeFileSync(`${OUT}/skeleton-heights.json`, JSON.stringify(result, null, 2));
});
