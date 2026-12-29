// The owner's order of 2026-12-28 (SPEC-0008 REQ-805 "…on hover, keyboard focus or tap"; SPEC-0007 panel 1): on a
// phone the reason behind "Bullish", "Neutral" and "Bearish" opens with a tap, and so does the text of each of the four
// "i" buttons in Analytics → Overview.
//
// Measured with a touch screen at 375 px and the finger's own gesture (tap(), never click() or hover()), with the
// production build and the fake Supabase: a tap opens the text, a second tap closes it, a tap elsewhere closes it and
// Escape closes it; while it is open the button says so (aria-expanded) and is described by the text
// (aria-describedby → role=tooltip); the opened box lies inside the screen and the page gets no sideways scroll.
// The last check is the mouse's: at 1440 px, without touch, pointing at the label still opens it.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const DEMO = "00000000-0000-4000-8000-0000000000d1";
const ANALYTICS = `/portfolio/analytics?p=${DEMO}`;
const METHODS = {
  Alpha: "Jensen's alpha, annualised",
  Beta: "Covariance of the portfolio's daily returns",
  "Tracking error": "Standard deviation of the daily active returns",
  "Information ratio": "Annualised active return",
} as const;

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

const opened = (page: Page) => page.locator('[data-slot="tooltip-content"]').filter({ visible: true });

/** The opened text is whole on the screen: its box inside the 375 px viewport, and the page does not scroll sideways. */
async function insideTheScreen(page: Page, what: string) {
  const box = await opened(page).boundingBox();
  const screen = page.viewportSize()!;
  expect(box, `${what}: the opened text has a box`).not.toBeNull();
  expect(box!.x, `${what}: left edge on the screen`).toBeGreaterThanOrEqual(0);
  expect(box!.y, `${what}: top edge on the screen`).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width, `${what}: right edge on the screen`).toBeLessThanOrEqual(screen.width);
  expect(box!.y + box!.height, `${what}: bottom edge on the screen`).toBeLessThanOrEqual(screen.height);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `${what}: no sideways scroll`).toBeLessThanOrEqual(0);
}

/** One button with a text behind it: tap opens, tap closes, a tap elsewhere closes, Escape closes. */
async function tapOpensAndCloses(page: Page, button: Locator, text: string, elsewhere: Locator, what: string) {
  await button.scrollIntoViewIfNeeded();
  await expect(opened(page), `${what}: closed before the tap`).toHaveCount(0);
  await expect(button, what).toHaveAttribute("aria-expanded", "false");

  await button.tap();
  await expect(opened(page), `${what}: a tap opens the text`).toHaveCount(1);
  await expect(opened(page), what).toContainText(text);
  await expect(button, what).toHaveAttribute("aria-expanded", "true");
  await expect(button, `${what}: the text describes the button for a screen reader`).toHaveAccessibleDescription(new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  await insideTheScreen(page, what);
  // it stays: not a flash that the next event takes away
  await page.waitForTimeout(400);
  await expect(opened(page), `${what}: the text stays open`).toHaveCount(1);

  await button.tap();
  await expect(opened(page), `${what}: a second tap closes it`).toHaveCount(0);
  await expect(button, what).toHaveAttribute("aria-expanded", "false");

  await button.tap();
  await expect(opened(page), `${what}: opens again`).toHaveCount(1);
  await elsewhere.tap();
  await expect(opened(page), `${what}: a tap elsewhere closes it`).toHaveCount(0);

  await button.tap();
  await expect(opened(page), `${what}: opens a third time`).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(opened(page), `${what}: Escape closes it`).toHaveCount(0);
}

test.describe("a phone with a touch screen, 375 px", () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

  test("the reason behind a sentiment label opens with a tap (News)", async ({ page }) => {
    test.setTimeout(180_000);
    await logIn(page);
    let tried = 0;
    for (const path of ["/news/investing", "/news/global"]) {
      await page.goto(path);
      const chips = page.getByTestId("sentiment").filter({ visible: true });
      await expect(chips, path).toHaveCount(2, { timeout: 20_000 });
      for (let i = 0; i < 2; i++) {
        const chip = chips.nth(i);
        const [label, reason] = ((await chip.getAttribute("aria-label")) ?? "").split(": ");
        expect(["Bullish", "Neutral", "Bearish"], `${path} #${i}`).toContain(label);
        expect(reason?.length ?? 0, `${path} #${i}: the label has a reason`).toBeGreaterThan(10);
        // the age of the headline, beside the label on the same line: text, no control
        const elsewhere = chip.locator("xpath=following-sibling::time");
        await tapOpensAndCloses(page, chip, reason, elsewhere, `${path} "${label}"`);
        tried++;
      }
    }
    expect(tried).toBe(4);
  });

  test("the first label of Investing: its own reason, word for word", async ({ page }) => {
    await logIn(page);
    await page.goto("/news/investing");
    const chip = page.getByTestId("sentiment").filter({ visible: true }).first();
    await expect(chip).toHaveAccessibleName("Bullish: Lower yields support equity valuations (sample).", { timeout: 20_000 });
    await chip.tap();
    await expect(opened(page)).toContainText("Lower yields support equity valuations (sample).");
    // only one text is open at a time
    const second = page.getByTestId("sentiment").filter({ visible: true }).nth(1);
    await second.tap();
    await expect(opened(page)).toHaveCount(1);
    await expect(chip).toHaveAttribute("aria-expanded", "false");
    await expect(second).toHaveAttribute("aria-expanded", "true");
  });

  test('each of the four "i" buttons of Analytics → Overview opens its text with a tap', async ({ page }) => {
    test.setTimeout(180_000);
    await logIn(page);
    await page.goto(ANALYTICS);
    const tiles = page.getByTestId("risk-tiles");
    await expect(tiles).toBeVisible({ timeout: 30_000 });
    await expect(tiles.locator("li")).toHaveCount(4);
    for (const [label, method] of Object.entries(METHODS)) {
      const named = page.getByRole("button", { name: `How ${label} is computed`, exact: true });
      const button = tiles.locator(named);
      await expect(button, label).toHaveCount(1);
      // the tile's own figure, under the "i": text, no control
      const elsewhere = tiles.locator("li").filter({ has: named }).getByTestId("kpi-value");
      await expect(elsewhere, label).toHaveCount(1);
      await tapOpensAndCloses(page, button, method, elsewhere, `the "i" of ${label}`);
    }
  });
});

test.describe("a mouse, 1440 px", () => {
  test.use({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false });

  test("pointing at a label or an \"i\" still opens its text, and so does the keyboard's focus", async ({ page }) => {
    await logIn(page);
    await page.goto("/news/investing");
    const chip = page.getByTestId("sentiment").filter({ visible: true }).first();
    await expect(chip).toBeVisible({ timeout: 20_000 });
    await chip.hover();
    await expect(opened(page)).toContainText("Lower yields support equity valuations (sample).");
    // the pointer leaves in steps, as a hand moves it: Radix reads its path to tell "towards the text" from "away"
    await page.mouse.move(700, 700, { steps: 10 });
    await expect(opened(page)).toHaveCount(0);
    await chip.focus();
    await expect(opened(page)).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(opened(page)).toHaveCount(0);

    await page.goto(ANALYTICS);
    const button = page.getByTestId("risk-tiles").getByRole("button", { name: "How Beta is computed", exact: true });
    await expect(button).toBeVisible({ timeout: 30_000 });
    await button.hover();
    await expect(opened(page)).toContainText(METHODS.Beta);
  });
});
