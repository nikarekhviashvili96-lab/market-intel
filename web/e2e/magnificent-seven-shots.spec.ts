// The owner's order of 2026-12-28 ("Magnificent 7"), pictures on request (SEVEN_SHOTS=before|after), against the
// production build and the fake Supabase (sample data): Today at 375 and 1440 px, light and dark, a day with every block.
import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { FAKE_URL, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const WHEN = process.env.SEVEN_SHOTS;
const OUT = "../docs/screens/today-magnificent-7";
const fake = (query: string) => fetch(`${FAKE_URL}/__fake/today?${query}`, { method: "POST" });

test.skip(!WHEN, "pictures are taken on request: SEVEN_SHOTS=before or after");

for (const width of [375, 1440] as const) {
  for (const theme of ["light", "dark"] as const) {
    test(`Today ${width} ${theme}`, async ({ browser }) => {
      test.setTimeout(120_000);
      mkdirSync(OUT, { recursive: true });
      const context = await browser.newContext({ viewport: { width, height: width === 375 ? 812 : 900 }, isMobile: width === 375 });
      await context.addInitScript((t) => localStorage.setItem("theme", t), theme);
      // a picture of another site is not fetched: the story shows our own photo
      await context.route(/\/_next\/image/, (r) => r.fulfill({ status: 404, body: "" }));
      const page = await context.newPage();
      try {
        await page.goto("/login");
        await page.getByLabel("Email").fill(TEST_EMAIL);
        await page.getByLabel("Password").fill(TEST_PASSWORD);
        await page.getByRole("button", { name: "Log in" }).click();
        await page.waitForURL((u) => !u.pathname.startsWith("/login"));
        await fake("digest=today&radar=1&story=picture&lari=full&rates=pce");
        await page.goto("/");
        await expect(page.getByTestId("today-footer")).toBeVisible({ timeout: 20_000 });
        await expect(page.getByTestId("skeleton")).toHaveCount(0, { timeout: 20_000 });
        await expect(page.locator('[data-testid="today-compare"] .recharts-line')).toHaveCount(4, { timeout: 20_000 });
        await expect(page.locator('[data-testid="today-rates"] .recharts-line')).toHaveCount(6, { timeout: 20_000 });
        await page.waitForLoadState("networkidle");
        await page.waitForTimeout(1500); // the charts' lines are drawn in
        await page.screenshot({ path: `${OUT}/today-${WHEN}-${width}-${theme}.png`, fullPage: true });
      } finally {
        await fake("digest=sample&radar=0&story=plain&lari=default&rates=none");
        await context.close();
      }
    });
  }
}
