// Owner's decisions of 2026-12-15 (night batch N1, part 1; design/DESIGN.md sections 3 and 5):
//  a) dark theme: body text, headings and large figures in Schibsted Grotesk, no capitals and no added letter-spacing,
//     Red Hat Mono only for the numbers inside tables, the light theme's text sizes;
//  b) light theme: its fonts are exactly what they were (the values below are those of main before this change);
//  c) both themes: tabular figures only in tables, and never a hyphen as the minus sign of a number;
//  e) Analytics Overview: see portfolio.spec.ts ("Analytics at … px").
// It also takes the pictures of the Analytics Overview and of Markets Overview at 375 and 1440 px in both themes.
import { expect, test, type Page } from "@playwright/test";
import { TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const SHOTS = ".tmp/night/n1a/screens";
const DEMO = "00000000-0000-4000-8000-0000000000d1";
const ANALYTICS = `/portfolio/analytics?p=${DEMO}`;
const PORTFOLIOS = "/portfolio/portfolios?view=All";

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

async function open(page: Page, path: string, ready: string) {
  await page.goto(path, { waitUntil: "load" });
  await expect(page.locator(ready).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("skeleton")).toHaveCount(0, { timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready);
}

/** Runs in the page: the first font family, the size and the case of the first element a selector finds. */
const styleOf = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((e) => {
    const s = getComputedStyle(e);
    return {
      font: s.fontFamily.split(",")[0].trim().replace(/["']/g, ""),
      size: s.fontSize,
      transform: s.textTransform,
      spacing: s.letterSpacing,
      numeric: s.fontVariantNumeric,
    };
  });

/** Runs in the page: every visible heading, label, button or link whose text is drawn in capitals or spaced out. */
const shoutingIn = (page: Page) =>
  page.evaluate(() => {
    const out: string[] = [];
    for (const e of document.querySelectorAll("h1, h2, h3, h4, th, dt, label, button, summary, a, span, p, legend")) {
      const text = (e.textContent ?? "").trim();
      if (!text || !(e as HTMLElement).offsetParent) continue;
      const s = getComputedStyle(e);
      if (s.textTransform === "uppercase") out.push(`capitals: ${text.slice(0, 40)}`);
      if (s.letterSpacing !== "normal" && parseFloat(s.letterSpacing) > 0) out.push(`letter-spacing ${s.letterSpacing}: ${text.slice(0, 40)}`);
    }
    return [...new Set(out)];
  });

// What main showed in the light theme before this change (globals.css: body = Schibsted Grotesk 14 px, headings =
// Newsreader, no mono anywhere in light; a small label such as "What the market thinks" is in capitals in light).
// The owner's order of 2026-12-26 (design/OWNER-ORDER-2026-12-26.md): "One typeface: Schibsted Grotesk for everything.
// Newsreader goes out of the site and is no longer loaded." So the light theme's headings and large figures are Schibsted too.
const LIGHT = { heading: "Schibsted Grotesk", body: "Schibsted Grotesk", bodySize: "14px", tableNumber: "Schibsted Grotesk", figure: "Schibsted Grotesk" };

for (const width of [375, 1440]) {
  for (const scheme of ["light", "dark"] as const) {
    test(`fonts, case and figures at ${width} px, ${scheme}`, async ({ browser }) => {
      test.setTimeout(240_000);
      const context = await browser.newContext({ viewport: { width, height: width === 375 ? 812 : 900 } });
      await context.addInitScript((t) => localStorage.setItem("theme", t), scheme);
      const page = await context.newPage();
      await logIn(page);

      // Today: a heading and a body paragraph
      await open(page, "/", '[data-testid="today-footer"]');
      await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
      await expect(page.getByTestId("skeleton")).toHaveCount(0, { timeout: 30_000 }); // every block has arrived
      const heading = await styleOf(page, "h1");
      const body = await styleOf(page, '[data-testid="today-footer"]');
      const bodyOfPage = await styleOf(page, "body");
      // SPEC-0023 AC-2323 as replaced by the owner's order of 2026-12-26 ("body 14, meta 12" on Today as everywhere):
      // Today's body text is 14 px like every page's, and its tables 14 px …
      expect((await styleOf(page, "main")).size, "Today's body text").toBe("14px");
      expect((await styleOf(page, "main table td")).size, "Today's table text").toBe("14px");
      // … its blocks are cards in both themes: a border on all four sides, no shadow …
      const card = await page.getByTestId("today-lari").first().evaluate((e) => {
        const s = getComputedStyle(e);
        // "no shadow": none at all, or only layers that draw nothing (the shared card's reset: transparent, zero size)
        const drawsNothing = s.boxShadow.split(/,(?![^(]*\))/).every((layer) => /^\s*rgba\(0, 0, 0, 0\) 0px 0px 0px 0px\s*$/.test(layer));
        return { borders: [s.borderTopWidth, s.borderRightWidth, s.borderBottomWidth, s.borderLeftWidth], shadow: s.boxShadow === "none" || drawsNothing ? "none" : s.boxShadow };
      });
      expect(card).toEqual({ borders: ["1px", "1px", "1px", "1px"], shadow: "none" });
      // … and another page keeps its 14 px; its key figures are cards with a hairline in both themes (the owner's
      // order of 2026-12-26: "Row 1: four key figures side by side" as cards — before it a light tile had no box)
      await open(page, "/economy/georgia", '[data-testid="tile"]');
      expect((await styleOf(page, "main")).size, "Georgia's body text, unchanged").toBe("14px");
      const tileSide = await page.getByTestId("tile").first().evaluate((e) => getComputedStyle(e).borderLeftWidth);
      expect(tileSide, "Georgia's key figures: cards with a hairline").toBe("1px");
      // Portfolios: a number cell of the holdings table and a card figure
      await open(page, PORTFOLIOS, '[data-testid="summary"]');
      await expect(page.locator("table tbody td.text-right").first()).toBeVisible({ timeout: 30_000 });
      const cell = await styleOf(page, "table tbody td.text-right");
      const figure = await styleOf(page, '[data-testid="summary"] [data-testid="kpi-value"]');
      const cardSub = await styleOf(page, '[data-testid="summary"] span.tabular-nums');

      if (scheme === "dark") {
        expect(heading.font, "dark heading").toBe("Schibsted Grotesk");
        expect(body.font, "dark body text").toBe("Schibsted Grotesk");
        expect(bodyOfPage.font, "dark page font").toBe("Schibsted Grotesk");
        expect(bodyOfPage.size, "dark text is the light theme's size").toBe(LIGHT.bodySize);
        expect(figure.font, "dark large figure").toBe("Schibsted Grotesk");
        expect(cell.font, "dark table number").toBe("Red Hat Mono");
      } else {
        expect(heading.font, "light heading, as on main").toBe(LIGHT.heading);
        expect(body.font, "light body text, as on main").toBe(LIGHT.body);
        expect(bodyOfPage.font, "light page font, as on main").toBe(LIGHT.body);
        expect(bodyOfPage.size, "light text size, as on main").toBe(LIGHT.bodySize);
        expect(figure.font, "light large figure, as on main").toBe(LIGHT.figure);
        expect(cell.font, "light table number, as on main").toBe(LIGHT.tableNumber);
      }
      // c) tabular figures only in tables, both themes
      expect(cell.numeric, "a table cell has tabular figures").toContain("tabular-nums");
      expect(figure.numeric, "a card figure has normal figures").not.toContain("tabular-nums");
      expect(cardSub.numeric, "a card's small figure has normal figures").not.toContain("tabular-nums");

      // no capitals and no added letter-spacing anywhere in dark; never a hyphen for a minus sign in either theme
      const HYPHEN_MINUS = /-\$|-\d+(\.\d+)?%/;
      for (const [path, ready] of [["/", '[data-testid="today-footer"]'], [PORTFOLIOS, '[data-testid="summary"]'], [ANALYTICS, '[data-testid="kpi-strip"]'], ["/markets", "main h1"]] as const) {
        await open(page, path, ready);
        if (scheme === "dark") expect(await shoutingIn(page), `${path}: capitals or spaced text in dark`).toEqual([]);
        if (path !== "/markets") {
          const text = await page.locator("body").innerText();
          const hit = text.match(new RegExp(`.{0,30}(?:${HYPHEN_MINUS.source}).{0,10}`));
          expect(hit?.[0] ?? null, `${path}: a hyphen stands for a minus sign`).toBeNull();
        }
      }
      // light keeps the capitals of its small labels (Markets Overview: "What the market thinks" and the like)
      if (scheme === "light") {
        const capitals = await page.evaluate(() => [...document.querySelectorAll(".uppercase")].filter((e) => getComputedStyle(e).textTransform === "uppercase").length);
        const marked = await page.locator(".uppercase").count();
        expect(capitals, "light: every label marked for capitals is still in capitals").toBe(marked);
      }

      // pictures: Analytics Overview and Markets Overview
      await open(page, ANALYTICS, '[data-testid="kpi-strip"]');
      await expect(page.getByTestId("risk-tiles")).toBeVisible({ timeout: 30_000 });
      await page.screenshot({ path: `${SHOTS}/analytics-overview-${width}-${scheme}.png`, fullPage: true });
      await open(page, "/markets", "main h1");
      await page.waitForLoadState("networkidle");
      await page.screenshot({ path: `${SHOTS}/markets-overview-${width}-${scheme}.png`, fullPage: true });
      await context.close();
    });
  }
}
