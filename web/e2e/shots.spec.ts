// SPEC-0016 AC-1616 — a picture of every page at 375 px and 1440 px, light and dark, for the eye: the orchestrator
// (and the owner) look through them after each phase of the design batch. Runs only with SHOTS=1, against the
// production build and the fake Supabase. Also fails when a page scrolls sideways. Writes
// test-results/shots/<label>/<page>-<theme>-<width>.png (SHOTS_LABEL, default "run").
//
//   SHOTS=1 SHOTS_LABEL=p0 npx playwright test shots
import { expect, test, type Page } from "@playwright/test";
import { FAKE_URL, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const LABEL = process.env.SHOTS_LABEL ?? "run";
const DEMO_PORTFOLIO = "00000000-0000-4000-8000-0000000000d1";
const PAGES: [string, string][] = [
  ["login", "/login"],
  ["home", "/"],
  ["overview", "/markets"],
  ["us-economy", "/economy/united-states"],
  ["georgia", "/economy/georgia"],
  ["news", "/news/global"],
  ["news-investing", "/news/investing"],
  ["news-ai", "/news/ai"],
  ["news-georgia", "/news/georgia"],
  ["radar", "/regulatory/radar"],
  ["newsletter", "/regulatory/newsletter"],
  ["digest", "/markets/digest"],
  ["company-MSFT", "/company/MSFT"],
  ["series-DGS10", "/series/DGS10"],
  ["watchlist", "/portfolio"],
  ["portfolios", "/portfolio/portfolios"],
  ["analytics", `/portfolio/analytics?p=${DEMO_PORTFOLIO}`],
  ["factsheet", `/portfolio/analytics/factsheet?p=${DEMO_PORTFOLIO}`],
  ["password", "/account/password"],
  ["set-password", "/auth/confirm"],
];
/** What a viewer is shown of the menu: the home page, Markets and the two country pages; and the message a viewer
 *  gets on the owner's Portfolio pages (pictures only: what a viewer may see is checked by the pages' own tests). */
const VIEWER_PAGES: [string, string][] = [["home", "/"], ["overview", "/markets"], ["georgia", "/economy/georgia"], ["us-economy", "/economy/united-states"], ["watchlist", "/portfolio"], ["analytics", "/portfolio/analytics"]];

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

test.skip(!process.env.SHOTS, "pictures are taken on request: SHOTS=1");
test.describe.configure({ mode: "serial" });

for (const width of [375, 1440]) {
  for (const theme of ["light", "dark"] as const) {
    test(`shots ${width} ${theme}`, async ({ browser }) => {
      test.setTimeout(300_000);
      const context = await browser.newContext({ viewport: { width, height: width === 375 ? 812 : 900 } });
      await context.addInitScript((t) => localStorage.setItem("theme", t), theme);
      const page = await context.newPage();
      const sideways: string[] = [];
      for (const [name, path] of PAGES) {
        if (name === "login") await page.goto(path);
        else {
          if (name === "home") {
            await logIn(page);
            // Today with something in every block: a digest written today and fresh Radar items (e2e/today.spec.ts)
            await fetch(`${FAKE_URL}/__fake/today?digest=today&radar=1`, { method: "POST" });
          }
          await page.goto(path, { waitUntil: "load" });
        }
        await page.waitForLoadState("networkidle");
        if (name === "home") await fetch(`${FAKE_URL}/__fake/today?digest=sample&radar=0`, { method: "POST" });
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await page.screenshot({ path: `test-results/shots/${LABEL}/${name}-${theme}-${width}.png`, fullPage: true });
        const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        if (over > 1) sideways.push(`${name} (+${over}px)`);
      }
      // PLAN-0005 T7: the same session as a viewer — the menu a viewer sees (viewer-<page>-<theme>-<width>.png)
      await fetch(`${FAKE_URL}/__fake/today?role=viewer`, { method: "POST" });
      try {
        for (const [name, path] of VIEWER_PAGES) {
          await page.goto(path, { waitUntil: "load" });
          await page.waitForLoadState("networkidle");
          await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
          // the sentence that was the page's description still reaches a viewer, under the "owner only" message
          if (path.startsWith("/portfolio")) await expect(page.getByTestId("page-note"), `viewer ${name}`).toBeVisible();
          await page.screenshot({ path: `test-results/shots/${LABEL}/viewer-${name}-${theme}-${width}.png`, fullPage: true });
          const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          if (over > 1) sideways.push(`viewer ${name} (+${over}px)`);
        }
      } finally {
        await fetch(`${FAKE_URL}/__fake/today?role=owner`, { method: "POST" });
      }
      await context.close();
      expect(sideways, "pages that scroll sideways").toEqual([]);
    });
  }
}
