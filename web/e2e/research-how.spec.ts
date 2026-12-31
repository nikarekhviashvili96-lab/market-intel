// "How it works" on Regulatory → Research (the owner's order of 2026-12-30, A3): the small "i" beside the title, by touch and
// by keyboard, on a phone and a computer, in both themes; and a viewer, who gets "not found", is told none of it.
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { FAKE_URL } from "./fake-supabase";
import { logIn } from "./session";

const PAGE = "/regulatory/research";
const post = (address: string) => fetch(`${FAKE_URL}${address}`, { method: "POST" });
const be = (role: "owner" | "viewer") => post(`/__fake/today?role=${role}&quiet=1`);

test.beforeEach(async () => {
  await be("owner");
  await post("/__fake/reset");
});
test.afterEach(() => be("owner"));

for (const [width, height, mobile] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });

    test(`the "i" at ${width} px opens the text under the title and closes it`, async ({ page }) => {
      await logIn(page);
      await page.goto(PAGE);
      const button = page.getByRole("button", { name: "How it works" });
      const text = page.getByRole("region", { name: "How it works" });
      await expect(button).toHaveAttribute("aria-expanded", "false");
      await expect(text).toHaveCount(0);
      const [title, touch] = [(await page.getByRole("heading", { level: 1 }).boundingBox())!, (await button.boundingBox())!];
      expect(Math.min(touch.width, touch.height), "44 px to touch").toBeGreaterThanOrEqual(44);
      expect(Math.abs(touch.y + touch.height / 2 - title.y - title.height / 2), "in the title's own line").toBeLessThan(3);

      await button.focus();
      await page.keyboard.press("Enter");
      await expect(button).toHaveAttribute("aria-expanded", "true");
      await expect(button, "the keyboard stays at the button").toBeFocused();
      const [form, open] = [(await page.getByTestId("research-form").boundingBox())!, (await text.boundingBox())!];
      expect(open.y, "under the title").toBeGreaterThanOrEqual(title.y + title.height);
      expect(form.y, "above the form, covering nothing").toBeGreaterThanOrEqual(open.y + open.height);

      const steps = await page.getByRole("list", { name: "The steps of a report" }).getByRole("listitem").all();
      const boxes = await Promise.all(steps.map(async (step) => (await step.boundingBox())!));
      for (const [i, box] of boxes.slice(1).entries()) {
        if (mobile) expect(box.y, "a column").toBeGreaterThan(boxes[i].y + boxes[i].height);
        else expect([box.x > boxes[i].x + boxes[i].width, box.y], "a row").toEqual([true, boxes[0].y]);
      }
      for (const theme of ["light", "dark"]) {
        await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
        const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
        expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), theme).toEqual([]);
        for (const at of mobile ? [320, 375] : [1440]) {
          await page.setViewportSize({ width: at, height });
          expect(await page.evaluate(() => document.documentElement.scrollWidth), `${theme}: sideways at ${at} px`).toBeLessThanOrEqual(at);
        }
        await page.screenshot({ path: `test-results/screens/how-it-works-${theme}-${width}.png`, fullPage: true, animations: "disabled", style: mobile ? 'nav[aria-label="Sections"] { visibility: hidden !important; }' : "" });
      }
      await page.keyboard.press("Space");
      await expect(text).toHaveCount(0);
      if (mobile) await button.tap();
      else await button.click();
      await expect(text).toBeVisible();
      await page.reload();
      await expect(page.getByRole("button", { name: "How it works" }), "closed again when the page opens").toHaveAttribute("aria-expanded", "false");
    });
  });
}

test("a viewer gets not found and no word of the text", async ({ page }) => {
  await be("viewer");
  await logIn(page);
  await page.goto(PAGE);
  await expect(page.getByRole("button", { name: "How it works" })).toHaveCount(0);
  const answer = await (await page.context().request.get(PAGE)).text();
  expect(answer).not.toMatch(/How it works|Lead researcher/);
});
