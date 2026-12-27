// One look over the whole site in the new design (D-714; the owner's order of 2026-12-26, design/OWNER-ORDER-2026-12-26.md),
// taken only on request — LOOK=1 — against the production build and the fake Supabase (sample data, never the live site).
// Nothing here is a check of the site: it draws every page the sample data shows (the page list of
// e2e/tap-targets.spec.ts: the owner's pages, a viewer's pages and the login page) at 375 and 1440 px, light and dark,
// full page, and writes beside the pictures what code sees more surely than the eye:
//   - sideways scroll of the page (scrollWidth against clientWidth)
//   - text cut by its box (hidden overflow, an ellipsis or a line clamp, with more text than the box shows)
//   - a figure that stands more than once on a page
//   - leftovers of the old look: a typeface that is not Schibsted Grotesk or Red Hat Mono, a line thicker than 1 px
//
// The pages are taken in groups, a few per run (the laptop is short of memory):
//   LOOK=1 LOOK_OUT=<folder outside test-results> ./node_modules/.bin/playwright test design-look-shots -g "group A"
// Pictures and measure-<group>.json go to LOOK_OUT (test-results/design-look without it; the next run wipes test-results).
import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { FAKE_URL, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const OUT = process.env.LOOK_OUT || "test-results/design-look";
const DEMO = "00000000-0000-4000-8000-0000000000d1";
const ANALYTICS = `/portfolio/analytics?p=${DEMO}`;
const WIDTHS = [375, 1440] as const;
const IDLE = { remaining: 9, nextAt: null, reason: "ok", phase: null };

type Who = "guest" | "owner" | "viewer";
const GROUPS: Record<string, [Who, string, string][]> = {
  A: [
    ["guest", "login", "/login"],
    ["owner", "account-password", "/account/password"],
    ["owner", "today", "/"],
    ["owner", "markets", "/markets"],
    ["owner", "digest", "/markets/digest"],
    ["owner", "weekly", "/markets/weekly"],
  ],
  B: [
    ["owner", "economy-united-states", "/economy/united-states"],
    ["owner", "economy-georgia", "/economy/georgia"],
    ["owner", "economy-kazakhstan", "/economy/kazakhstan"],
    ["owner", "series-dgs10", "/series/DGS10"],
    ["owner", "company-msft", "/company/MSFT"],
    ["owner", "company-bgeo", "/company/BGEO.L"],
  ],
  C: [
    ["owner", "news-global", "/news/global"],
    ["owner", "news-georgia", "/news/georgia"],
    ["owner", "news-ai", "/news/ai"],
    ["owner", "radar", "/regulatory/radar"],
    ["owner", "newsletter", "/regulatory/newsletter"],
    ["owner", "research", "/regulatory/research"],
  ],
  D: [
    ["owner", "portfolio", "/portfolio"],
    ["owner", "portfolios", "/portfolio/portfolios"],
    ["owner", "portfolios-lots", "/portfolio/portfolios?lots=MSFT"],
    ["owner", "analytics", ANALYTICS],
    ["owner", "analytics-performance", `${ANALYTICS}&tab=performance`],
    ["owner", "analytics-risk", `${ANALYTICS}&tab=risk`],
  ],
  E: [
    ["owner", "analytics-exposures", `${ANALYTICS}&tab=exposures`],
    ["owner", "analytics-scenarios", `${ANALYTICS}&tab=scenarios`],
    ["owner", "analytics-planning", `${ANALYTICS}&tab=planning`],
    ["owner", "factsheet", `/portfolio/analytics/factsheet?p=${DEMO}`],
  ],
  F: [
    ["viewer", "today", "/"],
    ["viewer", "markets", "/markets"],
    ["viewer", "digest", "/markets/digest"],
    ["viewer", "economy-georgia", "/economy/georgia"],
    ["viewer", "economy-kazakhstan", "/economy/kazakhstan"],
    ["viewer", "news-global", "/news/global"],
    ["viewer", "radar", "/regulatory/radar"],
    ["viewer", "newsletter", "/regulatory/newsletter"],
    ["viewer", "portfolio", "/portfolio"],
    ["viewer", "series-dgs10", "/series/DGS10"],
  ],
};

type Measured = { tableFigure: string | null; sideways: number; cut: string[]; twice: string[]; typefaces: string[]; thickLines: string[] };

/** Runs in the page. */
function measure(): Measured {
  const root = document.querySelector("main") ?? document.body;
  const shown = (el: Element) => {
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return box.width > 1 && box.height > 1 && style.visibility !== "hidden" && style.display !== "none" && !el.closest('[aria-hidden="true"], [inert]') && (el as HTMLElement).checkVisibility();
  };
  const label = (el: Element) => `<${el.tagName.toLowerCase()}> "${(el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 60)}" .${String(el.getAttribute("class") ?? "").slice(0, 90)}`;
  const ownText = (el: Element) => [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim().length > 0);

  const cut: string[] = [];
  const typefaces = new Map<string, number>();
  const thick: string[] = [];
  for (const el of document.body.querySelectorAll<HTMLElement>("*")) {
    if (!shown(el)) continue;
    const style = getComputedStyle(el);
    if (ownText(el)) {
      const face = style.fontFamily.split(",")[0].replace(/["']/g, "").trim();
      typefaces.set(face, (typefaces.get(face) ?? 0) + 1);
      const hidesX = ["hidden", "clip"].includes(style.overflowX) || style.textOverflow === "ellipsis";
      const clamped = style.webkitLineClamp !== "none" && style.webkitLineClamp !== "";
      if (hidesX && el.scrollWidth > el.clientWidth + 1) cut.push(`${label(el)} — ${el.scrollWidth} px of text in ${el.clientWidth} px`);
      else if (clamped && el.scrollHeight > el.clientHeight + 1) cut.push(`${label(el)} — clamped to ${style.webkitLineClamp} lines, ${el.scrollHeight} px of text in ${el.clientHeight} px`);
    }
    if (el.tagName !== "svg" && !el.closest("svg")) {
      for (const side of ["Top", "Bottom", "Left", "Right"] as const) {
        const width = parseFloat(style[`border${side}Width`]);
        if (width >= 2 && style[`border${side}Style`] !== "none") {
          thick.push(`${label(el)} — ${side.toLowerCase()} line ${width} px ${style[`border${side}Color`]}`);
          break;
        }
      }
    }
  }

  // a figure that stands more than once: every number of three digits or more in the page's own part (not a year)
  const seen = new Map<string, string[]>();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!parent || parent.closest("svg, script, style") || !shown(parent)) continue;
    for (const match of (node.textContent ?? "").matchAll(/[-+−]?[$€£₾]?\d[\d,.]*\d\s?%?/g)) {
      const figure = match[0].trim();
      if (figure.replace(/\D/g, "").length < 3 || /^(19|20)\d\d$/.test(figure)) continue;
      const where = (parent.closest("section, article, li, tr, [data-block]") ?? parent).textContent ?? "";
      seen.set(figure, [...(seen.get(figure) ?? []), where.replace(/\s+/g, " ").trim().slice(0, 70)]);
    }
  }
  const twice = [...seen.entries()].filter(([, places]) => places.length > 1).map(([figure, places]) => `${figure} × ${places.length}: ${[...new Set(places)].slice(0, 3).join(" | ")}`);

  // how the first figure of a table is set: its typeface and whether its figures are tabular
  const cell = [...document.querySelectorAll<HTMLElement>("table td")].find((td) => shown(td) && /\d/.test(td.textContent ?? ""));
  const cellStyle = cell ? getComputedStyle(cell) : null;

  return {
    tableFigure: cellStyle ? `${cellStyle.fontFamily.split(",")[0].replace(/["']/g, "").trim()} · ${cellStyle.fontVariantNumeric}` : null,
    sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    cut: [...new Set(cut)].slice(0, 40),
    twice: twice.slice(0, 40),
    typefaces: [...typefaces.entries()].map(([face, count]) => `${face}: ${count}`),
    thickLines: [...new Set(thick)].slice(0, 20),
  };
}

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}
const post = (path: string) => fetch(`${FAKE_URL}${path}`, { method: "POST" });

test.skip(!process.env.LOOK, "pictures and measurements are taken on request: LOOK=1");
test.describe.configure({ mode: "serial" });

// LOOK_ONLY=owner-today,viewer-newsletter draws only the pages named (a repair's "after" pictures)
const ONLY = (process.env.LOOK_ONLY ?? "").split(",").filter(Boolean);

for (const [group, all] of Object.entries(GROUPS)) {
  const pages = ONLY.length ? all.filter(([as, name]) => ONLY.includes(`${as}-${name}`)) : all;
  if (!pages.length) continue;
  test(`the look of the whole site, group ${group}`, async ({ browser }) => {
    test.setTimeout(590_000);
    mkdirSync(OUT, { recursive: true });
    const result: Record<string, Measured | { error: string }> = {};
    // the United States page and the countries of the emerging-markets group have their sample data only on request
    await post("/__fake/economy?us=1&emerging=1");
    const who = pages[0][0] === "guest" ? "owner" : pages[0][0];
    await post(`/__fake/today?role=${who}`);
    try {
      for (const width of WIDTHS) {
        for (const theme of ["light", "dark"] as const) {
          const context = await browser.newContext({ viewport: { width, height: width === 375 ? 812 : 900 } });
          await context.addInitScript((t) => localStorage.setItem("theme", t), theme);
          const page = await context.newPage();
          // the Generate control's state, answered in place of the site's route (which would ask GitHub)
          await page.route("**/api/economy/analysis**", (route) => (route.request().method() === "GET" ? route.fulfill({ json: IDLE }) : route.fulfill({ status: 405, json: {} })));
          let signedIn = false;
          for (const [as, name, path] of pages) {
            const key = `${as}-${name}-${width}-${theme}`;
            try {
              if (as !== "guest" && !signedIn) {
                await logIn(page);
                signedIn = true;
              }
              await page.goto(path, { waitUntil: "load" });
              await expect(page.getByTestId("skeleton")).toHaveCount(0, { timeout: 45_000 });
              await page.waitForLoadState("networkidle");
              await page.evaluate(() => document.fonts.ready);
              await page.evaluate(() => window.scrollTo(0, 0));
              await page.screenshot({ path: `${OUT}/${key}.png`, fullPage: true });
              result[key] = await page.evaluate(measure);
            } catch (error) {
              result[key] = { error: String(error).slice(0, 300) };
            }
          }
          await context.close();
        }
      }
    } finally {
      await post("/__fake/today?role=owner");
      await post("/__fake/economy");
      writeFileSync(`${OUT}/measure-${group}.json`, JSON.stringify(result, null, 2));
    }
  });
}
